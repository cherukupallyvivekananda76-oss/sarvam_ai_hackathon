import { NextResponse } from "next/server";
import { ownerGuard } from "@/lib/auth";
export async function GET(request:Request){const guard=ownerGuard(request);if(guard)return guard;
  const configured=Boolean(process.env.SARVAM_API_KEY&&process.env.SARVAM_ORG_ID&&process.env.SARVAM_WORKSPACE_ID&&process.env.SARVAM_AGENT_ID);
  return NextResponse.json({configured,orgId:configured?process.env.SARVAM_ORG_ID:null,workspaceId:configured?process.env.SARVAM_WORKSPACE_ID:null,appId:configured?process.env.SARVAM_AGENT_ID:null});
}
