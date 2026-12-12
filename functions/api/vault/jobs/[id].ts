import { proxyVault } from "../../lib/vault-proxy";
type Env = Parameters<typeof proxyVault>[1];
export async function onRequestGet({request,env,params}:{request:Request;env:Env;params:{id:string}}) {
  if(!/^[0-9a-f-]{36}$/i.test(params.id)) return Response.json({error:"ID de trabajo inválido."},{status:400});
  return proxyVault(request,env,"/api/vault/jobs/"+params.id);
}
