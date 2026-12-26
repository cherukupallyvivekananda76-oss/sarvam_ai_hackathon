import { config } from "./config";
import { addDays, localDate, localTime, localToUtc, weekday } from "./time";
import type { CalendarEvent, Preferences, SyncState } from "./types";

export type Interval = { start: number; end: number };
export type Availability = { status: "busy" | "free" | "unknown"; activity: "occupied" | null; availableAfter: string | null; timezone: string; fresh: boolean; checkedAt: string | null };

export function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = intervals.filter((item)=>item.end>item.start).sort((a,b)=>a.start-b.start);
  const merged: Interval[] = [];
  for (const item of sorted) {
    const last=merged[merged.length-1];
    if (last && item.start<=last.end) last.end=Math.max(last.end,item.end);
    else merged.push({...item});
  }
  return merged;
}

export function busyIntervals(events: CalendarEvent[], bufferMinutes=0): Interval[] {
  return mergeIntervals(events.filter((event)=>event.status!=="cancelled" && event.transparency!=="transparent")
    .map((event)=>({start:new Date(event.startTime).getTime()-bufferMinutes*60_000,end:new Date(event.endTime).getTime()+bufferMinutes*60_000})));
}

function subtract(base: Interval[], obstacles: Interval[]): Interval[] {
  let result=base;
  for (const block of obstacles) {
    result=result.flatMap((item)=>{
      if (block.end<=item.start || block.start>=item.end) return [item];
      const pieces:Interval[]=[];
      if (block.start>item.start) pieces.push({start:item.start,end:block.start});
      if (block.end<item.end) pieces.push({start:block.end,end:item.end});
      return pieces;
    });
  }
  return result;
}

export function freeWindows(day: string, events: CalendarEvent[], prefs: Preferences, callbackOnly=false): Interval[] {
  if (!prefs.workingDays.includes(weekday(day))) return [];
  const working:Interval={start:localToUtc(day,prefs.workingStart).getTime(),end:localToUtc(day,prefs.workingEnd).getTime()};
  if (working.end<=working.start) return [];
  const blocked=prefs.blockedPeriods.map((item)=>({start:localToUtc(day,item.start).getTime(),end:localToUtc(day,item.end).getTime()}));
  let result=subtract([working],mergeIntervals([...blocked,...busyIntervals(events,prefs.bufferMinutes)]));
  if (callbackOnly && prefs.callbackWindows.length) {
    const preferred=prefs.callbackWindows.map((item)=>({start:localToUtc(day,item.start).getTime(),end:localToUtc(day,item.end).getTime()}));
    result=result.flatMap((item)=>preferred.map((window)=>({start:Math.max(item.start,window.start),end:Math.min(item.end,window.end)})).filter((piece)=>piece.end>piece.start));
  }
  return result;
}

export function isFresh(sync: SyncState, now: Date, requiredEnd?: Date): boolean {
  if (!sync.successfulAt || !sync.rangeStart || !sync.rangeEnd) return false;
  const age=now.getTime()-new Date(sync.successfulAt).getTime();
  return age>=0 && age<=config.maxAgeMinutes*60_000 && new Date(sync.rangeStart)<=now && new Date(sync.rangeEnd)>=(requiredEnd||now);
}

export function calculateAvailability(now:Date, events:CalendarEvent[], prefs:Preferences, sync:SyncState):Availability {
  const fresh=isFresh(sync,now);
  if (!fresh) return {status:"unknown",activity:null,availableAfter:null,timezone:config.timezone,fresh:false,checkedAt:sync.successfulAt};
  const currentBusy=busyIntervals(events).some((item)=>item.start<=now.getTime() && item.end>now.getTime());
  const day=localDate(now);
  const insideHours=prefs.workingDays.includes(weekday(day)) && localTime(now)>=prefs.workingStart && localTime(now)<prefs.workingEnd;
  const blocked=prefs.blockedPeriods.some((item)=>localTime(now)>=item.start && localTime(now)<item.end);
  const status=currentBusy||!insideHours||blocked?"busy":"free";
  let availableAfter:string|null=null;
  if (status==="busy") {
    for (let offset=0;offset<=config.lookaheadDays;offset++) {
      const candidateDay=addDays(day,offset);
      const window=freeWindows(candidateDay,events,prefs,true).find((item)=>item.end>Math.max(item.start,now.getTime())+30*60_000);
      if (window) {availableAfter=new Date(Math.max(window.start,now.getTime())).toISOString();break;}
    }
  }
  return {status,activity:status==="busy"?"occupied":null,availableAfter,timezone:config.timezone,fresh:true,checkedAt:sync.successfulAt};
}

export function findSlot(args:{now:Date;day:string;durationMinutes:number;after?:string;before?:string;callback?:boolean;events:CalendarEvent[];prefs:Preferences;excludeEventId?:string}):Interval|null {
  const {now,day,durationMinutes,prefs}=args;
  const events=args.excludeEventId?args.events.filter((event)=>event.id!==args.excludeEventId):args.events;
  const windows=freeWindows(day,events,prefs,args.callback);
  const after=args.after?localToUtc(day,args.after).getTime():-Infinity;
  const before=args.before?localToUtc(day,args.before).getTime():Infinity;
  for (const window of windows) {
    const start=Math.max(window.start,after,now.getTime());
    const rounded=Math.ceil(start/(5*60_000))*(5*60_000);
    const end=rounded+durationMinutes*60_000;
    if (end<=Math.min(window.end,before)) return {start:rounded,end};
  }
  return null;
}
