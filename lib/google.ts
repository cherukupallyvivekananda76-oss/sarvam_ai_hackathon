import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { config, configuredGoogle, requireEnv } from "./config";
import { addDays, localDate, localToUtc } from "./time";
import { claimSyncLease, getEncryptedTokens, getSyncState, releaseSyncLease, replaceEventWindow, saveEncryptedTokens, saveSyncState } from "./store";
import type { CalendarEvent } from "./types";

type Tokens = { access_token: string; refresh_token: string; expires_at: number };
type GoogleEvent = { id: string; summary?: string; status?: string; transparency?: string; start?: { dateTime?: string; date?: string }; end?: { dateTime?: string; date?: string } };
let googleApiRequests=0;
export function googleRequestCount():number{return googleApiRequests;}

function key(): Buffer { return createHash("sha256").update(requireEnv("TOKEN_ENCRYPTION_KEY")).digest(); }
function encrypt(data: Tokens): string {
  const iv=randomBytes(12);
  const cipher=createCipheriv("aes-256-gcm",key(),iv);
  const body=Buffer.concat([cipher.update(JSON.stringify(data)),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),body]).toString("base64");
}
function decrypt(value:string):Tokens {
  const bytes=Buffer.from(value,"base64");
  const decipher=createDecipheriv("aes-256-gcm",key(),bytes.subarray(0,12));
  decipher.setAuthTag(bytes.subarray(12,28));
  return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString()) as Tokens;
}

export function oauthUrl(state:string):string {
  if (!configuredGoogle()) throw new Error("Google OAuth is not configured");
  const url=new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id",requireEnv("GOOGLE_CLIENT_ID"));
  url.searchParams.set("redirect_uri",requireEnv("GOOGLE_REDIRECT_URI"));
  url.searchParams.set("response_type","code");
  url.searchParams.set("scope","https://www.googleapis.com/auth/calendar.events");
  url.searchParams.set("access_type","offline");
  url.searchParams.set("prompt","consent");
  url.searchParams.set("state",state);
  return url.toString();
}

export async function exchangeCode(code:string):Promise<void> {
  const response=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({code,client_id:requireEnv("GOOGLE_CLIENT_ID"),client_secret:requireEnv("GOOGLE_CLIENT_SECRET"),redirect_uri:requireEnv("GOOGLE_REDIRECT_URI"),grant_type:"authorization_code"}),signal:AbortSignal.timeout(10_000)});
  if (!response.ok) throw new Error(`Google OAuth exchange failed: ${response.status}`);
  const json=await response.json() as {access_token:string;refresh_token?:string;expires_in:number};
  if (!json.refresh_token) throw new Error("Google did not return an offline refresh token");
  await saveEncryptedTokens(encrypt({access_token:json.access_token,refresh_token:json.refresh_token,expires_at:Date.now()+json.expires_in*1000}));
  await syncCalendar(true);
}

export async function googleConnected():Promise<boolean> {return Boolean(configuredGoogle() && await getEncryptedTokens());}

async function accessToken():Promise<string> {
  const saved=await getEncryptedTokens();
  if (!saved) throw new Error("Google Calendar is not connected");
  const tokens=decrypt(saved);
  if (tokens.expires_at>Date.now()+60_000) return tokens.access_token;
  const response=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:requireEnv("GOOGLE_CLIENT_ID"),client_secret:requireEnv("GOOGLE_CLIENT_SECRET"),refresh_token:tokens.refresh_token,grant_type:"refresh_token"}),signal:AbortSignal.timeout(10_000)});
  if (!response.ok) throw new Error(`Google token refresh failed: ${response.status}; reconnect Calendar`);
  const json=await response.json() as {access_token:string;expires_in:number};
  await saveEncryptedTokens(encrypt({...tokens,access_token:json.access_token,expires_at:Date.now()+json.expires_in*1000}));
  return json.access_token;
}

async function googleRequest<T>(path:string, init:RequestInit={}):Promise<T> {
  const token=await accessToken();
  googleApiRequests++;
  const response=await fetch(`https://www.googleapis.com/calendar/v3${path}`,{...init,headers:{Authorization:`Bearer ${token}`,...(init.body?{"Content-Type":"application/json"}:{}),...init.headers},signal:init.signal||AbortSignal.timeout(10_000)});
  if (!response.ok) throw new Error(`Google Calendar ${response.status}: ${(await response.text()).slice(0,180)}`);
  if (response.status===204) return undefined as T;
  return response.json() as Promise<T>;
}

