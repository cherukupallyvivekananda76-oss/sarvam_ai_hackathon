import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isLocalDemoRequest, ownerGuard } from "@/lib/auth";
import { config } from "@/lib/config";
import { apiError, bodyJson } from "@/lib/http";
import { upsertCall } from "@/lib/store";
import { cachedAvailability } from "@/lib/voice";
const schema=z.object({callerName:z.string().max(100).optional(),phoneNumber:z.string().max(30).optional(),purpose:z.string().min(1).max(500),language:z.string().max(20).optional(),urgency:z.enum(["urgent","normal","low"]).default("normal")});
export async function POST(request:Request){const guard=ownerGuard(request);if(guard)return guard;if(!config.demo||!isLocalDemoRequest(request))return apiError("Simulation is available only on local demo mode",403);
  try {const input=schema.parse(await bodyJson(request));const safe=await cachedAvailability();const call=await upsertCall({id:randomUUID(),provider:"demo",interactionId:randomUUID(),channel:"simulation",callerName:input.callerName||"Unknown",phoneNumber:input.phoneNumber||null,purpose:input.purpose,summary:`${input.callerName||"Caller"}: ${input.purpose}`,urgency:input.urgency,language:input.language||"en-IN",ownerStatus:safe.status,suggestedCallbackTime:safe.availableAfter,receivedAt:new Date().toISOString(),durationSeconds:null,outcome:"simulated",status:"pending"});return NextResponse.json({call,simulation:true});}
  catch(error){return apiError(error);}
}
