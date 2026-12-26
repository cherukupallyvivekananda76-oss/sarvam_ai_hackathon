"use client";
import { useEffect, useRef, useState } from "react";
import type { ConversationAgent } from "@sarvam/voice-agents-sdk/browser";

type Settings={configured:boolean;orgId:string|null;workspaceId:string|null;appId:string|null};
export default function LiveVoice({onSaved}:{onSaved:()=>void}){
  const [settings,setSettings]=useState<Settings|null>(null),[status,setStatus]=useState("idle"),[error,setError]=useState("");
  const agent=useRef<ConversationAgent|null>(null),userTurns=useRef<string[]>([]),saved=useRef(false),interactionId=useRef<string|null>(null);
  useEffect(()=>{fetch("/api/sarvam/config").then((r)=>r.json()).then(setSettings).catch(()=>setSettings({configured:false,orgId:null,workspaceId:null,appId:null}));return()=>{void agent.current?.stop();};},[]);
  async function saveResult(){
    if(saved.current)return;
    const id=interactionId.current||agent.current?.getInteractionId();
    if(!id)throw new Error("Sarvam did not return an interaction ID; no call record was saved");
    // Store a short purpose only. The full live transcript stays in memory in this component.
    const purpose=userTurns.current.find((value)=>value.length>8)?.slice(0,300)||null;
    const response=await fetch("/api/calls/browser",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({interactionId:id,purpose})});
    if(!response.ok)throw new Error("Browser voice result could not be saved");
    saved.current=true;
    onSaved();
  }
  async function start(){
    if(!settings?.configured||!settings.orgId||!settings.workspaceId||!settings.appId)return;
    setError("");setStatus("connecting");saved.current=false;userTurns.current=[];interactionId.current=null;
    try {const {ConversationAgent,BrowserAudioInterface,InteractionType,Role}=await import("@sarvam/voice-agents-sdk/browser");
      const current=new ConversationAgent({apiKey:"",baseUrl:"/api/sarvam/",config:{org_id:settings.orgId,workspace_id:settings.workspaceId,app_id:settings.appId,user_identifier:"owner-browser-demo",user_identifier_type:"custom",interaction_type:InteractionType.CALL,input_sample_rate:16000,output_sample_rate:16000},audioInterface:new BrowserAudioInterface(),transcriptCallback:async(msg)=>{if(msg.role===Role.USER)userTurns.current.push(msg.content.slice(0,300));},endCallback:async()=>{setStatus("ended");try{await saveResult();}catch(e){setError((e as Error).message);}}});
      agent.current=current;await current.start();const connected=await current.waitForConnect(10);if(!connected)throw new Error("Sarvam did not connect");interactionId.current=current.getInteractionId()||null;setStatus("connected");
    }catch(e){setStatus("error");setError((e as Error).message);await agent.current?.stop();agent.current=null;}
  }
  async function stop(){try{await agent.current?.stop();await saveResult();setStatus("ended");}catch(e){setError((e as Error).message);}finally{agent.current=null;}}
  return <div className="card section"><h2>Live Sarvam browser voice</h2><p className="muted small">A real Sarvam microphone conversation. This is separate from Exotel telephony and from the simulation below.</p><div className="row"><span className="pill">{status}</span><button className="btn primary" disabled={!settings?.configured||status==="connected"||status==="connecting"} onClick={()=>void start()}>Start voice</button><button className="btn" disabled={status!=="connected"} onClick={()=>void stop()}>End voice</button></div>{!settings?.configured&&<p className="muted small">Set Sarvam API key, organization ID, workspace ID and agent ID to enable.</p>}{error&&<p className="notice error">{error}</p>}</div>;
}