function normalize(event:GoogleEvent):CalendarEvent|null {
  if (!event.id || !event.start || !event.end || event.status==="cancelled") return null;
  const start=event.start.dateTime?new Date(event.start.dateTime):event.start.date?localToUtc(event.start.date,"00:00"):null;
  const end=event.end.dateTime?new Date(event.end.dateTime):event.end.date?localToUtc(event.end.date,"00:00"):null;
  if (!start || !end || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  return {id:randomUUID(),calendarId:config.calendarId,providerEventId:event.id,title:event.summary||"Busy",startTime:start.toISOString(),endTime:end.toISOString(),status:event.status||"confirmed",transparency:event.transparency||"opaque",allDay:Boolean(event.start.date)};
}

export async function fetchGoogleEvents(start:Date,end:Date):Promise<CalendarEvent[]> {
  const events:CalendarEvent[]=[];
  let pageToken="";
  do {
    const params=new URLSearchParams({timeMin:start.toISOString(),timeMax:end.toISOString(),singleEvents:"true",maxResults:"2500",fields:"items(id,summary,start,end,status,transparency),nextPageToken"});
    if(pageToken)params.set("pageToken",pageToken);
    const result=await googleRequest<{items?:GoogleEvent[];nextPageToken?:string}>(`/calendars/${encodeURIComponent(config.calendarId)}/events?${params}`);
    for(const item of result.items||[]){const event=normalize(item);if(event)events.push(event);}
    pageToken=result.nextPageToken||"";
  } while(pageToken);
  return events;
}

export async function syncCalendar(force=false):Promise<{fresh:boolean;reason?:string}> {
  if(config.demo){
    const now=new Date(); const day=localDate(now);
    await saveSyncState({successfulAt:now.toISOString(),rangeStart:localToUtc(addDays(day,-7),"00:00").toISOString(),rangeEnd:localToUtc(addDays(day,config.lookaheadDays+1),"00:00").toISOString(),leaseUntil:null,lastError:null});
    return {fresh:true};
  }
  if(!await googleConnected())return {fresh:false,reason:"Google Calendar is not connected"};
  const current=await getSyncState();
  if(!force && current.successfulAt && Date.now()-new Date(current.successfulAt).getTime()<config.maxAgeMinutes*60_000)return {fresh:true};
  if(!await claimSyncLease()){
    await new Promise((resolve)=>setTimeout(resolve,600));
    const latest=await getSyncState();
    return {fresh:Boolean(latest.successfulAt && Date.now()-new Date(latest.successfulAt).getTime()<config.maxAgeMinutes*60_000),reason:"Refresh already in progress"};
  }
  try {
    const beforeCount=googleApiRequests;
    const now=new Date(); const day=localDate(now);
    const start=localToUtc(addDays(day,-7),"00:00");
    const end=localToUtc(addDays(day,config.lookaheadDays+1),"00:00");
    const events=await fetchGoogleEvents(start,end);
    await replaceEventWindow(events,start.toISOString(),end.toISOString());
    await saveSyncState({successfulAt:new Date().toISOString(),rangeStart:start.toISOString(),rangeEnd:end.toISOString(),leaseUntil:null,lastError:null});
    console.info(`Calendar sync completed with ${googleApiRequests-beforeCount} Google API request(s)`);
    return {fresh:true};
  } catch(error) {
    const previous=await getSyncState();
    await saveSyncState({...previous,leaseUntil:null,lastError:error instanceof Error?error.message:"Calendar refresh failed"});
    return {fresh:false,reason:error instanceof Error?error.message:"Calendar refresh failed"};
  } finally {await releaseSyncLease();}
}

export async function recheckGoogle(start:string,end:string):Promise<CalendarEvent[]> {
  if(config.demo) return [];
  return fetchGoogleEvents(new Date(new Date(start).getTime()-60*60_000),new Date(new Date(end).getTime()+60*60_000));
}

export async function createGoogleEvent(event:CalendarEvent):Promise<CalendarEvent> {
  if(config.demo)return event;
  const body={id:event.providerEventId,summary:event.title,start:{dateTime:event.startTime},end:{dateTime:event.endTime}};
  try {
    const created=await googleRequest<GoogleEvent>(`/calendars/${encodeURIComponent(config.calendarId)}/events`,{method:"POST",body:JSON.stringify(body)});
    return normalize(created)||event;
  } catch(error) {
    // A timeout can happen after Google has accepted the event. Reconcile by stable ID.
    try {const found=await googleRequest<GoogleEvent>(`/calendars/${encodeURIComponent(config.calendarId)}/events/${event.providerEventId}`);return normalize(found)||event;}
    catch {throw error;}
  }
}
export async function updateGoogleEvent(event:CalendarEvent):Promise<CalendarEvent> {
  if(config.demo)return event;
  const updated=await googleRequest<GoogleEvent>(`/calendars/${encodeURIComponent(config.calendarId)}/events/${event.providerEventId}`,{method:"PATCH",body:JSON.stringify({summary:event.title,start:{dateTime:event.startTime},end:{dateTime:event.endTime}})});
  return normalize(updated)||event;
}
export async function deleteGoogleEvent(event:CalendarEvent):Promise<void> {
  if(config.demo)return;
  await googleRequest<void>(`/calendars/${encodeURIComponent(config.calendarId)}/events/${event.providerEventId}`,{method:"DELETE"});
}
