import { NextResponse } from "next/server";
import { z } from "zod";
import { ownerGuard } from "@/lib/auth";
import { apiError, bodyJson } from "@/lib/http";
import { getProposal, updateProposal } from "@/lib/store";
type Ctx={params:Promise<{id:string}>};
export async function PATCH(request:Request,{params}:Ctx){const guard=ownerGuard(request);if(guard)return guard;try{const {action}=z.object({action:z.literal("reject")}).parse(await bodyJson(request));const proposal=await getProposal((await params).id);if(!proposal)return apiError("Proposal not found",404);if(proposal.status!=="pending")return apiError("Proposal is not pending",409);if(action==="reject")await updateProposal(proposal.id,{status:"rejected",lastError:null});return NextResponse.json({ok:true});}catch(error){return apiError(error);}}
