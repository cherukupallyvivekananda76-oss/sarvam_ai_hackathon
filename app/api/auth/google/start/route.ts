import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { ownerGuard } from "@/lib/auth";
import { oauthUrl } from "@/lib/google";
import { apiError } from "@/lib/http";
export async function GET(request:Request){
  const guard=ownerGuard(request);if(guard)return guard;
  try {const state=randomBytes(24).toString("hex");const response=NextResponse.redirect(oauthUrl(state));response.cookies.set("google_oauth_state",state,{httpOnly:true,sameSite:"lax",path:"/",maxAge:600});return response;}
  catch(error){return apiError(error);}
}
