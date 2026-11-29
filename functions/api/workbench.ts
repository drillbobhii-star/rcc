import { appendBrowserCookie, json, readCookie, supabaseRequest, UUID_V4, type SupabaseEnv } from "../_shared/supabase";

type Env = SupabaseEnv;
type Preferences = { settings: Record<string, unknown>; profiles: string[] };

function sanitizeSettings(value: unknown): { motion: "off" | "system"; focus: "focus" | "normal" } {
  const settings = value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  return {
    motion: settings.motion === "off" ? "off" : "system",
    focus: settings.focus === "focus" ? "focus" : "normal",
  };
}

export async function onRequest({ request, env }: { request: Request; env: Env }) {
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  if (!["GET", "POST"].includes(request.method)) {
    headers.set("Allow", "GET, POST");
    return new Response(null, { status: 405, headers });
  }
  const url = new URL(request.url);
  if (request.method === "POST" && request.headers.get("origin") !== url.origin) {
    return json({ error: "Origen no permitido." }, 403, headers);
  }

  const savedCookie = readCookie(request, "rcc_workbench");
  const id = savedCookie && UUID_V4.test(savedCookie) ? savedCookie : crypto.randomUUID();
  appendBrowserCookie(headers, request, "rcc_workbench", id);

  try {
    if (request.method === "GET") {
      const query = new URLSearchParams({ select: "settings,profiles", id: "eq." + id, limit: "1" });
      const rows = await supabaseRequest<Preferences[]>(env, "workbench_preferences?" + query.toString());
      return json(rows[0] || { settings: {}, profiles: [] }, 200, headers);
    }

    const declaredLength = Number(request.headers.get("content-length") || 0);
    if (declaredLength > 2048) return json({ error: "Solicitud demasiado grande." }, 413, headers);
    const raw = await request.text();
    if (raw.length > 2048) return json({ error: "Solicitud demasiado grande." }, 413, headers);

    let body: Record<string, unknown>;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid body");
      body = parsed as Record<string, unknown>;
    } catch {
      return json({ error: "Solicitud inválida." }, 400, headers);
    }

    const settings = body.settings ? sanitizeSettings(body.settings) : null;
    const toggleProfile = typeof body.toggleProfile === "string" && /^[0-9a-f-]{36}$/i.test(body.toggleProfile)
      ? body.toggleProfile
      : null;
    const rows = await supabaseRequest<Preferences[]>(env, "rpc/rcc_save_workbench_preferences", {
      method: "POST",
      body: JSON.stringify({ p_id: id, p_settings: settings, p_toggle_profile: toggleProfile }),
    });
    return json(rows[0] || { settings: {}, profiles: [] }, 200, headers);
  } catch (error) {
    console.error("[RCC workbench]", error);
    return json({ error: "Preferencias temporalmente no disponibles." }, 503, headers);
  }
}
