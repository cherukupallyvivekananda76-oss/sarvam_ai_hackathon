import { NextResponse } from "next/server";
import { z } from "zod";
import { ownerGuard } from "@/lib/auth";
import { config } from "@/lib/config";
import { busyIntervals } from "@/lib/availability";
import { deleteGoogleEvent, recheckGoogle, syncCalendar, updateGoogleEvent } from "@/lib/google";
import { apiError, bodyJson } from "@/lib/http";
import { deleteEvent, getEvent, listEvents, saveEvent } from "@/lib/store";
type Ctx={params:Promise<{id:string}>};
const schema=z.object({title:z.string().min(1).max(120),startTime:z.iso.datetime(),endTime:z.iso.datetime()});
export async function PATCH(request:Request,{params}:Ctx){const guard=ownerGuard(request);if(guard)return guard;
  try {const event=await getEvent((await params).id);if(!event)return apiError("Event not found",404);const input=schema.parse(await bodyJson(request));const start=new Date(input.startTime).getTime(),end=new Date(input.endTime).getTime();if(end<=start)return apiError("Invalid event duration");
    const existing=(config.demo?await listEvents(input.startTime,input.endTime):await recheckGoogle(input.startTime,input.endTime)).filter((item)=>item.providerEventId!==event.providerEventId);
    if(busyIntervals(existing).some((item)=>item.start<end&&item.end>start))return apiError("This time overlaps an existing event",409);
    const updated=await updateGoogleEvent({...event,...input});await saveEvent({...updated,id:event.id});await syncCalendar(true);return NextResponse.json({event:{...updated,id:event.id}});
  }catch(error){return apiError(error);}
}
export async function DELETE(request:Request,{params}:Ctx){const guard=ownerGuard(request);if(guard)return guard;
  try {const event=await getEvent((await params).id);if(!event)return apiError("Event not found",404);await deleteGoogleEvent(event);await deleteEvent(event.id);await syncCalendar(true);return NextResponse.json({ok:true});}
  catch(error){return apiError(error);}
}
