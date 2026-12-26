import { NextResponse } from "next/server";
import { ownerGuard } from "@/lib/auth";
import { apiError } from "@/lib/http";
import { syncCalendar } from "@/lib/google";
export async function POST(request:Request){const guard=ownerGuard(request);if(guard)return guard;try{const result=await syncCalendar(true);return NextResponse.json(result,{status:result.fresh?200:503});}catch(error){return apiError(error,500);}}
