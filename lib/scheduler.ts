import { randomUUID } from "node:crypto";
import { z } from "zod";
import { config } from "./config";
import { busyIntervals, findSlot, freeWindows } from "./availability";
import { addDays, localDate, localToUtc } from "./time";
import { createGoogleEvent, recheckGoogle, syncCalendar } from "./google";
import { claimProposal, createProposal, getCall, getPreferences, getProposal, listCalls, listEvents, saveEvent, updateCall, updateProposal } from "./store";
import type { CalendarEvent, Preferences, Proposal } from "./types";

const intentSchema=z.object({title:z.string().min(1).max(120),durationMinutes:z.number().int().min(15).max(480),day:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),after:z.string().regex(/^\d{2}:\d{2}$/).optional(),before:z.string().regex(/^\d{2}:\d{2}$/).optional(),callback:z.boolean().default(false)});
type Intent=z.infer<typeof intentSchema>;

function wordNumber(value:string):number|null {
  const map:Record<string,number>={one:1,two:2,three:3,four:4,thirty:30,forty:40,fortyfive:45,sixty:60,ninety:90};
  return /^\d+$/.test(value)?Number(value):map[value.toLowerCase()]??null;
}
function parseClock(input:string):string|undefined {
  const match=input.match(/(?:after|before|at)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if(!match)return undefined;
  let hour=Number(match[1]);const minute=Number(match[2]||0);
  if(match[3]?.toLowerCase()==="pm" && hour<12)hour+=12;
  if(match[3]?.toLowerCase()==="am" && hour===12)hour=0;
  if(hour>23||minute>59)return undefined;
  return `${String(hour).padStart(2,"0")}:${String(minute).padStart(2,"0")}`;
}
function simpleIntent(prompt:string,now:Date):Intent|null {
  const lower=prompt.toLowerCase();
  const duration=lower.match(/(\d+|one|two|three|four|thirty|forty|sixty|ninety)[ -]?(hour|hours|hr|minute|minutes|min)\b/);
  if(!duration)return null;
  const amount=wordNumber(duration[1]);if(!amount)return null;
  const durationMinutes=duration[2].startsWith("h")?amount*60:amount;
  let day=localDate(now);
  if(lower.includes("tomorrow"))day=addDays(day,1);
  else if(!lower.includes("today")&&!lower.includes("this week"))return null;
  let title=prompt.match(/(?:for|on)\s+(.+?)(?:\s+(?:today|tomorrow|after|before|in the morning|this week)|[.!?]|$)/i)?.[1]?.trim()||"Scheduled task";
  title=title.replace(/^the\s+/i,"").slice(0,120);
  let after=lower.includes("morning")?"09:00":undefined;
  let before=lower.includes("morning")?"12:00":undefined;
  if(lower.includes("afternoon")){after="12:00";before="18:00";}
  const clock=parseClock(lower);
  if(clock){if(lower.includes("before"))before=clock;else after=clock;}
  return intentSchema.safeParse({title,durationMinutes,day,after,before,callback:/callback|pending call/.test(lower)}).data||null;
}

async function nvidiaIntents(prompt:string,now:Date):Promise<Intent[]|null> {
  if(!process.env.NVIDIA_API_KEY||!process.env.NVIDIA_MODEL)return null;
  const base=(process.env.NVIDIA_BASE_URL||"https://integrate.api.nvidia.com/v1").replace(/\/$/,"");
  const response=await fetch(`${base}/chat/completions`,{method:"POST",headers:{Authorization:`Bearer ${process.env.NVIDIA_API_KEY}`,"Content-Type":"application/json"},body:JSON.stringify({model:process.env.NVIDIA_MODEL,temperature:0,max_tokens:350,messages:[{role:"system",content:`Parse scheduling requests into JSON only: {"intents":[{"title":"...","durationMinutes":30,"day":"YYYY-MM-DD","after":"HH:MM","before":"HH:MM","callback":false}]}. Current local day ${localDate(now)}, timezone ${config.timezone}. Use only dates/durations stated or unambiguously implied. Return an empty intents array if unclear. Do not invent commitments or calendar events.`},{role:"user",content:prompt.slice(0,500)}]}),signal:AbortSignal.timeout(8_000)});
  if(!response.ok)throw new Error(`NVIDIA unavailable (${response.status})`);
  const json=await response.json() as {choices?:{message?:{content?:string}}[]};
  const content=json.choices?.[0]?.message?.content||"";
  const parsed=JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g,"")) as {intents?:unknown[]};
  const items=z.array(intentSchema).max(5).safeParse(parsed.intents);
  return items.success?items.data:null;
}

