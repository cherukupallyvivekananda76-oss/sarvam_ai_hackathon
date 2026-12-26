import { NextResponse } from "next/server";
import { isOwner } from "@/lib/auth";
import { config } from "@/lib/config";
export async function GET(request:Request){return NextResponse.json({authenticated:isOwner(request),demo:config.demo,ownerName:config.ownerName});}
