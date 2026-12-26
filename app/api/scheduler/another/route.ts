import { NextResponse } from "next/server";
import { z } from "zod";
import { ownerGuard } from "@/lib/auth";
import { apiError, bodyJson } from "@/lib/http";
import { alternativeProposal } from "@/lib/scheduler";
export async function POST(request:Request){const guard=ownerGuard(request);if(guard)return guard;try{const {id}=z.object({id:z.string().uuid()}).parse(await bodyJson(request));return NextResponse.json({proposal:await alternativeProposal(id)});}catch(error){return apiError(error,409);}}
