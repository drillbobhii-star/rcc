type Env = { SUPABASE_URL?: string; SUPABASE_ANON_KEY?: string; RCC_VAULT_WORKER_URL?: string; RCC_VAULT_WORKER_TOKEN?: string };
type AuthUser = { id: string; email?: string };
const ADMIN_EMAIL = "drillbobhii@gmail.com";
function json(body: unknown, status=200) { return Response.json(body,{status,headers:{"Cache-Control":"no-store, max-age=0",Pragma:"no-cache"}}); }
async function requireAdmin(request: Request, env: Env): Promise<AuthUser | Response> {
  const header=request.headers.get("authorization") || "";
  const match=header.match(/^Bearer\s+(.+)$/i);
  if(!match) return json({error:"Inicia sesión para continuar."},401);
  if(!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return json({error:"Falta configurar Supabase en Cloudflare Pages."},503);
  try {
    const response=await fetch(env.SUPABASE_URL.replace(/\/+$/,"")+"/auth/v1/user",{headers:{apikey:env.SUPABASE_ANON_KEY,Authorization:"Bearer "+match[1]},signal:AbortSignal.timeout(10000)});
    if(!response.ok) return json({error:"La sesión no es válida."},401);
    const user=await response.json() as AuthUser;
    if((user.email || "").trim().toLowerCase()!==ADMIN_EMAIL) return json({error:"Acceso denegado."},403);
    return user;
  } catch { return json({error:"No se pudo verificar la sesión de administrador."},503); }
}
export async function proxyVault(request: Request, env: Env, upstreamPath: string) {
  const origin=request.headers.get("origin");
  if(origin && origin!==new URL(request.url).origin) return json({error:"Origen no permitido."},403);
  const user=await requireAdmin(request,env);
  if(user instanceof Response) return user;
  if(!env.RCC_VAULT_WORKER_URL || !env.RCC_VAULT_WORKER_TOKEN) return json({error:"La Bóveda IA aún no está conectada al servicio Railway."},503);
  if(request.method==="POST" && Number(request.headers.get("content-length") || 0)>16000) return json({error:"Solicitud demasiado grande."},413);
  try {
    const response=await fetch(env.RCC_VAULT_WORKER_URL.replace(/\/+$/,"")+upstreamPath,{
      method:request.method,
      headers:{Authorization:"Bearer "+env.RCC_VAULT_WORKER_TOKEN,"Content-Type":"application/json","X-RCC-Admin-Id":user.id},
      ...(request.method==="POST"?{body:await request.text()}:{}),
      signal:AbortSignal.timeout(25000)
    });
    return new Response(await response.text(),{status:response.status,headers:{"Content-Type":response.headers.get("content-type") || "application/json","Cache-Control":"no-store"}});
  } catch { return json({error:"No se pudo conectar con el servicio de la Bóveda IA."},502); }
}
