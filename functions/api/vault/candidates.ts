import { proxyVault } from "../lib/vault-proxy";
type Env = Parameters<typeof proxyVault>[1];
const allowed=new Set(["discovered","needs_review","pending_license","approved","stored","rejected"]);
export async function onRequestGet({request,env}:{request:Request;env:Env}) {
  const url=new URL(request.url); const status=url.searchParams.get("status");
  if(status && !allowed.has(status)) return Response.json({error:"Estado de candidato inválido."},{status:400});
  return proxyVault(request,env,"/api/vault/candidates"+url.search);
}
