import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { config } from "./config";
import { calculateAvailability, isFresh } from "./availability";
import { addDays, localDate, localToUtc } from "./time";
import { getPreferences, getSyncState, listEvents, upsertCall } from "./store";
import { syncCalendar } from "./google";
import type { Availability } from "./availability";
import type { CallLog, Urgency } from "./types";

export async function cachedAvailability(now=new Date()):Promise<Availability> {
  const state=await getSyncState();
  const day=localDate(now);
  const events=await listEvents(localToUtc(addDays(day,-1),"00:00").toISOString(),localToUtc(addDays(day,config.lookaheadDays+1),"00:00").toISOString());
  return calculateAvailability(now,events,await getPreferences(),state);
}
export async function callStartContext(now=new Date()):Promise<{owner_name:string;status:string;activity:string|null;available_after:string|null;timezone:string}> {
  const state=await getSyncState();
  if(!isFresh(state,now))await syncCalendar(true);
  const availability=await cachedAvailability(now);
  return {owner_name:config.ownerName,status:availability.status,activity:availability.activity,available_after:availability.availableAfter,timezone:config.timezone};
}

export function verifySarvamSignature(raw:Buffer,timestamp:string|null,signature:string|null,secret:string,now=Date.now()):boolean {
  if(!timestamp||!signature||!secret||!/^\d+$/.test(timestamp)||!/^sha256=[a-f0-9]{64}$/i.test(signature))return false;
  if(Math.abs(now-Number(timestamp)*1000)>5*60_000)return false;
  const expected=`sha256=${createHmac("sha256",secret).update(timestamp).update(".").update(raw).digest("hex")}`;
  return timingSafeEqual(Buffer.from(expected),Buffer.from(signature));
}

export const sarvamPayload=z.object({
  interaction_id:z.string().min(1),
  user_phone_number:z.string().optional().nullable(),
  start_datetime:z.string().optional().nullable(),
  duration:z.number().optional().nullable(),
  output_agent_variables:z.record(z.string(),z.unknown()).optional().nullable(),
  final_agent_variables:z.record(z.string(),z.unknown()).optional().nullable(),
  deployment_id:z.string().optional(),
}).passthrough();

function text(value:unknown,max=500):string|null{return typeof value==="string"&&value.trim()?value.trim().slice(0,max):null;}
function urgency(value:unknown):Urgency {return value==="urgent"||value==="low"||value==="normal"?value:"unknown";}
export async function ingestSarvam(payload:z.infer<typeof sarvamPayload>):Promise<CallLog> {
  const vars={...payload.final_agent_variables,...payload.output_agent_variables};
  const receivedAt=payload.start_datetime && !Number.isNaN(Date.parse(payload.start_datetime))?new Date(payload.start_datetime).toISOString():new Date().toISOString();
  // The callback recommendation is calculated from trusted cache, never from caller or model text.
  const safe=await cachedAvailability(new Date(receivedAt));
  const call:CallLog={
    id:randomUUID(),provider:"sarvam",interactionId:payload.interaction_id,channel:"exotel",
    callerName:text(vars.caller_name||vars.customer_name,100)||"Unknown",phoneNumber:text(payload.user_phone_number,30),
    purpose:text(vars.purpose||vars.call_purpose),summary:text(vars.summary),urgency:urgency(vars.urgency),language:text(vars.language,20),
    ownerStatus:safe.status,suggestedCallbackTime:safe.availableAfter,receivedAt,durationSeconds:payload.duration?Math.round(payload.duration):null,
    outcome:text(vars.call_outcome,60),status:"pending",
  };
  if(!call.summary && call.purpose)call.summary=`${call.callerName}: ${call.purpose}`;
  return upsertCall(call);
}
