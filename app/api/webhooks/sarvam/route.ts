import { NextResponse } from "next/server";
import { apiError } from "@/lib/http";
import { ingestSarvam, sarvamPayload, verifySarvamSignature } from "@/lib/voice";
import { limited } from "@/lib/rate";
export async function POST(request:Request){
  if(limited(request,"sarvam-webhook",120))return apiError("Too many requests",429);
  const secret=process.env.SARVAM_WEBHOOK_SIGNING_SECRET;
  if(!secret)return apiError("Webhook not configured",503);
  const raw=Buffer.from(await request.arrayBuffer());
  if(raw.length>64_000)return apiError("Payload too large",413);
  if(!verifySarvamSignature(raw,request.headers.get("sarvam-timestamp"),request.headers.get("sarvam-signature"),secret))return apiError("Invalid signature",401);
  try {const payload=sarvamPayload.parse(JSON.parse(raw.toString("utf8")));const call=await ingestSarvam(payload);return NextResponse.json({ok:true,id:call.id});}
  catch(error){return apiError(error);}
}
