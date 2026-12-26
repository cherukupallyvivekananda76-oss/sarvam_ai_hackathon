import { NextResponse } from "next/server";
import { ownerGuard } from "@/lib/auth";
import { config } from "@/lib/config";
import { freeWindows } from "@/lib/availability";
import { googleConnected, googleRequestCount } from "@/lib/google";
import { addDays, localDate, localToUtc } from "@/lib/time";
import { getPreferences, getSyncState, listEvents, listProposals } from "@/lib/store";
import { cachedAvailability } from "@/lib/voice";
import { apiError } from "@/lib/http";
export async function GET(request:Request){const guard=ownerGuard(request);if(guard)return guard;
  try {const url=new URL(request.url);const day=url.searchParams.get("day")||localDate(new Date());if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return apiError("Invalid day");const days=url.searchParams.get("view")==="week"?7:1;
    const start=localToUtc(day,"00:00").toISOString(),end=localToUtc(addDays(day,days),"00:00").toISOString();const [events,prefs,sync,proposals,availability,connected]=await Promise.all([listEvents(start,end),getPreferences(),getSyncState(),listProposals(),cachedAvailability(),googleConnected()]);
    const windows=Array.from({length:days},(_,index)=>{const date=addDays(day,index);return {day:date,windows:freeWindows(date,events,prefs).map((item)=>({start:new Date(item.start).toISOString(),end:new Date(item.end).toISOString()}))};});
    return NextResponse.json({events,proposals:proposals.filter((proposal)=>proposal.status==="pending"&&proposal.startTime>=start&&proposal.startTime<end),windows,sync,availability,connected,demo:config.demo,googleApiRequests:googleRequestCount()});
  }catch(error){return apiError(error,500);}
}
