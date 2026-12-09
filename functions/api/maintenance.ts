import { json, supabaseRequest, type SupabaseEnv } from "../_shared/supabase";

type Env = SupabaseEnv & { SUPABASE_ANON_KEY?: string };
type MaintenanceRow = { activated_at: string; expires_at: string };
type AuthUser = { email?: string };

const ADMIN_EMAIL = "drillbobhii@gmail.com";

async function isAdmin(request: Request, env: Env): Promise<boolean> {
  const token = request.headers.get("authorization")?.match(/^Bearer\\s+(.+)$/i)?.[1];
  if (!token || !env.SUPABASE_ANON_KEY) return false;

  try {
    const base = (env.SUPABASE_URL || "https://cbkrpyfkteomcukdisdw.supabase.co").replace(/\\/+$/, "");
    const response = await fetch(base + "/auth/v1/user", {
      headers: {
        apikey: env.SUPABASE_ANON_KEY,
        Authorization: "Bearer " + token,
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return false;
    const user = await response.json() as AuthUser;
    return user.email?.trim().toLowerCase() === ADMIN_EMAIL;
  } catch {
    return false;
  }
}

export async function onRequest({ request, env }: { request: Request; env: Env }) {
  if (request.method !== "GET") {
    return json({ error: "Método no permitido." }, 405, { Allow: "GET", "Cache-Control": "no-store" });
  }

  try {
    // Initialize exactly once. The database default records the activation time
    // and the fixed 15-hour expiry; duplicate requests cannot move either value.
    await supabaseRequest(env, "rcc_maintenance_window?on_conflict=singleton", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify({ singleton: true }),
    });

    const query = new URLSearchParams({
      select: "activated_at,expires_at",
      singleton: "eq.true",
      limit: "1",
    });
    const rows = await supabaseRequest<MaintenanceRow[]>(
      env,
      "rcc_maintenance_window?" + query.toString(),
    );
    const row = rows[0];
    if (!row) throw new Error("No se pudo inicializar el periodo de mantenimiento.");

    const remainingMs = Math.max(0, new Date(row.expires_at).getTime() - Date.now());
    const bypass = await isAdmin(request, env);

    return json({
      active: remainingMs > 0,
      bypass,
      activatedAt: row.activated_at,
      expiresAt: row.expires_at,
      remainingMs,
    }, 200, { "Cache-Control": "no-store, max-age=0", Pragma: "no-cache" });
  } catch (error) {
    console.error("[RCC maintenance]", error);
    return json({ error: "No se pudo consultar el estado de mantenimiento." }, 503);
  }
}
