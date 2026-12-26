import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ownerGuard } from "@/lib/auth";
import { apiError, bodyJson } from "@/lib/http";
import { upsertCall } from "@/lib/store";
import { cachedAvailability } from "@/lib/voice";
const schema=z.object({interactionId:z.string().min(1).max(150),purpose:z.string().max(300).nullable(),language:z.string().max(20).optional()});
export async function POST(request:Request){const guard=ownerGuard(request);if(guard)return guard;
  if(!process.env.SARVAM_API_KEY||!process.env.SARVAM_AGENT_ID)return apiError("Live browser voice is not configured",503);
  try {const input=schema.parse(await bodyJson(request));const safe=await cachedAvailability();const call=await upsertCall({id:randomUUID(),provider:"sarvam-browser",interactionId:input.interactionId,channel:"browser-voice",callerName:"Unknown",phoneNumber:null,purpose:input.purpose,summary:input.purpose?`Browser voice caller: ${input.purpose}`:null,urgency:"unknown",language:input.language||null,ownerStatus:safe.status,suggestedCallbackTime:safe.availableAfter,receivedAt:new Date().toISOString(),durationSeconds:null,outcome:"browser voice session",status:"pending"});return NextResponse.json({call});}
  catch(error){return apiError(error);}
}
