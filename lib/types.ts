export type Urgency = "urgent" | "normal" | "low" | "unknown";
export type CallStatus = "pending" | "scheduled" | "completed" | "dismissed";
export type ProposalStatus = "pending" | "applying" | "approved" | "rejected" | "expired";

export interface Preferences {
  workingStart: string;
  workingEnd: string;
  workingDays: number[];
  bufferMinutes: number;
  focusMinutes: number;
  blockedPeriods: { start: string; end: string }[];
  callbackWindows: { start: string; end: string }[];
  urgentRule: "prioritize" | "normal";
  discloseActivity: boolean;
}

export interface CallLog {
  id: string;
  provider: string;
  interactionId: string;
  channel: string;
  callerName: string;
  phoneNumber: string | null;
  purpose: string | null;
  summary: string | null;
  urgency: Urgency;
  language: string | null;
  ownerStatus: "busy" | "free" | "unknown";
  suggestedCallbackTime: string | null;
  receivedAt: string;
  durationSeconds: number | null;
  outcome: string | null;
  status: CallStatus;
}

export interface CalendarEvent {
  id: string;
  calendarId: string;
  providerEventId: string;
  title: string;
  startTime: string;
  endTime: string;
  status: string;
  transparency: string;
  allDay: boolean;
}

export interface SyncState {
  successfulAt: string | null;
  rangeStart: string | null;
  rangeEnd: string | null;
  leaseUntil: string | null;
  lastError: string | null;
}

export interface Proposal {
  id: string;
  sourceCallId: string | null;
  title: string;
  startTime: string;
  endTime: string;
  reason: string;
  status: ProposalStatus;
  version: number;
  approvalId: string | null;
  providerEventId: string | null;
  lastError: string | null;
  createdAt: string;
  expiresAt: string;
}

export interface Task {
  id: string;
  title: string;
  durationMinutes: number;
  deadline: string | null;
  priority: string;
  status: string;
  createdAt: string;
}

export const defaultPreferences: Preferences = {
  workingStart: "09:00",
  workingEnd: "18:00",
  workingDays: [1, 2, 3, 4, 5],
  bufferMinutes: 15,
  focusMinutes: 120,
  blockedPeriods: [{ start: "13:00", end: "14:00" }],
  callbackWindows: [{ start: "15:00", end: "18:00" }],
  urgentRule: "prioritize",
  discloseActivity: false,
};
