import { appendBrowserCookie, json, readCookie, supabaseRequest, UUID_V4, type SupabaseEnv } from "../_shared/supabase";

type Env = SupabaseEnv;
type JourneyState = Record<string, unknown>;

export function sanitizeJourneyState(value: unknown): JourneyState {
  const input = value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  const text = (key: string, max = 100) =>
    typeof input[key] === "string" ? (input[key] as string).slice(0, max) : "";
  return {
    section: ["all", "games", "web"].includes(text("section")) ? text("section") : "all",
    view: ["trending", "updates"].includes(text("view")) ? text("view") : "",
    query: text("query", 200),
    scroll: typeof input.scroll === "number" && Number.isFinite(input.scroll)
      ? Math.max(0, Math.min(100000, Math.round(input.scroll))) : 0,
    limit: typeof input.limit === "number" && Number.isFinite(input.limit)
      ? Math.max(36, Math.min(1000, Math.round(input.limit))) : 36,
    device: ["all", "pc", "mobile", "unknown"].includes(text("device")) ? text("device") : "all",
    platform: text("platform") || "all",
    executor: text("executor") || "all",
    type: text("type") || "all",
    tag: text("tag"),
    environment: text("environment") || "all",
    verification: text("verification") || "all",
    game: text("game"),
    origin: text("origin") || "all",
    sort: ["original", "newest", "az", "za"].includes(text("sort")) ? text("sort") : "newest",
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

  const savedCookie = readCookie(request, "rcc_journey");
  const id = savedCookie && UUID_V4.test(savedCookie) ? savedCookie : crypto.randomUUID();
  appendBrowserCookie(headers, request, "rcc_journey", id);

  try {
    if (request.method === "GET") {
      const query = new URLSearchParams({ select: "completed,state", id: "eq." + id, limit: "1" });
      const rows = await supabaseRequest<Array<{ completed: boolean; state: unknown }>>(
        env,
        "browser_journeys?" + query.toString(),
      );
      return json(rows[0] || { completed: false, state: null }, 200, headers);
    }

    const declaredLength = Number(request.headers.get("content-length") || 0);
    if (declaredLength > 8192) return json({ error: "Solicitud demasiado grande." }, 413, headers);
    const raw = await request.text();
    if (raw.length > 8192) return json({ error: "Solicitud demasiado grande." }, 413, headers);

    let payload: Record<string, unknown>;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid body");
      payload = parsed as Record<string, unknown>;
    } catch {
      return json({ error: "Solicitud inválida." }, 400, headers);
    }

    await supabaseRequest(env, "rpc/rcc_save_browser_journey", {
      method: "POST",
      body: JSON.stringify({
        p_id: id,
        p_completed: payload.completed === true,
        p_state: sanitizeJourneyState(payload.state),
      }),
    });
    return json({ saved: true }, 200, headers);
  } catch (error) {
    console.error("[RCC journey]", error);
    return json({ error: "No se pudo guardar o recuperar tu visita." }, 503, headers);
  }
}
