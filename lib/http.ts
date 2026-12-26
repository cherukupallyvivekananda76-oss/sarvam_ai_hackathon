import { NextResponse } from "next/server";

export async function bodyJson(request:Request,maxBytes=32_000):Promise<unknown> {
  const length=Number(request.headers.get("content-length")||0);
  if(length>maxBytes)throw new Error("Request too large");
  const raw=await request.text();
  if(Buffer.byteLength(raw)>maxBytes)throw new Error("Request too large");
  return JSON.parse(raw);
}
export function apiError(error:unknown,status=400):NextResponse {
  return NextResponse.json({error:error instanceof Error?error.message:typeof error==="string"?error:"Request failed"},{status});
}
