import { NextRequest, NextResponse } from "next/server";
import { isOwner } from "@/lib/auth";
import { exchangeCode } from "@/lib/google";
export async function GET(request:NextRequest){
  if(!isOwner(request))return NextResponse.json({error:"Owner sign-in required"},{status:401});
  const {searchParams}=new URL(request.url);
  const code=searchParams.get("code"),state=searchParams.get("state");
  if(!code||!state||state!==request.cookies.get("google_oauth_state")?.value)return NextResponse.json({error:"Invalid OAuth state"},{status:400});
  try {await exchangeCode(code);const response=NextResponse.redirect(new URL("/?connected=1",request.url));response.cookies.delete("google_oauth_state");return response;}
  catch(error){return NextResponse.json({error:error instanceof Error?error.message:"OAuth failed"},{status:400});}
}
