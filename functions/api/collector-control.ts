type Env = { SUPABASE_URL?: string; SUPABASE_ANON_KEY?: string; GITHUB_PAT?: string };
type User = { email?: string };
const ADMIN_EMAIL = "drillbobhii@gmail.com";
const PROJECT_URL = "https://cbkrpyfkteomcukdisdw.supabase.co";
const REPO = "drillbobhii-star/rcc";
const VARIABLE = "RCC_COLLECTOR_SCHEDULE_JSON";
const DEFAULT = { enabled: false, intervalMinutes: 1440, collectors: ["roblox", "expansion", "sources"], lastRunAt: null, nextRunAt: null, dispatchQueue: [] };
const COLLECTORS = {
  roblox: { workflow: "bulk-import.yml", label: "Roblox Bulk Import", inputs: { max_pages: "200", target: "0", include_code: "true" } },
  expansion: { workflow: "expand-static-catalog.yml", label: "Expansión multiplataforma", inputs: { scriptblox_target: "10000", rscripts_target: "5000", fivem_target: "4000", robloxscripts_target: "10000", greasyfork_target: "5000" } },
  sources: { workflow: "import-configured-public-sources.yml", label: "Fuentes públicas configuradas", inputs: { apply: "true", max_urls: "2000", target: "2000", max_indexes: "50", delay_ms: "1200" } }
} as const;
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store", Pragma: "no-cache" } });
const base = (env: Env) => (env.SUPABASE_URL || PROJECT_URL).replace(/\/+$/, "");
async function authorize(request: Request, env: Env) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token || !env.SUPABASE_ANON_KEY) return json({ error: "Inicia sesión para continuar." }, 401);
  try {
    const response = await fetch(base(env) + "/auth/v1/user", { headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: "Bearer " + token }, signal: AbortSignal.timeout(10000) });
    if (!response.ok) return json({ error: "La sesión no es válida." }, 401);
    const user = await response.json() as User;
    if (user.email?.trim().toLowerCase() !== ADMIN_EMAIL) return json({ error: "Acceso denegado." }, 403);
    return null;
  } catch { return json({ error: "No se pudo verificar la sesión." }, 503); }
}
function ghHeaders(env: Env) {
  if (!env.GITHUB_PAT) throw Object.assign(new Error("Falta GITHUB_PAT en Cloudflare Pages."), { status: 503 });
  return { Accept: "application/vnd.github+json", Authorization: "Bearer " + env.GITHUB_PAT, "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json", "User-Agent": "RCC-Collector-Control-Center" };
}
async function gh(env: Env, path: string, init: RequestInit = {}) {
  const response = await fetch("https://api.github.com/repos/" + REPO + path, { ...init, headers: { ...ghHeaders(env), ...(init.headers || {}) }, signal: AbortSignal.timeout(20000) });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw Object.assign(new Error("GitHub API " + response.status + ": " + detail), { status: response.status });
  }
  if (response.status === 204) return null;
  return response.json() as Promise<any>;
}
async function schedule(env: Env) {
  try {
    const value = await gh(env, "/actions/variables/" + VARIABLE);
    const parsed = JSON.parse(String(value.value || "{}"));
    return { ...DEFAULT, ...parsed, configured: true };
  } catch (error) {
    if ((error as any).status === 404) return { ...DEFAULT, configured: false };
    throw error;
  }
}
async function saveSchedule(env: Env, body: any) {
  const intervalMinutes = Number(body.intervalMinutes);
  const collectors = Array.isArray(body.collectors) ? [...new Set(body.collectors.filter((id: string) => Object.hasOwn(COLLECTORS, id)))] : [];
  if (!Number.isInteger(intervalMinutes) || intervalMinutes < 15 || intervalMinutes > 43200 || !collectors.length) {
    throw Object.assign(new Error("Selecciona recolectores y un intervalo entre 15 minutos y 30 días."), { status: 400 });
  }
  const old = await schedule(env);
  const next = { ...old, enabled: body.enabled === true, intervalMinutes, collectors, nextRunAt: body.enabled === true ? new Date(Date.now() + intervalMinutes * 60000).toISOString() : null };
  delete (next as any).configured;
  const method = old.configured ? "PATCH" : "POST";
  const path = old.configured ? "/actions/variables/" + VARIABLE : "/actions/variables";
  await gh(env, path, { method, body: JSON.stringify(old.configured ? { value: JSON.stringify(next) } : { name: VARIABLE, value: JSON.stringify(next) }) });
  return { ...next, configured: true };
}
async function overview(env: Env) {
  const collectors = await Promise.all(Object.entries(COLLECTORS).map(async ([id, config]) => {
    const payload = await gh(env, "/actions/workflows/" + config.workflow + "/runs?branch=main&per_page=12");
    const runs = await Promise.all((payload.workflow_runs || []).map(async (run: any) => {
      let jobs: any[] = [];
      if (run.id) {
        try {
          const data = await gh(env, "/actions/runs/" + run.id + "/jobs?per_page=50");
          jobs = (data.jobs || []).map((job: any) => ({
            id: job.id, name: job.name, status: job.status, conclusion: job.conclusion,
            started_at: job.started_at, completed_at: job.completed_at,
            steps: (job.steps || []).map((step: any) => ({ name: step.name, status: step.status, conclusion: step.conclusion, number: step.number }))
          }));
        } catch { jobs = []; }
      }
      return { id: run.id, run_number: run.run_number, status: run.status, conclusion: run.conclusion, event: run.event, created_at: run.created_at, updated_at: run.updated_at, run_started_at: run.run_started_at, html_url: run.html_url, jobs };
    }));
    return { id, label: config.label, workflow: config.workflow, runs };
  }));
  return { configured: true, collectors, schedule: await schedule(env), fetchedAt: new Date().toISOString() };
}
async function jobLogs(env: Env, jobId: string) {
  if (!/^\d{1,20}$/.test(jobId)) throw Object.assign(new Error("ID de trabajo inválido."), { status: 400 });
  const response = await fetch("https://api.github.com/repos/" + REPO + "/actions/jobs/" + jobId + "/logs", {
    headers: ghHeaders(env), redirect: "manual", signal: AbortSignal.timeout(20000)
  });
  if (response.status === 302 || response.status === 301) {
    const location = response.headers.get("location");
    if (!location || !location.startsWith("https://")) throw new Error("GitHub no proporcionó un enlace de registros válido.");
    const logs = await fetch(location, { signal: AbortSignal.timeout(25000) });
    if (!logs.ok) throw new Error("No se pudieron descargar los registros del trabajo (" + logs.status + ").");
    const content = await logs.text();
    return { jobId, logs: content.slice(-180000), truncated: content.length > 180000 };
  }
  if (!response.ok) throw Object.assign(new Error("GitHub no permitió leer los registros (" + response.status + ")."), { status: response.status });
  const content = await response.text();
  return { jobId, logs: content.slice(-180000), truncated: content.length > 180000 };
}
export async function onRequest({ request, env }: { request: Request; env: Env }) {
  if (!["GET", "POST"].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return json({ error: "Origen no permitido." }, 403);
  const denied = await authorize(request, env); if (denied) return denied;
  try {
    if (request.method === "GET") {
      const params = new URL(request.url).searchParams;
      if (params.get("action") === "logs") return json(await jobLogs(env, params.get("job") || ""));
      if (params.get("action") === "schedule") return json(await schedule(env));
      return json(await overview(env));
    }
    const body = await request.json() as any;
    if (body.action === "dispatch") {
      const ids = [...new Set((Array.isArray(body.collectors) ? body.collectors : []).filter((id: string) => Object.hasOwn(COLLECTORS, id)))];
      if (!ids.length) throw Object.assign(new Error("Selecciona al menos un recolector."), { status: 400 });
      const current = await schedule(env);
      const queue = Array.isArray(current.dispatchQueue) ? current.dispatchQueue.filter((id: string) => Object.hasOwn(COLLECTORS, id)) : [];
      for (const id of ids) if (!queue.includes(id)) queue.push(id);
      const next = { ...current, dispatchQueue: queue }; delete (next as any).configured;
      if (current.configured) await gh(env, "/actions/variables/" + VARIABLE, { method: "PATCH", body: JSON.stringify({ value: JSON.stringify(next) }) });
      else await gh(env, "/actions/variables", { method: "POST", body: JSON.stringify({ name: VARIABLE, value: JSON.stringify(next) }) });
      await gh(env, "/actions/workflows/collector-schedule-dispatcher.yml/dispatches", { method: "POST", body: JSON.stringify({ ref: "main" }) });
      return json({ ok: true, message: "Añadido a la cola serializada.", queued: queue }, 202);
    }
    if (body.action === "save-schedule") return json({ ok: true, schedule: await saveSchedule(env, body) });
    if (body.action === "cancel") {
      const id = String(body.runId || "");
      if (!/^\d{1,20}$/.test(id)) throw Object.assign(new Error("ID de ejecución inválido."), { status: 400 });
      await gh(env, "/actions/runs/" + id + "/cancel", { method: "POST" });
      return json({ ok: true, message: "Solicitud de cancelación enviada a GitHub Actions." });
    }
    if (body.action === "rerun-failed") {
      const id = String(body.runId || "");
      if (!/^\d{1,20}$/.test(id)) throw Object.assign(new Error("ID de ejecución inválido."), { status: 400 });
      await gh(env, "/actions/runs/" + id + "/rerun-failed-jobs", { method: "POST" });
      return json({ ok: true, message: "Reintento de trabajos fallidos solicitado." });
    }
    throw Object.assign(new Error("Acción no permitida."), { status: 400 });
  } catch (error) {
    const status = Number((error as any)?.status || 500);
    console.error("[RCC Collector Control]", error);
    return json({ error: error instanceof Error ? error.message : "Error inesperado." }, status >= 400 && status < 600 ? status : 500);
  }
}
