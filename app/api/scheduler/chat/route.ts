import { NextResponse } from "next/server";
import { z } from "zod";
import { ownerGuard } from "@/lib/auth";
import { apiError, bodyJson } from "@/lib/http";
import { getCall, listProposals } from "@/lib/store";
import { proposeFromPrompt } from "@/lib/scheduler";
const schema=z.object({prompt:z.string().min(3).max(500),sourceCallId:z.string().uuid().optional()});
export async function GET(request:Request){const guard=ownerGuard(request);if(guard)return guard;try{return NextResponse.json({proposals:await listProposals()});}catch(error){return apiError(error,500);}}
export async function POST(request:Request){const guard=ownerGuard(request);if(guard)return guard;try{const input=schema.parse(await bodyJson(request));if(input.sourceCallId&&!await getCall(input.sourceCallId))return apiError("Call not found",404);return NextResponse.json(await proposeFromPrompt(input.prompt,input.sourceCallId));}catch(error){return apiError(error);}}
