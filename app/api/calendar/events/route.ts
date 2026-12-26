import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ownerGuard } from "@/lib/auth";
import { config } from "@/lib/config";
import { busyIntervals } from "@/lib/availability";
import { createGoogleEvent, recheckGoogle, syncCalendar } from "@/lib/google";
import { apiError, bodyJson } from "@/lib/http";
import { listEvents, saveEvent } from "@/lib/store";
import type { CalendarEvent } from "@/lib/types";
const schema=z.object({title:z.string().min(1).max(120),startTime:z.iso.datetime(),endTime:z.iso.datetime()});
export async function POST(request:Request){const guard=ownerGuard(request);if(guard)return guard;
  try {const input=schema.parse(await bodyJson(request));const start=new Date(input.startTime).getTime(),end=new Date(input.endTime).getTime();if(end<=start||end-start>12*60*60_000)return apiError("Invalid event duration");
    const existing=config.demo?await listEvents(input.startTime,input.endTime):await recheckGoogle(input.startTime,input.endTime);
    if(busyIntervals(existing).some((item)=>item.start<end&&item.end>start))return apiError("This time overlaps an existing event",409);
    const id=randomUUID();const event:CalendarEvent={id,calendarId:config.demo?"demo":config.calendarId,providerEventId:id.replace(/-/g,""),title:input.title,startTime:input.startTime,endTime:input.endTime,status:"confirmed",transparency:"opaque",allDay:false};
    const created=await createGoogleEvent(event);await saveEvent({...created,id});await syncCalendar(true);return NextResponse.json({event:{...created,id}});
  }catch(error){return apiError(error);}
}
