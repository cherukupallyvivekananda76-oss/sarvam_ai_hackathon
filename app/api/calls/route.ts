import { NextResponse } from "next/server";
import { ownerGuard } from "@/lib/auth";
import { listCalls } from "@/lib/store";
import { apiError } from "@/lib/http";
export async function GET(request:Request){const guard=ownerGuard(request);if(guard)return guard;try{return NextResponse.json({calls:await listCalls()});}catch(error){return apiError(error,500);}}