function preservesFocus(start:number,end:number,day:string,events:CalendarEvent[],prefs:Preferences):boolean {
  if(prefs.focusMinutes<=0)return true;
  const existingFocus=events.some((event)=>/focus|project work/i.test(event.title) && new Date(event.endTime).getTime()-new Date(event.startTime).getTime()>=prefs.focusMinutes*60_000);
  if(existingFocus)return true;
  const free=freeWindows(day,events,prefs);
  const originallyPossible=free.some((window)=>window.end-window.start>=prefs.focusMinutes*60_000);
  if(!originallyPossible)return true;
  return free.some((window)=>{
    const left=Math.max(0,Math.min(start,window.end)-window.start);
    const right=Math.max(0,window.end-Math.max(end,window.start));
    return Math.max(left,right)>=prefs.focusMinutes*60_000;
  });
}

export async function proposeFromPrompt(prompt:string,sourceCallId?:string):Promise<{proposals:Proposal[];message?:string}> {
  const now=new Date();
  let intents:Intent[]=[];
  let pendingCallIds:string[]=[];
  if(/arrange.*pending calls/i.test(prompt)){
    const calls=(await listCalls()).filter((call)=>call.status==="pending").sort((a,b)=>(a.urgency==="urgent"?-1:1)-(b.urgency==="urgent"?-1:1));
    const selected=calls.slice(0,5);
    pendingCallIds=selected.map((call)=>call.id);
    intents=selected.map((call,index)=>({title:`Callback: ${call.callerName}`,durationMinutes:30,day:addDays(localDate(now),index?1:0),after:"15:00",callback:true}));
  } else {
    const simple=simpleIntent(prompt,now);
    if(simple)intents=[simple];
    else try {intents=await nvidiaIntents(prompt,now)||[];} catch {intents=[];}
  }
  if(!intents.length)return {proposals:[],message:"Please include a date and duration, for example: Schedule 30 minutes for a callback tomorrow after 3 PM."};
  const prefs=await getPreferences();
  const proposals:Proposal[]=[];
  const reserved:CalendarEvent[]=[];
  for(const [intentIndex,intent] of intents.entries()){
    let slot=null,selectedDay=intent.day;
    for(let offset=0;offset<7;offset++){
      const day=addDays(intent.day,offset);
      const start=localToUtc(day,"00:00").toISOString();const end=localToUtc(addDays(day,1),"00:00").toISOString();
      const events=[...await listEvents(start,end),...reserved];
      const candidate=findSlot({now,day,durationMinutes:intent.durationMinutes,after:offset?undefined:intent.after,before:offset?undefined:intent.before,callback:intent.callback,events,prefs});
      if(candidate && (/focus|project work/i.test(intent.title)||preservesFocus(candidate.start,candidate.end,day,events,prefs))){slot=candidate;selectedDay=day;break;}
    }
    if(!slot)continue;
    const createdAt=now.toISOString();
    const proposal:Proposal={id:randomUUID(),sourceCallId:sourceCallId||pendingCallIds[intentIndex]||null,title:intent.title,startTime:new Date(slot.start).toISOString(),endTime:new Date(slot.end).toISOString(),reason:`Available ${selectedDay} within working hours, buffers and blocked periods; no cached calendar conflict.`,status:"pending",version:1,approvalId:null,providerEventId:null,lastError:null,createdAt,expiresAt:new Date(now.getTime()+30*60_000).toISOString()};
    await createProposal(proposal);
    proposals.push(proposal);
    reserved.push({id:proposal.id,providerEventId:proposal.id,calendarId:config.calendarId,title:proposal.title,startTime:proposal.startTime,endTime:proposal.endTime,status:"confirmed",transparency:"opaque",allDay:false});
  }
  return {proposals,message:proposals.length<intents.length?"Some tasks had no suitable slot within seven days.":undefined};
}

