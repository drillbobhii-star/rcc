import ids from "../../netlify/functions/lib/catalog-ids.json" with { type: "json" };
import { appendBrowserCookie, readCookie, supabaseRequest, UUID_V4, type SupabaseEnv } from "../_shared/supabase";

type Env = SupabaseEnv;
type TrendRow = { id: string; total: number; copies: number; downloads: number };

const allowedPagesOrigin = /^https:\/\/(?:[a-z0-9-]+\.)?rcc-3m0\.pages\.dev$/i;

function permittedOrigin(origin: string | null, requestUrl: string) {
  return !origin || origin === new URL(requestUrl).origin || allowedPagesOrigin.test(origin);
}

function response(body: unknown, status: number, headers: Headers) {
  headers.set("Cache-Control", "no-store");
  headers.set("Vary", "Origin");
  return Response.json(body, { status, headers });
}

export async function onRequest({ request, env }: { request: Request; env: Env }) {
  const origin = request.headers.get("origin");
  const headers = new Headers();
  const permitted = permittedOrigin(origin, request.url);
  if (!permitted) return response({ error: "Origen no permitido." }, 403, headers);
  if (origin) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Content-Type");
    headers.set("Access-Control-Max-Age", "600");
  }
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (!["GET", "POST"].includes(request.method)) {
    headers.set("Allow", "GET, POST");
    return response({ error: "Método no permitido." }, 405, headers);
  }
  if (request.method === "POST" && !origin) return response({ error: "Origen requerido." }, 403, headers);

  try {
    if (request.method === "GET") {
      const since = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
      const items = await supabaseRequest<TrendRow[]>(env, "rpc/rcc_get_catalog_trends", {
        method: "POST",
        body: JSON.stringify({ p_since: since, p_limit: 200 }),
      });
      return response({ items, period: "30 días", updatedAt: new Date().toISOString() }, 200, headers);
    }

    const declaredLength = Number(request.headers.get("content-length") || 0);
    if (declaredLength > 2048) return response({ error: "Solicitud demasiado grande." }, 413, headers);
    const raw = await request.text();
    if (raw.length > 2048) return response({ error: "Solicitud demasiado grande." }, 413, headers);

    let data: Record<string, unknown>;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid body");
      data = parsed as Record<string, unknown>;
    } catch {
      return response({ error: "Solicitud inválida." }, 400, headers);
    }

    if (typeof data.id !== "string" || !(ids as string[]).includes(data.id) || !["copy", "download"].includes(String(data.action))) {
      return response({ error: "Acción inválida." }, 400, headers);
    }
    if (data.visitorId !== undefined && (typeof data.visitorId !== "string" || !UUID_V4.test(data.visitorId))) {
      return response({ error: "Identificador inválido." }, 400, headers);
    }

    const saved = typeof data.visitorId === "string" ? data.visitorId : readCookie(request, "rcc_trend_visitor");
    const visitorId = saved && UUID_V4.test(saved) ? saved : crypto.randomUUID();
    if (!data.visitorId) appendBrowserCookie(headers, request, "rcc_trend_visitor", visitorId);

    await supabaseRequest(env, "catalog_actions?on_conflict=visitor_id%2Cscript_id%2Caction%2Cday", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify({
        visitor_id: visitorId,
        script_id: data.id,
        action: data.action,
        day: new Date().toISOString().slice(0, 10),
      }),
    });
    return response({ ok: true }, 200, headers);
  } catch (error) {
    console.error("[RCC trends]", error);
    return response({ error: request.method === "GET" ? "Tendencias no disponibles." : "No se pudo registrar la acción." }, 503, headers);
  }
}
