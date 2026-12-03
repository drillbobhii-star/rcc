type Env = {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  GITHUB_PAT?: string;
};

type AuthUser = { id: string; email?: string; created_at?: string; user_metadata?: Record<string, unknown>; app_metadata?: Record<string, unknown>; identities?: Array<{ provider?: string; identity_data?: Record<string, unknown> }> };
const ADMIN_EMAIL = "drillbobhii@gmail.com";
const PROJECT_URL = "https://cbkrpyfkteomcukdisdw.supabase.co";
const REPO = "drillbobhii-star/rcc";
const SCHEDULE_VARIABLE = "RCC_COLLECTOR_SCHEDULE_JSON";
const DEFAULT_SCHEDULE = { enabled: false, intervalMinutes: 1440, collectors: ["roblox", "expansion", "sources"], lastRunAt: null, nextRunAt: null };
const COLLECTORS = {
  roblox: { workflow: "bulk-import.yml", label: "Roblox Bulk Import", inputs: { max_pages: "200", target: "0", include_code: "true" } },
  expansion: { workflow: "expand-static-catalog.yml", label: "Expansión multiplataforma", inputs: { scriptblox_target: "10000", rscripts_target: "5000", fivem_target: "4000", robloxscripts_target: "10000", greasyfork_target: "5000" } },
  sources: { workflow: "import-configured-public-sources.yml", label: "Fuentes configuradas", inputs: { apply: "true", max_urls: "2000", target: "2000", max_indexes: "50", delay_ms: "1200" } },
} as const;

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store, max-age=0", "Pragma": "no-cache" } });
}
function baseUrl(env: Env) { return (env.SUPABASE_URL || PROJECT_URL).replace(/\/+$/, ""); }
function serviceHeaders(env: Env) {
  if (!env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Falta SUPABASE_SERVICE_ROLE_KEY en Pages.");
  return { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY, "Content-Type": "application/json" };
}
async function requireAdmin(request: Request, env: Env): Promise<AuthUser | Response> {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return json({ error: "Inicia sesión para continuar." }, 401);
  if (!env.SUPABASE_ANON_KEY) return json({ error: "Falta SUPABASE_ANON_KEY en Pages." }, 503);
  try {
    const response = await fetch(baseUrl(env) + "/auth/v1/user", { headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: "Bearer " + token }, signal: AbortSignal.timeout(10000) });
    if (!response.ok) return json({ error: "La sesión no es válida." }, 401);
    const user = await response.json() as AuthUser;
    if (user.email?.trim().toLowerCase() !== ADMIN_EMAIL) return json({ error: "Acceso denegado." }, 403);
    return user;
  } catch { return json({ error: "No se pudo verificar la sesión de administrador." }, 503); }
}
async function rest<T>(env: Env, path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(baseUrl(env) + "/rest/v1/" + path, { ...init, headers: { ...serviceHeaders(env), ...(init.headers || {}) }, signal: init.signal || AbortSignal.timeout(15000) });
  if (!response.ok) { const detail = (await response.text()).slice(0, 700); throw Object.assign(new Error("Supabase REST " + response.status + ": " + detail), { status: response.status }); }
  if (response.status === 204) return null as T;
  return await response.json() as T;
}
async function listAuthUsers(env: Env): Promise<AuthUser[]> {
  const result: AuthUser[] = [];
  for (let page = 1; page <= 20; page++) {
    const url = new URL(baseUrl(env) + "/auth/v1/admin/users"); url.searchParams.set("page", String(page)); url.searchParams.set("per_page", "1000");
    const response = await fetch(url, { headers: serviceHeaders(env), signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error("No se pudo cargar la lista de usuarios de Supabase Auth.");
    const payload = await response.json() as { users?: AuthUser[] }; const users = Array.isArray(payload.users) ? payload.users : [];
    result.push(...users); if (users.length < 1000) return result;
  }
  return result;
}
async function pagedRest<T>(env: Env, path: string, maxPages = 20): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const response = await fetch(baseUrl(env) + "/rest/v1/" + path, { headers: { ...serviceHeaders(env), Range: (page * 1000) + "-" + ((page + 1) * 1000 - 1) }, signal: AbortSignal.timeout(15000) });
    if (!response.ok) { const detail = (await response.text()).slice(0, 600); throw new Error("No se pudo cargar " + path.split("?")[0] + ": " + detail); }
    const batch = await response.json() as T[]; rows.push(...batch); if (batch.length < 1000) return rows;
  }
  return rows;
}
async function setProfileFlag(env: Env, userId: string, field: string, value: boolean) {
  if (!["is_creator", "has_banner"].includes(field)) throw new Error("Campo de perfil no permitido.");
  const query = new URLSearchParams({ user_id: "eq." + userId });
  const updated = await rest<Array<{ user_id: string }>>(env, "profiles?" + query.toString(), { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ [field]: value }) });
  if (!updated.length) {
    const authResponse = await fetch(baseUrl(env) + "/auth/v1/admin/users/" + encodeURIComponent(userId), { headers: serviceHeaders(env), signal: AbortSignal.timeout(10000) });
    if (!authResponse.ok) throw new Error("No se pudo recuperar el usuario para crear su perfil RCC.");
    const authUser = await authResponse.json() as AuthUser; const metadataName = authUser.user_metadata?.full_name || authUser.user_metadata?.name;
    const displayName = typeof metadataName === "string" && metadataName.trim() ? metadataName.trim().slice(0, 80) : (authUser.email?.split("@")[0] || "RCC Member").slice(0, 80);
    await rest(env, "profiles?on_conflict=user_id", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ user_id: userId, display_name: displayName, [field]: value }) });
  }
}
function getDiscordAvatarHash(user: AuthUser): string | null {
  const metadata = user.user_metadata || {};
  const discordIdentity = user.identities?.find(identity => identity.provider === "discord");
  const identityData = discordIdentity?.identity_data || {};
  const candidates = [metadata.discord_avatar_hash, identityData.discord_avatar_hash, identityData.avatar];
  const provider = String(user.app_metadata?.provider || "");
  if (provider === "discord" || discordIdentity) candidates.push(metadata.avatar);
  return candidates.find(value => typeof value === "string" && /^(?:a_)?[a-f0-9]{32}$/i.test(value)) as string | undefined || null;
}
async function loadDashboard(env: Env) {
  const [authUsers, profiles] = await Promise.all([listAuthUsers(env), pagedRest<Record<string, unknown>>(env, "profiles?select=*&order=user_id.asc")]);
  const profileMap = new Map(profiles.map(profile => [String(profile.user_id), profile]));
  const users = authUsers.map(user => { const profile = profileMap.get(user.id); return {
    user_id: user.id, email: user.email || "", created_at: user.created_at || "",
    name: String(profile?.display_name || user.user_metadata?.full_name || user.user_metadata?.name || ""),
    avatar_url: String(profile?.avatar_url || user.user_metadata?.avatar_url || user.user_metadata?.picture || ""),
    discord_id: typeof profile?.discord_id === "string" ? profile.discord_id : null,
    discord_avatar_hash: getDiscordAvatarHash(user),
    roblox_username: typeof profile?.roblox_username === "string" ? profile.roblox_username : null,
    roblox_id: typeof profile?.roblox_id === "string" || typeof profile?.roblox_id === "number" ? String(profile.roblox_id) : null,
    show_roblox: profile?.show_roblox === true,
    is_creator: profile?.is_creator === true, has_banner: profile?.has_banner === true, is_banned: profile?.is_banned === true,
  }; });
  return { users, stats: { totalUsers: users.length, linkedDiscord: users.filter(user => user.discord_id).length }, capabilities: { isCreator: true, hasBanner: true } };
}
async function githubRequest(env: Env, path: string, init: RequestInit = {}) {
  if (!env.GITHUB_PAT) throw new Error("Falta GITHUB_PAT en las variables de Cloudflare Pages. Necesita permiso Actions: write para drillbobhii-star/rcc.");
  const response = await fetch("https://api.github.com/repos/" + REPO + path, {
    ...init,
    headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + env.GITHUB_PAT, "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json", ...(init.headers || {}), "User-Agent": "RCC-Admin-Panel" },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) { const detail = (await response.text()).slice(0, 500); throw Object.assign(new Error("GitHub Actions respondió " + response.status + ": " + detail), { status: response.status }); }
  if (response.status === 204) return null;
  return await response.json() as Record<string, unknown>;
}
async function collectorStatus(env: Env) {
  if (!env.GITHUB_PAT) return { configured: false, message: "Falta configurar GITHUB_PAT en Cloudflare Pages.", collectors: [] };
  const collectors = await Promise.all(Object.entries(COLLECTORS).map(async ([id, config]) => {
    const payload = await githubRequest(env, "/actions/workflows/" + config.workflow + "/runs?branch=main&per_page=5") as { workflow_runs?: Array<Record<string, unknown>> };
    const runs = Array.isArray(payload.workflow_runs) ? payload.workflow_runs : [];
    const latestId = runs[0]?.id;
    let latestJobs: Array<Record<string, unknown>> = [];
    if (typeof latestId === "number") {
      const jobPayload = await githubRequest(env, "/actions/runs/" + latestId + "/jobs?per_page=30") as { jobs?: Array<Record<string, unknown>> };
      latestJobs = Array.isArray(jobPayload.jobs) ? jobPayload.jobs.map(job => ({
        name: job.name, status: job.status, conclusion: job.conclusion,
        steps: Array.isArray(job.steps) ? (job.steps as Array<Record<string, unknown>>).map(step => ({
          name: step.name, status: step.status, conclusion: step.conclusion,
        })) : [],
      })) : [];
    }
    return { id, label: config.label, workflow: config.workflow, latestJobs, runs: runs.map(run => ({
      id: run.id, run_number: run.run_number, status: run.status, conclusion: run.conclusion,
      event: run.event, created_at: run.created_at, updated_at: run.updated_at, html_url: run.html_url,
    })) };
  }));
  return { configured: true, collectors };
}
async function readCollectorConfig(env: Env): Promise<Record<string, unknown> & { configured?: boolean }> {
  try {
    const variable = await githubRequest(env, "/actions/variables/" + SCHEDULE_VARIABLE) as { value?: string };
    const saved = JSON.parse(String(variable.value || "{}")) as Record<string, unknown>;
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) throw new Error("La programación guardada no es un objeto JSON válido.");
    return { ...saved, configured: true };
  } catch (error) {
    if (Number((error as { status?: number })?.status) === 404) return { ...DEFAULT_SCHEDULE, dispatchQueue: [], configured: false };
    throw error;
  }
}
async function writeCollectorConfig(env: Env, config: Record<string, unknown> & { configured?: boolean }) {
  const stored = { ...config };
  delete stored.configured;
  const value = JSON.stringify(stored);
  if (config.configured === false) {
    await githubRequest(env, "/actions/variables", { method: "POST", body: JSON.stringify({ name: SCHEDULE_VARIABLE, value }) });
  } else {
    await githubRequest(env, "/actions/variables/" + SCHEDULE_VARIABLE, { method: "PATCH", body: JSON.stringify({ value }) });
  }
  return stored;
}
async function getCollectorSchedule(env: Env) {
  const saved = await readCollectorConfig(env);
  const intervalMinutes = Number(saved.intervalMinutes);
  const collectors = Array.isArray(saved.collectors) ? saved.collectors.filter(id => typeof id === "string" && Object.hasOwn(COLLECTORS, id)) : DEFAULT_SCHEDULE.collectors;
  const queuedCollectors = Array.isArray(saved.dispatchQueue) ? saved.dispatchQueue.filter(id => typeof id === "string" && Object.hasOwn(COLLECTORS, id)) : [];
  return {
    enabled: saved.enabled === true,
    intervalMinutes: Number.isInteger(intervalMinutes) && intervalMinutes >= 15 && intervalMinutes <= 43200 ? intervalMinutes : DEFAULT_SCHEDULE.intervalMinutes,
    collectors: collectors.length ? collectors : DEFAULT_SCHEDULE.collectors,
    lastRunAt: typeof saved.lastRunAt === "string" ? saved.lastRunAt : null,
    nextRunAt: typeof saved.nextRunAt === "string" ? saved.nextRunAt : null,
    queuedCollectors,
    configured: saved.configured !== false,
  };
}
async function saveCollectorSchedule(env: Env, body: Record<string, unknown>) {
  const enabled = body.enabled === true;
  const intervalMinutes = Number(body.intervalMinutes);
  if (!Number.isInteger(intervalMinutes) || intervalMinutes < 15 || intervalMinutes > 43200) {
    throw Object.assign(new Error("El intervalo debe estar entre 15 minutos y 30 días."), { status: 400 });
  }
  if (!Array.isArray(body.collectors)) throw Object.assign(new Error("Selecciona al menos un recolector."), { status: 400 });
  const collectors = [...new Set(body.collectors.filter((id): id is string => typeof id === "string" && Object.hasOwn(COLLECTORS, id)))];
  if (!collectors.length) throw Object.assign(new Error("Selecciona al menos un recolector."), { status: 400 });
  const existing = await readCollectorConfig(env);
  const schedule = {
    ...existing,
    enabled,
    intervalMinutes,
    collectors,
    lastRunAt: typeof existing.lastRunAt === "string" ? existing.lastRunAt : null,
    nextRunAt: enabled ? new Date(Date.now() + intervalMinutes * 60000).toISOString() : null,
  };
  await writeCollectorConfig(env, schedule);
  return { ok: true, schedule: { ...schedule, configured: true } };
}
async function queueCollectorDispatches(env: Env, requested: unknown[]) {
  const ids = [...new Set(requested.filter((id): id is string => typeof id === "string" && Object.hasOwn(COLLECTORS, id)))];
  if (!ids.length) throw Object.assign(new Error("Selecciona al menos un recolector válido."), { status: 400 });
  const existing = await readCollectorConfig(env);
  const queue = Array.isArray(existing.dispatchQueue)
    ? existing.dispatchQueue.filter((id): id is string => typeof id === "string" && Object.hasOwn(COLLECTORS, id))
    : [];
  for (const id of ids) if (!queue.includes(id)) queue.push(id);
  await writeCollectorConfig(env, { ...existing, dispatchQueue: queue });
  // Manual runs use the same serialized dispatcher instead of firing several
  // catalog writers directly from the admin panel.
  await githubRequest(env, "/actions/workflows/collector-schedule-dispatcher.yml/dispatches", {
    method: "POST",
    body: JSON.stringify({ ref: "main" }),
  });
  return {
    ok: true,
    queued: ids,
    queuedCollectors: queue,
    message: "Recolectores añadidos a la cola. Se ejecutarán uno por uno cuando el catálogo esté libre.",
  };
}
async function dispatchCollector(env: Env, id: string) {
  if (!(id in COLLECTORS)) throw Object.assign(new Error("Recolector no permitido."), { status: 400 });
  return queueCollectorDispatches(env, [id]);
}
export async function onRequest({ request, env }: { request: Request; env: Env }) {
  if (!["GET", "POST"].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
  const origin = request.headers.get("origin"); if (origin && origin !== new URL(request.url).origin) return json({ error: "Origen no permitido." }, 403);
  const auth = await requireAdmin(request, env); if (auth instanceof Response) return auth;
  try {
    if (request.method === "GET") {
      if (new URL(request.url).searchParams.get("action") === "collector-status") return json(await collectorStatus(env));
      if (new URL(request.url).searchParams.get("action") === "collector-schedule") return json(await getCollectorSchedule(env));
      return json(await loadDashboard(env));
    }
    const length = Number(request.headers.get("content-length") || 0); if (length > 12000) return json({ error: "Solicitud demasiado grande." }, 413);
    const body = await request.json() as Record<string, unknown>; const action = String(body.action || "");
    const userId = typeof body.userId === "string" ? body.userId : "";
    if (userId && !/^[0-9a-f-]{36}$/i.test(userId)) return json({ error: "userId inválido." }, 400);
    if (action === "setFlag") {
      const field = String(body.field || ""); if (typeof body.value !== "boolean" || !userId) return json({ error: "Datos incompletos." }, 400);
      await setProfileFlag(env, userId, field, body.value); return json({ ok: true, field, value: body.value });
    }
    if (action === "unlinkDiscord") {
      if (!userId) return json({ error: "Selecciona un usuario." }, 400);
      await rest(env, "profiles?user_id=eq." + encodeURIComponent(userId), { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ discord_id: null }) });
      return json({ ok: true });
    }
    if (action === "saveCollectorSchedule") return json(await saveCollectorSchedule(env, body));
    if (action === "dispatchCollectors") {
      const collectors = Array.isArray(body.collectors) ? body.collectors : [];
      return json(await queueCollectorDispatches(env, collectors), 202);
    }
    if (action === "dispatchCollector") {
      const collector = typeof body.collector === "string" ? body.collector : "";
      return json(await dispatchCollector(env, collector), 202);
    }
    return json({ error: "Acción administrativa desconocida." }, 400);
  } catch (error) {
    console.error("[RCC Admin Dashboard]", error);
    const status = Number((error as { status?: number })?.status || 500);
    return json({ error: error instanceof Error ? error.message : "No se pudo completar la operación administrativa." }, status >= 400 && status < 600 ? status : 500);
  }
}