export async function approveProposal(id:string):Promise<Proposal> {
  const existing=await getProposal(id);
  if(!existing)throw new Error("Proposal not found");
  if(existing.status==="approved")return existing;
  const claimed=await claimProposal(id,randomUUID());
  if(!claimed)throw new Error("Proposal is already being applied, rejected or expired");
  try {
    const prefs=await getPreferences();
    const day=localDate(new Date(claimed.startTime));
    const start=localToUtc(day,"00:00").toISOString();const end=localToUtc(addDays(day,1),"00:00").toISOString();
    const events=config.demo?await listEvents(start,end):await recheckGoogle(claimed.startTime,claimed.endTime);
    const candidateStart=new Date(claimed.startTime).getTime(),candidateEnd=new Date(claimed.endTime).getTime();
    const available=freeWindows(day,events,prefs).some((window)=>window.start<=candidateStart&&window.end>=candidateEnd);
    const conflict=busyIntervals(events,prefs.bufferMinutes).some((interval)=>interval.start<candidateEnd&&interval.end>candidateStart);
    if(!available||conflict){await updateProposal(id,{status:"rejected",lastError:"Calendar changed; request another slot"});throw new Error("Calendar changed; request another slot");}
    const event:CalendarEvent={id:randomUUID(),calendarId:config.demo?"demo":config.calendarId,providerEventId:claimed.id.replace(/-/g,""),title:claimed.title,startTime:claimed.startTime,endTime:claimed.endTime,status:"confirmed",transparency:"opaque",allDay:false};
    const created=await createGoogleEvent(event);
    await saveEvent({...created,id:event.id});
    await updateProposal(id,{status:"approved",providerEventId:created.providerEventId,lastError:null});
    if(claimed.sourceCallId && await getCall(claimed.sourceCallId))await updateCall(claimed.sourceCallId,{status:"scheduled"});
    await syncCalendar(true);
    return (await getProposal(id))!;
  } catch(error) {
    const current=await getProposal(id);
    if(current?.status==="applying")await updateProposal(id,{status:"pending",lastError:error instanceof Error?error.message:"Approval failed"});
    throw error;
  }
}

export async function alternativeProposal(id:string):Promise<Proposal> {
  const original=await getProposal(id);
  if(!original||original.status!=="pending")throw new Error("Proposal is not pending");
  const prefs=await getPreferences(),now=new Date();
  const durationMinutes=Math.round((new Date(original.endTime).getTime()-new Date(original.startTime).getTime())/60_000);
  const firstDay=localDate(new Date(original.startTime));
  for(let offset=0;offset<7;offset++){
    const day=addDays(firstDay,offset),start=localToUtc(day,"00:00").toISOString(),end=localToUtc(addDays(day,1),"00:00").toISOString();
    const events=await listEvents(start,end);
    const minimum=offset?now:new Date(new Date(original.endTime).getTime()+prefs.bufferMinutes*60_000);
    const slot=findSlot({now:minimum,day,durationMinutes,callback:Boolean(original.sourceCallId||/callback/i.test(original.title)),events,prefs});
    if(!slot)continue;
    const proposal:Proposal={...original,id:randomUUID(),startTime:new Date(slot.start).toISOString(),endTime:new Date(slot.end).toISOString(),reason:"Next available slot after the prior suggestion, with no cached conflict.",status:"pending",version:original.version+1,approvalId:null,providerEventId:null,lastError:null,createdAt:now.toISOString(),expiresAt:new Date(now.getTime()+30*60_000).toISOString()};
    await createProposal(proposal);
    await updateProposal(original.id,{status:"rejected",lastError:"Another slot requested"});
    return proposal;
  }
  throw new Error("No later slot found within seven days");
}
