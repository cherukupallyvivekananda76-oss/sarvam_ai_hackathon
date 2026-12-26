import { NextResponse } from "next/server";
import { z } from "zod";
import { ownerGuard } from "@/lib/auth";
import { apiError, bodyJson } from "@/lib/http";
import { deleteCall, getCall, updateCall } from "@/lib/store";
type Ctx={params:Promise<{id:string}>};
const schema=z.object({status:z.enum(["pending","scheduled","completed","dismissed"]).optional(),urgency:z.enum(["urgent","normal","low","unknown"]).optional(),callerName:z.string().max(100).optional(),purpose:z.string().max(500).optional(),summary:z.string().max(500).optional()});
export async function GET(request:Request,{params}:Ctx){const guard=ownerGuard(request);if(guard)return guard;const call=await getCall((await params).id);return call?NextResponse.json({call}):apiError("Call not found",404);}
export async function PATCH(request:Request,{params}:Ctx){const guard=ownerGuard(request);if(guard)return guard;try{const call=await updateCall((await params).id,schema.parse(await bodyJson(request)));return call?NextResponse.json({call}):apiError("Call not found",404);}catch(error){return apiError(error);}}
export async function DELETE(request:Request,{params}:Ctx){const guard=ownerGuard(request);if(guard)return guard;await deleteCall((await params).id);return NextResponse.json({ok:true});}
