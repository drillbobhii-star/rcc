import { proxyVault } from "../lib/vault-proxy";
type Env = Parameters<typeof proxyVault>[1];
export async function onRequestGet({request,env}:{request:Request;env:Env}) { return proxyVault(request,env,"/api/vault/jobs"); }
export async function onRequestPost({request,env}:{request:Request;env:Env}) { return proxyVault(request,env,"/api/vault/jobs"); }
