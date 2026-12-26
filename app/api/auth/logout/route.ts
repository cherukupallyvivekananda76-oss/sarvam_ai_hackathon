import { NextResponse } from "next/server";
import { clearSession, ownerGuard } from "@/lib/auth";
export async function POST(request:Request){const guard=ownerGuard(request);if(guard)return guard;const response=NextResponse.json({ok:true});clearSession(response);return response;}
