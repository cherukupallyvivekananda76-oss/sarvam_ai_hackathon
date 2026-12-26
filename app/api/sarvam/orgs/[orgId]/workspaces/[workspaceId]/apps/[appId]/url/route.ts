import { NextResponse } from "next/server";
import { ownerGuard } from "@/lib/auth";
import { apiError } from "@/lib/http";
type Ctx={params:Promise<{orgId:string;workspaceId:string;appId:string}>};
export async function GET(request:Request,{params}:Ctx){const guard=ownerGuard(request);if(guard)return guard;
  const {orgId,workspaceId,appId}=await params;
  if(!process.env.SARVAM_API_KEY||orgId!==process.env.SARVAM_ORG_ID||workspaceId!==process.env.SARVAM_WORKSPACE_ID||appId!==process.env.SARVAM_AGENT_ID)return apiError("Sarvam browser voice is not configured",503);
  const incoming=new URL(request.url);
  if(incoming.searchParams.get("interaction_type")!=="call")return apiError("Only voice calls are enabled");
  const upstream=new URL(`https://apps.sarvam.ai/api/app-runtime/orgs/${encodeURIComponent(orgId)}/workspaces/${encodeURIComponent(workspaceId)}/apps/${encodeURIComponent(appId)}/url`);
  upstream.searchParams.set("interaction_type","call");
  const version=incoming.searchParams.get("version");if(version&&/^\d+$/.test(version))upstream.searchParams.set("version",version);
  try {const response=await fetch(upstream,{headers:{"X-API-Key":process.env.SARVAM_API_KEY},signal:AbortSignal.timeout(10_000)});const data=await response.text();return new NextResponse(data,{status:response.status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});}
  catch{return apiError("Sarvam browser connection failed",502);}
}
