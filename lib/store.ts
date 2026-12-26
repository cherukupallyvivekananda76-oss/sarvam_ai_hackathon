import { randomUUID } from "node:crypto";
import { pool, query } from "./db";
import { addDays, localDate, localToUtc } from "./time";
import { config } from "./config";
import { defaultPreferences, type CallLog, type CalendarEvent, type Preferences, type Proposal, type SyncState, type Task } from "./types";

type DemoState = {
  calls: CallLog[];
  events: CalendarEvent[];
  proposals: Proposal[];
  tasks: Task[];
  preferences: Preferences;
  sync: SyncState;
  tokens: string | null;
  leaseUntil: number;
};
const globalStore = globalThis as typeof globalThis & { __chiefDemo?: DemoState };

function demo(): DemoState {
  if (!globalStore.__chiefDemo) {
    const now = new Date();
    const day = localDate(now);
    const tomorrow = addDays(day, 1);
    const event = (title: string, start: Date, end: Date): CalendarEvent => ({
      id: randomUUID(), calendarId: "demo", providerEventId: randomUUID(), title,
      startTime: start.toISOString(), endTime: end.toISOString(), status: "confirmed", transparency: "opaque", allDay: false,
    });
    globalStore.__chiefDemo = {
      calls: [],
      events: [event("Project work", new Date(now.getTime() - 15 * 60_000), new Date(now.getTime() + 45 * 60_000)), event("Team meeting", localToUtc(tomorrow, "10:00"), localToUtc(tomorrow, "11:00"))],
      proposals: [], tasks: [], preferences: structuredClone(defaultPreferences), tokens: null, leaseUntil: 0,
      sync: { successfulAt: now.toISOString(), rangeStart: localToUtc(day, "00:00").toISOString(), rangeEnd: localToUtc(addDays(day, config.lookaheadDays), "00:00").toISOString(), leaseUntil: null, lastError: null },
    };
  }
  return globalStore.__chiefDemo;
}

const iso = (value: unknown): string | null => value ? new Date(value as string).toISOString() : null;
function mapCall(row: Record<string, unknown>): CallLog {
  return { id: String(row.id), provider: String(row.provider), interactionId: String(row.interaction_id), channel: String(row.channel), callerName: String(row.caller_name), phoneNumber: row.phone_number as string | null, purpose: row.purpose as string | null, summary: row.summary as string | null, urgency: row.urgency as CallLog["urgency"], language: row.language as string | null, ownerStatus: row.owner_status as CallLog["ownerStatus"], suggestedCallbackTime: iso(row.suggested_callback_time), receivedAt: iso(row.received_at)!, durationSeconds: row.duration_seconds as number | null, outcome: row.outcome as string | null, status: row.status as CallLog["status"] };
}
function mapEvent(row: Record<string, unknown>): CalendarEvent {
  return { id: String(row.id), calendarId: String(row.calendar_id), providerEventId: String(row.provider_event_id), title: String(row.title), startTime: iso(row.start_time)!, endTime: iso(row.end_time)!, status: String(row.status), transparency: String(row.transparency), allDay: Boolean(row.all_day) };
}
function mapProposal(row: Record<string, unknown>): Proposal {
  return { id: String(row.id), sourceCallId: row.source_call_id as string | null, title: String(row.title), startTime: iso(row.start_time)!, endTime: iso(row.end_time)!, reason: String(row.reason), status: row.status as Proposal["status"], version: Number(row.version), approvalId: row.approval_id as string | null, providerEventId: row.provider_event_id as string | null, lastError: row.last_error as string | null, createdAt: iso(row.created_at)!, expiresAt: iso(row.expires_at)! };
}

export async function getPreferences(): Promise<Preferences> {
  if (config.demo) return structuredClone(demo().preferences);
  const rows = await query<{ preferences: Preferences }>("SELECT preferences FROM users WHERE id='owner'");
  return { ...defaultPreferences, ...rows[0]?.preferences };
}
export async function savePreferences(preferences: Preferences): Promise<void> {
  if (config.demo) { demo().preferences = preferences; return; }
  await query("UPDATE users SET preferences=$1 WHERE id='owner'", [JSON.stringify(preferences)]);
}

