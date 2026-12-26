import { createHmac, createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { config } from "./config";

const cookieName="chief_session";
function digest(value:string):Buffer{return createHash("sha256").update(value).digest();}
function equal(a:string,b:string):boolean{return timingSafeEqual(digest(a),digest(b));}
function sign(value:string):string{return createHmac("sha256",process.env.AUTH_SECRET||"").update(value).digest("hex");}

export function verifyPassword(password:string):boolean {
  return Boolean(process.env.OWNER_PASSWORD && equal(password,process.env.OWNER_PASSWORD));
}
export function setSession(response:NextResponse):void {
  const expiry=Date.now()+12*60*60_000;
  const value=String(expiry);
  response.cookies.set(cookieName,`${value}.${sign(value)}`,{httpOnly:true,sameSite:"lax",secure:process.env.APP_URL?.startsWith("https://")||false,path:"/",expires:new Date(expiry)});
}
export function clearSession(response:NextResponse):void {response.cookies.delete(cookieName);}
export function isLocalDemoRequest(request:Request):boolean {
  const hostname=(request.headers.get("host")||new URL(request.url).host).split(":")[0].toLowerCase();
  const local=["localhost","127.0.0.1","[::1]","::1"];
  const forwardedHost=request.headers.get("x-forwarded-host")?.split(":")[0].toLowerCase();
  const forwardedFor=request.headers.get("x-forwarded-for")?.split(",")[0].trim();
  return config.demo && local.includes(hostname) && !request.headers.get("cf-connecting-ip")
    && (!forwardedHost||local.includes(forwardedHost)) && (!forwardedFor||local.includes(forwardedFor));
}
export function isOwner(request:Request):boolean {
  if(isLocalDemoRequest(request))return true;
  if(!process.env.AUTH_SECRET || !process.env.OWNER_PASSWORD)return false;
  const cookie=request.headers.get("cookie")?.split(";").map((part)=>part.trim()).find((part)=>part.startsWith(`${cookieName}=`))?.split("=")[1];
  if(!cookie)return false;
  const [expiry,signature]=cookie.split(".");
  if(!expiry||!signature||Number(expiry)<Date.now())return false;
  return equal(signature,sign(expiry));
}
export function ownerGuard(request:Request):NextResponse|null {
  if(!isOwner(request))return NextResponse.json({error:"Owner sign-in required"},{status:401});
  if(["POST","PUT","PATCH","DELETE"].includes(request.method)){
    const origin=request.headers.get("origin");
    if(origin && new URL(origin).host !== (request.headers.get("host")||new URL(request.url).host))return NextResponse.json({error:"Invalid origin"},{status:403});
  }
  return null;
}
