import { addDays, localDate, localToUtc } from "../lib/time";
const base=process.env.APP_URL||"http://localhost:3000";
async function request<T>(path:string,method="GET",body?:unknown):Promise<T>{
  const response=await fetch(`${base}${path}`,{method,headers:body?{"Content-Type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined});
  const json=await response.json() as T & {error?:string};
  if(!response.ok)throw new Error(`${method} ${path}: ${response.status} ${json.error||""}`);
  return json;
}
async function main(){
const session=await request<{authenticated:boolean;demo:boolean}>("/api/auth/session");
if(!session.authenticated||!session.demo)throw new Error("Smoke test requires authenticated localhost demo mode");
const {call}=await request<{call:{id:string}}>("/api/calls/demo","POST",{callerName:"Smoke Test",purpose:"Check the project demo",language:"en-IN",urgency:"normal"});
const {proposals}=await request<{proposals:{id:string}[]}>("/api/scheduler/chat","POST",{prompt:"Schedule 30 minutes for callback tomorrow after 3 PM",sourceCallId:call.id});
if(!proposals.length)throw new Error("No scheduling proposal returned");
const before=await request<{events:{providerEventId:string}[]}>("/api/calendar?view=week");
const id=proposals[0].id.replace(/-/g,"");
if(before.events.some((event)=>event.providerEventId===id))throw new Error("Event existed before approval");
await request("/api/scheduler/approve","POST",{id:proposals[0].id});
await request("/api/scheduler/approve","POST",{id:proposals[0].id});
const after=await request<{events:{providerEventId:string}[]}>("/api/calendar?view=week");
if(after.events.filter((event)=>event.providerEventId===id).length!==1)throw new Error("Approval did not create exactly one event");
const {preferences}=await request<{preferences:Record<string,unknown>}>("/api/preferences");
await request("/api/preferences","PUT",preferences);
const {task}=await request<{task:{id:string}}>("/api/tasks","POST",{title:"Smoke task",durationMinutes:30,priority:"normal"});
await request(`/api/tasks/${task.id}`,"PATCH",{status:"completed"});
const demoDay=addDays(localDate(new Date()),1);
const startTime=localToUtc(demoDay,"20:00").toISOString();
const endTime=localToUtc(demoDay,"20:30").toISOString();
const {event}=await request<{event:{id:string}}>("/api/calendar/events","POST",{title:"Smoke manual event",startTime,endTime});
await request(`/api/calendar/events/${event.id}`,"PATCH",{title:"Smoke edited event",startTime,endTime});
await request(`/api/calendar/events/${event.id}`,"DELETE");
console.log("Smoke passed: call → approved event; preferences, task and manual event controls");
}
void main();
