import test from "node:test";
import assert from "node:assert/strict";
import { busyIntervals, calculateAvailability, findSlot, freeWindows, mergeIntervals } from "../lib/availability";
import { localToUtc } from "../lib/time";
import { defaultPreferences, type CalendarEvent, type SyncState } from "../lib/types";

const day="2026-12-28";
const event=(start:string,end:string,extra:Partial<CalendarEvent>={}):CalendarEvent=>({id:start,calendarId:"demo",providerEventId:start,title:"Private event",startTime:localToUtc(day,start).toISOString(),endTime:localToUtc(day,end).toISOString(),status:"confirmed",transparency:"opaque",allDay:false,...extra});
const sync:SyncState={successfulAt:new Date().toISOString(),rangeStart:"2020-01-01T00:00:00Z",rangeEnd:"2030-01-01T00:00:00Z",leaseUntil:null,lastError:null};

test("merges overlapping intervals and ignores transparent/cancelled events",()=>{
  const intervals=busyIntervals([event("10:00","11:00"),event("10:30","12:00"),event("12:00","13:00",{transparency:"transparent"}),event("14:00","15:00",{status:"cancelled"})]);
  assert.equal(intervals.length,1);assert.equal(intervals[0].start,localToUtc(day,"10:00").getTime());assert.equal(intervals[0].end,localToUtc(day,"12:00").getTime());
  assert.deepEqual(mergeIntervals([{start:1,end:3},{start:3,end:5}]),[{start:1,end:5}]);
});
test("ongoing event is busy and gives a safe later window",()=>{
  const now=localToUtc(day,"10:30");
  const result=calculateAvailability(now,[event("10:00","11:00")],defaultPreferences,{...sync,successfulAt:new Date(now.getTime()-60_000).toISOString()});
  assert.equal(result.status,"busy");assert.ok(result.availableAfter);assert.ok(new Date(result.availableAfter!)>=localToUtc(day,"11:00"));
});
test("stale calendar returns unknown without a made-up callback",()=>{
  const result=calculateAvailability(localToUtc(day,"10:30"),[event("10:00","11:00")],defaultPreferences,{...sync,successfulAt:"2020-01-01T00:00:00Z"});
  assert.equal(result.status,"unknown");assert.equal(result.availableAfter,null);
});
test("all-day busy and lunch blocks remove free windows",()=>{
  assert.equal(freeWindows(day,[event("00:00","23:00",{allDay:true})],defaultPreferences).length,0);
  const windows=freeWindows(day,[],defaultPreferences);
  assert.ok(windows.every((window)=>window.end<=localToUtc(day,"13:00").getTime()||window.start>=localToUtc(day,"14:00").getTime()));
});
test("slot finder applies buffer and respects local day",()=>{
  const slot=findSlot({now:localToUtc(day,"09:00"),day,durationMinutes:30,after:"10:00",events:[event("10:00","11:00")],prefs:defaultPreferences});
  assert.equal(slot?.start,localToUtc(day,"11:15").getTime());
});
