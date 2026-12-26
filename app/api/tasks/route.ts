import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ownerGuard } from "@/lib/auth";
import { apiError, bodyJson } from "@/lib/http";
import { createTask, listTasks } from "@/lib/store";
const schema=z.object({title:z.string().min(1).max(120),durationMinutes:z.number().int().min(15).max(480),deadline:z.iso.datetime().optional(),priority:z.enum(["urgent","normal","low"]).default("normal")});
export async function GET(request:Request){const guard=ownerGuard(request);if(guard)return guard;try{return NextResponse.json({tasks:await listTasks()});}catch(error){return apiError(error,500);}}
export async function POST(request:Request){const guard=ownerGuard(request);if(guard)return guard;try{const input=schema.parse(await bodyJson(request));const task={id:randomUUID(),title:input.title,durationMinutes:input.durationMinutes,deadline:input.deadline||null,priority:input.priority,status:"open",createdAt:new Date().toISOString()};await createTask(task);return NextResponse.json({task});}catch(error){return apiError(error);}}
