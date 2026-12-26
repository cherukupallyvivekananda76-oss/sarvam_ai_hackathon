import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { verifySarvamSignature, ingestSarvam } from "../lib/voice";
import { listCalls, listEvents, saveEvent, upsertCall } from "../lib/store";
import { approveProposal, proposeFromPrompt } from "../lib/scheduler";
import { addDays, localDate, localToUtc } from "../lib/time";
import { isLocalDemoRequest } from "../lib/auth";

test("local demo access rejects public proxy addresses",()=>{
  assert.equal(isLocalDemoRequest(new Request("http://127.0.0.1:3100",{headers:{host:"127.0.0.1:3100","x-forwarded-for":"127.0.0.1"}})),true);
  assert.equal(isLocalDemoRequest(new Request("http://127.0.0.1:3100",{headers:{host:"127.0.0.1:3100","x-forwarded-for":"203.0.113.9"}})),false);
});

test("signed webhook checks the original body and timestamp",()=>{
  const raw=Buffer.from('{"interaction_id":"abc"}');const timestamp=String(Math.floor(Date.now()/1000));const secret="whsec_test";
  const signature=`sha256=${createHmac("sha256",secret).update(`${timestamp}.`).update(raw).digest("hex")}`;
  assert.equal(verifySarvamSignature(raw,timestamp,signature,secret),true);
  assert.equal(verifySarvamSignature(Buffer.from("{}"),timestamp,signature,secret),false);
  assert.equal(verifySarvamSignature(raw,String(Number(timestamp)-3600),signature,secret),false);
});
test("duplicate completion stores one call",async()=>{
  const payload={interaction_id:"test-duplicate-1",user_phone_number:"+910000000000",output_agent_variables:{caller_name:"Raj",purpose:"Project",urgency:"normal"}};
  const first=await ingestSarvam(payload),second=await ingestSarvam(payload);
  assert.equal(first.id,second.id);assert.equal((await listCalls()).filter((call)=>call.interactionId===payload.interaction_id).length,1);
});
test("proposal creates no event before approval and duplicate approval writes once",async()=>{
  const tomorrow=addDays(localDate(new Date()),1);
  const before=await listEvents(localToUtc(tomorrow,"00:00").toISOString(),localToUtc(addDays(tomorrow,1),"00:00").toISOString());
  const result=await proposeFromPrompt("Schedule 30 minutes for callback tomorrow after 3 PM");
  assert.equal(result.proposals.length,1);
  const proposal=result.proposals[0];
  assert.equal((await listEvents(proposal.startTime,proposal.endTime)).length,0);
  await approveProposal(proposal.id);await approveProposal(proposal.id);
  const after=await listEvents(proposal.startTime,proposal.endTime);
  assert.equal(after.filter((event)=>event.providerEventId===proposal.id.replace(/-/g,"")).length,1);
  assert.equal(after.length,before.filter((event)=>event.startTime<proposal.endTime&&event.endTime>proposal.startTime).length+1);
});
test("approval rechecks a newly occupied slot",async()=>{
  const result=await proposeFromPrompt("Schedule 30 minutes for conflict test tomorrow after 3 PM");
  const proposal=result.proposals[0];
  assert.ok(proposal);
  await saveEvent({id:randomUUID(),calendarId:"demo",providerEventId:randomUUID(),title:"New private event",startTime:proposal.startTime,endTime:proposal.endTime,status:"confirmed",transparency:"opaque",allDay:false});
  await assert.rejects(approveProposal(proposal.id),/Calendar changed/);
  assert.equal((await listEvents(proposal.startTime,proposal.endTime)).filter((event)=>event.providerEventId===proposal.id.replace(/-/g,"")).length,0);
});
test("arranging pending calls links drafts to their call records",async()=>{
  const interactionId=randomUUID();
  const call=await upsertCall({id:randomUUID(),provider:"demo",interactionId,channel:"simulation",callerName:"Caller",phoneNumber:null,purpose:"Discuss project",summary:null,urgency:"urgent",language:"en-IN",ownerStatus:"unknown",suggestedCallbackTime:null,receivedAt:new Date().toISOString(),durationSeconds:null,outcome:null,status:"pending"});
  const result=await proposeFromPrompt("Arrange my pending calls");
  assert.ok(result.proposals.some((proposal)=>proposal.sourceCallId===call.id));
});