export async function listCalls(): Promise<CallLog[]> {
  if (config.demo) return [...demo().calls].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  return (await query("SELECT * FROM call_logs WHERE user_id='owner' ORDER BY received_at DESC LIMIT 200")).map(mapCall);
}
export async function getCall(id: string): Promise<CallLog | null> {
  if (config.demo) return demo().calls.find((item) => item.id === id) || null;
  const rows = await query("SELECT * FROM call_logs WHERE user_id='owner' AND id=$1", [id]);
  return rows[0] ? mapCall(rows[0]) : null;
}
export async function upsertCall(call: CallLog): Promise<CallLog> {
  if (config.demo) {
    const found = demo().calls.find((item) => item.provider === call.provider && item.interactionId === call.interactionId);
    if (found) return found;
    demo().calls.push(call);
    return call;
  }
  await query(`INSERT INTO call_logs (id,user_id,provider,interaction_id,channel,caller_name,phone_number,purpose,summary,urgency,language,owner_status,suggested_callback_time,received_at,duration_seconds,outcome,status)
    VALUES ($1,'owner',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
    ON CONFLICT (provider,interaction_id) DO NOTHING`, [call.id,call.provider,call.interactionId,call.channel,call.callerName,call.phoneNumber,call.purpose,call.summary,call.urgency,call.language,call.ownerStatus,call.suggestedCallbackTime,call.receivedAt,call.durationSeconds,call.outcome,call.status]);
  const rows = await query("SELECT * FROM call_logs WHERE provider=$1 AND interaction_id=$2", [call.provider, call.interactionId]);
  return mapCall(rows[0]);
}
export async function updateCall(id: string, patch: Partial<Pick<CallLog,"status"|"urgency"|"callerName"|"purpose"|"summary">>): Promise<CallLog | null> {
  if (config.demo) {
    const call = demo().calls.find((item) => item.id === id);
    if (!call) return null;
    Object.assign(call, patch);
    return call;
  }
  const fields = Object.entries({ status: patch.status, urgency: patch.urgency, caller_name: patch.callerName, purpose: patch.purpose, summary: patch.summary }).filter(([, value]) => value !== undefined);
  if (!fields.length) return getCall(id);
  const values = fields.map(([, value]) => value);
  const sets = fields.map(([name], index) => `${name}=$${index+1}`).join(",");
  const rows = await query(`UPDATE call_logs SET ${sets} WHERE user_id='owner' AND id=$${values.length+1} RETURNING *`, [...values, id]);
  return rows[0] ? mapCall(rows[0]) : null;
}
export async function deleteCall(id: string): Promise<void> {
  if (config.demo) { demo().calls = demo().calls.filter((item) => item.id !== id); return; }
  await query("UPDATE schedule_proposals SET source_call_id=NULL WHERE source_call_id=$1", [id]);
  await query("DELETE FROM call_logs WHERE user_id='owner' AND id=$1", [id]);
}

