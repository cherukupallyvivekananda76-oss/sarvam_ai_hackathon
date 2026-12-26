import { NextResponse } from "next/server";
import { callStartContext } from "@/lib/voice";
import { apiError } from "@/lib/http";
import { limited } from "@/lib/rate";
export async function POST(request:Request){
  if(limited(request,"voice-context"))return apiError("Too many requests",429);
  const secret=process.env.SARVAM_TOOL_SECRET;
  if(!secret)return apiError("Voice context is not configured",503);
  if(request.headers.get("authorization")!==`Bearer ${secret}`)return apiError("Unauthorized",401);
  try{return NextResponse.json(await callStartContext());}catch{return NextResponse.json({owner_name:process.env.OWNER_NAME||"Vivek",status:"unknown",activity:null,available_after:null,timezone:process.env.APP_TIMEZONE||"Asia/Kolkata"});}
}
