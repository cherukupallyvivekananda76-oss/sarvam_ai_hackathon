import { NextResponse } from "next/server";
import { z } from "zod";
import { ownerGuard } from "@/lib/auth";
import { apiError, bodyJson } from "@/lib/http";
import { getPreferences, savePreferences } from "@/lib/store";
const time=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const period=z.object({start:time,end:time}).refine((value)=>value.end>value.start);
const schema=z.object({workingStart:time,workingEnd:time,workingDays:z.array(z.number().int().min(0).max(6)).min(1),bufferMinutes:z.number().int().min(0).max(120),focusMinutes:z.number().int().min(0).max(480),blockedPeriods:z.array(period).max(10),callbackWindows:z.array(period).max(10),urgentRule:z.enum(["prioritize","normal"]),discloseActivity:z.boolean()}).refine((value)=>value.workingEnd>value.workingStart);
export async function GET(request:Request){const guard=ownerGuard(request);if(guard)return guard;try{return NextResponse.json({preferences:await getPreferences()});}catch(error){return apiError(error,500);}}
export async function PUT(request:Request){const guard=ownerGuard(request);if(guard)return guard;try{const preferences=schema.parse(await bodyJson(request));await savePreferences(preferences);return NextResponse.json({preferences});}catch(error){return apiError(error);}}