export async function listEvents(start: string, end: string): Promise<CalendarEvent[]> {
  if (config.demo) return demo().events.filter((event) => event.startTime < end && event.endTime > start);
  return (await query("SELECT * FROM calendar_events WHERE user_id='owner' AND start_time<$2 AND end_time>$1 ORDER BY start_time", [start,end])).map(mapEvent);
}
export async function getEvent(id: string): Promise<CalendarEvent | null> {
  if (config.demo) return demo().events.find((event) => event.id === id) || null;
  const rows = await query("SELECT * FROM calendar_events WHERE user_id='owner' AND id=$1", [id]);
  return rows[0] ? mapEvent(rows[0]) : null;
}
export async function saveEvent(event: CalendarEvent): Promise<void> {
  if (config.demo) { demo().events = demo().events.filter((item) => item.id !== event.id && item.providerEventId !== event.providerEventId); demo().events.push(event); return; }
  await query(`INSERT INTO calendar_events(id,user_id,calendar_id,provider_event_id,title,start_time,end_time,status,transparency,all_day)
    VALUES($1,'owner',$2,$3,$4,$5,$6,$7,$8,$9)
    ON CONFLICT (user_id,calendar_id,provider_event_id) DO UPDATE SET title=EXCLUDED.title,start_time=EXCLUDED.start_time,end_time=EXCLUDED.end_time,status=EXCLUDED.status,transparency=EXCLUDED.transparency,all_day=EXCLUDED.all_day,updated_at=now()`, [event.id,event.calendarId,event.providerEventId,event.title,event.startTime,event.endTime,event.status,event.transparency,event.allDay]);
}
export async function deleteEvent(id: string): Promise<void> {
  if (config.demo) { demo().events = demo().events.filter((item) => item.id !== id); return; }
  await query("DELETE FROM calendar_events WHERE user_id='owner' AND id=$1", [id]);
}
export async function replaceEventWindow(events: CalendarEvent[], start: string, end: string): Promise<void> {
  if (config.demo) { demo().events = [...demo().events.filter((event) => event.endTime <= start || event.startTime >= end), ...events]; return; }
  const connection = pool();
  if (!connection) throw new Error("Database unavailable");
  const client = await connection.connect();
  try {
    await client.query("BEGIN");
    const ids = events.map((event) => event.providerEventId);
    await client.query("DELETE FROM calendar_events WHERE user_id='owner' AND calendar_id=$1 AND start_time<$3 AND end_time>$2 AND NOT (provider_event_id=ANY($4::text[]))", [config.calendarId,start,end,ids]);
    for (const event of events) await client.query(`INSERT INTO calendar_events(id,user_id,calendar_id,provider_event_id,title,start_time,end_time,status,transparency,all_day) VALUES($1,'owner',$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(user_id,calendar_id,provider_event_id) DO UPDATE SET title=EXCLUDED.title,start_time=EXCLUDED.start_time,end_time=EXCLUDED.end_time,status=EXCLUDED.status,transparency=EXCLUDED.transparency,all_day=EXCLUDED.all_day,updated_at=now()`, [event.id,event.calendarId,event.providerEventId,event.title,event.startTime,event.endTime,event.status,event.transparency,event.allDay]);
    await client.query("COMMIT");
  } catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
}

export async function getSyncState(): Promise<SyncState> {
  if (config.demo) return { ...demo().sync };
  const rows = await query("SELECT * FROM calendar_sync_state WHERE user_id='owner' AND calendar_id=$1", [config.calendarId]);
  const row = rows[0];
  return row ? { successfulAt: iso(row.successful_at), rangeStart: iso(row.range_start), rangeEnd: iso(row.range_end), leaseUntil: iso(row.lease_until), lastError: row.last_error as string | null } : { successfulAt:null,rangeStart:null,rangeEnd:null,leaseUntil:null,lastError:null };
}
export async function saveSyncState(state: Partial<SyncState>): Promise<void> {
  if (config.demo) { Object.assign(demo().sync, state); return; }
  await query(`INSERT INTO calendar_sync_state(user_id,calendar_id,successful_at,range_start,range_end,lease_until,last_error) VALUES('owner',$1,$2,$3,$4,$5,$6)
    ON CONFLICT(user_id,calendar_id) DO UPDATE SET successful_at=EXCLUDED.successful_at,range_start=EXCLUDED.range_start,range_end=EXCLUDED.range_end,lease_until=EXCLUDED.lease_until,last_error=EXCLUDED.last_error`, [config.calendarId,state.successfulAt??null,state.rangeStart??null,state.rangeEnd??null,state.leaseUntil??null,state.lastError??null]);
}
export async function claimSyncLease(): Promise<boolean> {
  if (config.demo) { if (demo().leaseUntil > Date.now()) return false; demo().leaseUntil = Date.now()+30_000; return true; }
  const rows = await query(`INSERT INTO calendar_sync_state(user_id,calendar_id,lease_until) VALUES('owner',$1,now()+interval '30 seconds')
    ON CONFLICT(user_id,calendar_id) DO UPDATE SET lease_until=EXCLUDED.lease_until WHERE calendar_sync_state.lease_until IS NULL OR calendar_sync_state.lease_until<now() RETURNING user_id`, [config.calendarId]);
  return rows.length > 0;
}
export async function releaseSyncLease(): Promise<void> {
  if (config.demo) { demo().leaseUntil = 0; return; }
  await query("UPDATE calendar_sync_state SET lease_until=NULL WHERE user_id='owner' AND calendar_id=$1", [config.calendarId]);
}

