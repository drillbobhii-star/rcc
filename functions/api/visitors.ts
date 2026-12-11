import { appendBrowserCookie, json, readCookie, supabaseRequest, UUID_V4, type SupabaseEnv } from "../_shared/supabase";

type Env = SupabaseEnv;

export async function onRequest({ request, env }: { request: Request; env: Env }) {
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (!["GET", "POST"].includes(request.method)) {
    headers.set("Allow", "GET, POST");
    return new Response(null, { status: 405, headers });
  }
  const url = new URL(request.url);
  if (request.method === "POST" && request.headers.get("origin") !== url.origin) {
    return json({ error: "Origen no permitido." }, 403, headers);
  }

  const savedCookie = readCookie(request, "rcc_visitor");
  const id = savedCookie && UUID_V4.test(savedCookie) ? savedCookie : crypto.randomUUID();
  appendBrowserCookie(headers, request, "rcc_visitor", id);

  try {
    if (request.method === "POST") {
      await supabaseRequest(env, "visitors?on_conflict=id", {
        method: "POST",
        headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
        body: JSON.stringify({ id }),
      });
    }
    const result = await supabaseRequest<number>(env, "rpc/rcc_count_visitors", {
      method: "POST",
      body: "{}",
    });
    return json({ total: Number(result || 0) }, 200, headers);
  } catch (error) {
    console.error("[RCC visitors]", error);
    return json({ error: "El contador no está disponible temporalmente." }, 503, headers);
  }
}
