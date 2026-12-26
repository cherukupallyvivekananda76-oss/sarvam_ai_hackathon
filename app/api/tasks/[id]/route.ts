import { NextResponse } from "next/server";
import { z } from "zod";
import { ownerGuard } from "@/lib/auth";
import { apiError, bodyJson } from "@/lib/http";
import { updateTask } from "@/lib/store";
type Ctx={params:Promise<{id:string}>};
export async function PATCH(request:Request,{params}:Ctx){const guard=ownerGuard(request);if(guard)return guard;try{const {status}=z.object({status:z.enum(["open","completed","dismissed"])}).parse(await bodyJson(request));await updateTask((await params).id,status);return NextResponse.json({ok:true});}catch(error){return apiError(error);}}