export async function getEncryptedTokens(): Promise<string | null> {
  if (config.demo) return demo().tokens;
  const rows = await query<{google_tokens:string|null}>("SELECT google_tokens FROM integrations WHERE user_id='owner'");
  return rows[0]?.google_tokens || null;
}
export async function saveEncryptedTokens(tokens: string): Promise<void> {
  if (config.demo) { demo().tokens = tokens; return; }
  await query("INSERT INTO integrations(user_id,google_tokens) VALUES('owner',$1) ON CONFLICT(user_id) DO UPDATE SET google_tokens=EXCLUDED.google_tokens,updated_at=now()", [tokens]);
}

export async function listProposals(): Promise<Proposal[]> {
  if (config.demo) return [...demo().proposals].sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  return (await query("SELECT * FROM schedule_proposals WHERE user_id='owner' ORDER BY created_at DESC LIMIT 100")).map(mapProposal);
}
export async function getProposal(id: string): Promise<Proposal | null> {
  if (config.demo) return demo().proposals.find((item)=>item.id===id) || null;
  const rows = await query("SELECT * FROM schedule_proposals WHERE user_id='owner' AND id=$1", [id]);
  return rows[0] ? mapProposal(rows[0]) : null;
}
export async function createProposal(proposal: Proposal): Promise<void> {
  if (config.demo) { demo().proposals.push(proposal); return; }
  await query(`INSERT INTO schedule_proposals(id,user_id,source_call_id,title,start_time,end_time,reason,status,version,created_at,expires_at) VALUES($1,'owner',$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [proposal.id,proposal.sourceCallId,proposal.title,proposal.startTime,proposal.endTime,proposal.reason,proposal.status,proposal.version,proposal.createdAt,proposal.expiresAt]);
}
export async function claimProposal(id: string, approvalId: string): Promise<Proposal | null> {
  if (config.demo) { const item = demo().proposals.find((p)=>p.id===id && p.status==="pending" && p.expiresAt>new Date().toISOString()); if (!item) return null; item.status="applying"; item.approvalId=approvalId; return item; }
  const rows = await query("UPDATE schedule_proposals SET status='applying',approval_id=$2 WHERE user_id='owner' AND id=$1 AND status='pending' AND expires_at>now() RETURNING *", [id,approvalId]);
  return rows[0] ? mapProposal(rows[0]) : null;
}
export async function updateProposal(id: string, patch: Partial<Pick<Proposal,"status"|"providerEventId"|"lastError">>): Promise<void> {
  if (config.demo) { const item=demo().proposals.find((p)=>p.id===id); if(item) Object.assign(item,patch); return; }
  await query("UPDATE schedule_proposals SET status=COALESCE($2,status),provider_event_id=COALESCE($3,provider_event_id),last_error=$4 WHERE user_id='owner' AND id=$1", [id,patch.status??null,patch.providerEventId??null,patch.lastError??null]);
}

export async function listTasks(): Promise<Task[]> {
  if (config.demo) return [...demo().tasks];
  const rows = await query("SELECT * FROM tasks WHERE user_id='owner' ORDER BY created_at DESC");
  return rows.map((row)=>({ id:String(row.id),title:String(row.title),durationMinutes:Number(row.duration_minutes),deadline:iso(row.deadline),priority:String(row.priority),status:String(row.status),createdAt:iso(row.created_at)! }));
}
export async function createTask(task: Task): Promise<void> {
  if (config.demo) { demo().tasks.push(task); return; }
  await query("INSERT INTO tasks(id,user_id,title,duration_minutes,deadline,priority,status,created_at) VALUES($1,'owner',$2,$3,$4,$5,$6,$7,$8)",[task.id,task.title,task.durationMinutes,task.deadline,task.priority,task.status,task.createdAt]);
}
export async function updateTask(id:string,status:string):Promise<void> {
  if(config.demo){const task=demo().tasks.find((item)=>item.id===id);if(task)task.status=status;return;}
  await query("UPDATE tasks SET status=$2 WHERE user_id='owner' AND id=$1",[id,status]);
}
