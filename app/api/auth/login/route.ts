import { NextResponse } from "next/server";
import { setSession, verifyPassword } from "@/lib/auth";
import { apiError, bodyJson } from "@/lib/http";
export async function POST(request:Request){
  try {const body=await bodyJson(request) as {password?:string};if(!verifyPassword(body.password||""))return apiError("Invalid password",401);const response=NextResponse.json({ok:true});setSession(response);return response;}
  catch(error){return apiError(error);}
}
