# Product Requirements Document

## AI Chief of Staff
### Personal multilingual voice assistant for calls and calendar management

**Version:** 1.1 — Final hackathon scope  
**Hackathon:** Sarvam Year-End Hackathon  
**Primary user:** Vivek  
**Build target:** Functional MVP in 3–4 days with ₹0 out-of-pocket spending

---

## 1. Product overview

AI Chief of Staff is a personal voice assistant that handles incoming calls on behalf of the owner and helps organise the owner’s calendar. The assistant answers a short call, identifies itself as Vivek’s assistant, checks whether Vivek is currently busy, asks the caller for the purpose of the call, and sends the caller’s details and message to a dashboard.

The dashboard contains a scheduling agent. The owner can type natural-language requests such as “Schedule two hours for project work tomorrow morning” or “Arrange a callback with Rohan after 3 PM.” The scheduling agent reads the calendar, follows the owner’s preferences, finds a suitable slot, proposes the plan, and creates the calendar event only after explicit owner approval.

The finalized hackathon architecture is:

```text
Caller
  ↓
Owner’s personal mobile number, optionally forwarded by the carrier
  ↓
Twilio phone number
  ↓
Sarvam AI voice agent
  ↓
Backend webhook and database
  ↓
Owner dashboard
```

The scheduling flow is separate:

```text
Owner enters task in dashboard
  ↓
Scheduling agent
  ↓
Configured LLM provider, initially NVIDIA NIM
  ↓
Calendar conflict and availability logic
  ↓
Proposed slot
  ↓
Owner approval
  ↓
Calendar event creation
```

## 2. Problem statement

Incoming calls interrupt focused work. The owner may be unable to answer every call, and manually recording the caller’s name, purpose, urgency, and callback time is inefficient. Calendar planning is also time-consuming because the owner must inspect existing events and find free slots manually.

The product combines a short multilingual call receptionist with an approval-based scheduling assistant. It reduces interruptions while ensuring that the owner remains in control of important commitments.

## 3. Goals

### Must-have goals

1. Receive a real inbound call through a Twilio number.
2. Use Sarvam AI for the voice interaction.
3. Support English, Hindi, Telugu, and common code-mixed speech where available.
4. Tell the caller whether Vivek is busy or available without exposing private calendar details.
5. Ask the caller for the purpose of the call.
6. Save caller name, phone number, purpose, urgency, summary, and callback suggestion.
7. Show the call request in the dashboard.
8. Let the owner enter scheduling tasks in natural language.
9. Let the scheduling agent inspect the calendar and propose a conflict-free slot.
10. Require explicit owner approval before creating or modifying calendar events.
11. Use environment variables for all API keys and secrets.
12. Keep a deterministic fallback when an LLM or external provider is unavailable.

### Non-goals for the hackathon MVP

- Long, open-ended conversations with callers.
- Automatic acceptance of meetings without owner approval.
- Phone transfer or forwarding from the AI to Vivek’s personal phone after the AI answers.
- Multiple telephony providers in the primary implementation. Twilio is the selected provider.
- Outbound marketing or bulk calling campaigns.
- Public multi-tenant SaaS billing.
- Production-grade compliance tooling beyond the minimum required for the demo.

## 4. Final call architecture

### 4.1 Direct Twilio-number flow

The Twilio number is connected to the Sarvam voice agent. A caller dials the Twilio number, Twilio receives the call, and Sarvam handles the conversation.

```text
Caller dials Twilio number
        ↓
Twilio receives inbound call
        ↓
Twilio routes call to Sarvam voice agent
        ↓
Sarvam asks short questions
        ↓
Backend stores request
        ↓
Dashboard displays request
```

This is the reliable fallback and the easiest flow to demonstrate if carrier forwarding is not available.

### 4.2 Personal-number forwarding flow

The preferred personal experience is for people to continue calling Vivek’s existing mobile number. The mobile carrier forwards the call to the Twilio number, and the rest of the flow remains unchanged.

```text
Caller dials Vivek’s existing mobile number
        ↓
Mobile carrier forwards the call to Twilio number
        ↓
Twilio routes call to Sarvam
        ↓
Sarvam answers as Vivek’s assistant
        ↓
Dashboard receives the call details
```

Supported forwarding modes depend on the mobile carrier:

- **Unconditional forwarding:** every call goes to the AI assistant.
- **Busy forwarding:** the AI answers when Vivek’s line is busy.
- **No-answer forwarding:** the AI answers after Vivek does not answer.
- **Unreachable forwarding:** the AI answers when the phone is switched off or unavailable.

The MVP should expose a configuration note for this feature, but the product must not assume that every carrier supports forwarding to a Twilio number. Carrier charges, delays, caller-ID behaviour, and forwarding restrictions are outside the application’s control. The direct Twilio number remains available for testing.

### 4.3 No phone transfer in the MVP

Once the AI answers a call, it will not transfer the caller to Vivek’s personal phone. The assistant will collect the message, provide a cautious callback window, and send the request to the dashboard.

## 5. Call Reception Agent

The Call Reception Agent is a concise Sarvam voice agent. Its target conversation length is approximately 20–30 seconds.

### Responsibilities

1. Greet the caller.
2. Identify itself as Vivek’s personal assistant.
3. Read the owner’s current availability from a backend tool or compact availability snapshot.
4. Say that Vivek is busy or available without revealing sensitive event details.
5. Ask the caller’s name when it is not already available.
6. Ask the caller for the purpose of the call.
7. Confirm that the message has been noted.
8. Give a cautious callback window based on the current schedule.
9. End the call politely.

### Example conversation

**Assistant:** Hello, I’m Vivek’s personal assistant. Vivek is currently working and is unavailable at the moment. He may be available after 3:00 PM. May I know the purpose of your call?

**Caller:** I want to discuss the hackathon project.

**Assistant:** Thank you. I have noted your message. I’ll share it with Vivek, and he can contact you after 3:00 PM.

### Guardrails

The assistant must not:

- Invent an owner activity or availability time.
- Reveal private meeting names, participants, locations, or descriptions.
- Promise that Vivek will definitely call at a specific time.
- Schedule or confirm an appointment without owner approval.
- Have a long conversation unless clarification is necessary.
- Pretend to be Vivek.

Preferred wording is “according to the current schedule,” “may be available,” or “I’ll share your request with Vivek.”

## 6. Calendar synchronisation

The backend periodically synchronises the owner’s calendar, initially once per hour. It creates a compact availability snapshot instead of sending the entire calendar to Sarvam on every call.

Example snapshot:

```json
{
  "current_status": "busy",
  "current_activity": "Project work",
  "busy_until": "2026-12-26T15:00:00+05:30",
  "next_available_time": "2026-12-26T15:00:00+05:30",
  "today_free_windows": [
    {
      "start": "2026-12-26T15:00:00+05:30",
      "end": "2026-12-26T17:00:00+05:30"
    }
  ]
}
```

The system must refresh availability immediately when:

- A call starts.
- The owner clicks **Sync calendar**.
- An event is created, edited, or deleted.
- A scheduling proposal is approved.
- The hourly sync runs.

The voice agent should receive only the current status and safe callback window. The scheduling agent may receive only the relevant calendar events required for the owner’s request.

## 7. Call request data

After each call, the backend creates a call request containing:

- Caller name, when available.
- Caller phone number, when available.
- Language used.
- Call time.
- Owner status during the call.
- Purpose of the call.
- Short summary.
- Urgency: urgent, normal, or low.
- Suggested callback time.
- Status: pending, scheduled, completed, or dismissed.

Example:

```json
{
  "caller_name": "Raj",
  "phone_number": "+91XXXXXXXXXX",
  "language": "en-IN",
  "purpose": "Discuss the hackathon project",
  "summary": "Raj wants to discuss the hackathon project.",
  "urgency": "normal",
  "suggested_callback_time": "after 15:00",
  "status": "pending"
}
```

If the caller name cannot be identified, store `Unknown` and preserve the phone number. If structured extraction fails, save the transcript or raw captured text and use normal priority as a fallback.

## 8. Owner dashboard

The dashboard is the owner’s control centre.

### Required dashboard sections

#### Overview

- Current busy/free status.
- Today’s events.
- Free-time summary.
- Pending call-request count.
- Assistant status.
- Calendar synchronisation status.

#### Call requests

Each request should show:

- Caller name and number.
- Purpose and summary.
- Urgency.
- Time received.
- Suggested callback window.
- Owner status at the time of the call.

Actions:

- Schedule callback.
- Mark urgent.
- Mark completed.
- Dismiss.
- View details.

#### Calendar

- Day and week views.
- Existing events.
- Proposed events.
- Free windows.
- Add, edit, and delete controls.
- Manual synchronisation control.

#### AI scheduler

- Natural-language task input.
- Example prompts.
- Agent reasoning summary.
- Proposed date and time.
- Conflict explanation.
- Approve, reject, or request another slot.

#### Preferences

- Working hours, default 9 AM–6 PM.
- Working days.
- Minimum buffer between events, default 15 minutes.
- Minimum protected focus time, default 2 hours per day.
- Lunch or personal blocked periods.
- Preferred callback windows.
- Rules for urgent requests.

## 9. Dashboard Scheduling Agent

The scheduling agent is separate from the call receptionist. It is triggered by the owner through the dashboard, not continuously by other agents.

### Supported requests

- “Schedule one hour for project work today.”
- “Schedule 90 minutes for project work tomorrow morning.”
- “Find a 30-minute callback slot after 3 PM.”
- “Plan my day around my class from 10 AM to 1 PM.”
- “Protect two hours of focus time this week.”
- “Arrange my pending calls according to urgency.”

### Scheduling flow

1. Parse the owner’s request.
2. Extract task title, date, duration, preferred time, priority, and constraints.
3. Read relevant calendar events.
4. Apply working hours, buffers, blocked periods, and focus-time preferences.
5. Find candidate slots using deterministic code.
6. Use the configured LLM only when language understanding, prioritisation, or multi-step planning is needed.
7. Return a structured proposal.
8. Ask for explicit approval.
9. Re-check the calendar on the server after approval.
10. Create or update the calendar event only if the slot is still available.

### Example proposal

```json
{
  "title": "Project work",
  "start": "2026-12-27T09:00:00+05:30",
  "end": "2026-12-27T10:30:00+05:30",
  "reason": "Uninterrupted morning slot with no calendar conflict",
  "needs_approval": true
}
```

### Approval rule

The LLM must never directly create an event. The backend must validate the proposal and wait for the owner’s approval button or explicit approval action.

## 10. AI and token-saving architecture

The system should not create multiple agents that continuously talk to each other. A backend controller should coordinate the services with structured JSON.

### Call path

```text
Twilio call
  ↓
Sarvam voice agent
  ↓
Backend controller
  ├── Read current availability snapshot
  ├── Ask caller for purpose
  ├── Save call request
  └── Return short response
```

### Scheduling path

```text
Owner dashboard request
  ↓
Backend controller
  ├── Parse task
  ├── Read relevant events
  ├── Find slots with code
  ├── Call configured LLM when reasoning is needed
  └── Ask owner for approval
```

### Token-saving rules

- Use code for calendar queries, conflict detection, time arithmetic, and database writes.
- Do not send the whole calendar to Sarvam or the scheduling LLM.
- Send only current availability to the voice agent.
- Use fixed templates for greetings and confirmations.
- Keep the call conversation short.
- Use structured JSON-only LLM responses.
- Run scheduling reasoning only when the owner asks for it.
- Do not create agent-to-agent conversation loops.
- Cap transcript and prompt lengths.
- Use deterministic fallback if the scheduling LLM fails.

## 11. Technical architecture

### Frontend

- React or Next.js dashboard.
- Responsive desktop-first interface.
- Calendar timeline and day/week views.
- Call-request cards.
- Scheduling-agent input panel.
- Approval and rejection controls.

### Backend

- Node.js and TypeScript, or framework-compatible server routes.
- Central orchestration service.
- Twilio inbound-call adapter.
- Sarvam voice-agent adapter.
- Scheduling-LLM adapter.
- Google Calendar adapter.
- Database adapter.
- Server-side environment-variable validation.

### External services

- **Twilio:** selected phone-number and inbound-call provider.
- **Sarvam AI:** voice conversation, speech recognition, speech synthesis, and Indian-language support.
- **Configured scheduling LLM:** initially NVIDIA NIM or another provider supplied through an API key.
- **Google Calendar:** owner’s calendar and event creation.
- **Neon PostgreSQL or another free PostgreSQL provider:** persistent storage.

### Development fallback

A browser-based simulated-call mode may be included for testing when Twilio or Sarvam credentials are not configured. It must use the same backend call-request endpoint as the real call flow. It is a fallback, not the primary hackathon demo.

## 12. Data model

### `users`

- `id`
- `name`
- `timezone`
- `preferred_language`
- `created_at`

### `calendar_events`

- `id`
- `user_id`
- `provider_event_id`
- `title`
- `description`
- `start_time`
- `end_time`
- `source`
- `status`

### `call_requests`

- `id`
- `user_id`
- `caller_name`
- `phone_number`
- `language`
- `purpose`
- `summary`
- `urgency`
- `suggested_callback_time`
- `received_at`
- `status`

### `scheduling_preferences`

- `user_id`
- `working_hours`
- `buffer_minutes`
- `focus_time_minutes`
- `preferred_callback_windows`
- `blocked_periods`

### `schedule_proposals`

- `id`
- `user_id`
- `source_request_id`
- `title`
- `proposed_start`
- `proposed_end`
- `reason`
- `status`: pending, approved, rejected, or expired
- `created_at`

## 13. Privacy and safety

- Store only information needed for the call and scheduling workflow.
- Do not expose private calendar event details to callers.
- Keep all API keys on the server.
- Never put Twilio, Sarvam, LLM, or Google secrets in frontend code.
- Require approval before creating or modifying events.
- Validate all LLM output with a schema.
- Re-check the calendar immediately before event creation.
- Provide a delete option for call requests and retained transcripts.
- Add consent messaging if call recording is introduced later.
- Log event creation, rejection, and deletion actions.
- Do not use the product for unsolicited bulk or promotional calls without completing applicable telecom requirements.

## 14. Environment variables

Create `.env` from `.env.example`. Never commit `.env` to Git.

```env
APP_ENV=development
APP_URL=http://localhost:3000
APP_TIMEZONE=Asia/Kolkata
DEMO_MODE=false

SARVAM_API_KEY=
SARVAM_BASE_URL=https://api.sarvam.ai
SARVAM_VOICE_AGENT_ID=
SARVAM_INBOUND_DEPLOYMENT_ID=
SARVAM_DEFAULT_LANGUAGE=en-IN

TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_PHONE_NUMBER=
TWILIO_WEBHOOK_URL=
TWILIO_VOICE_APP_SID=

SCHEDULING_LLM_PROVIDER=nvidia
NVIDIA_API_KEY=
NVIDIA_BASE_URL=
NVIDIA_MODEL=

GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=http://localhost:3000/api/auth/google/callback
GOOGLE_CALENDAR_ID=primary

DATABASE_URL=
AUTH_SECRET=
SESSION_SECRET=
```

If personal-number forwarding is used, the forwarding setting is configured with the mobile carrier, not in the web app. The application only needs the Twilio destination number and its provider integration.

## 15. Acceptance criteria

The MVP is ready when:

1. The dashboard opens in demo mode without provider keys.
2. A real inbound Twilio call can reach the Sarvam voice agent when credentials are configured.
3. The assistant identifies itself as Vivek’s assistant.
4. The assistant checks the owner’s current status.
5. The assistant asks the caller’s purpose.
6. The call request appears in the dashboard.
7. The dashboard shows caller name, phone number, purpose, summary, urgency, and callback window.
8. The owner can enter a natural-language scheduling task.
9. The scheduler finds a slot without overlapping existing events.
10. The system explains why the slot was selected.
11. No event is created before approval.
12. An approved event appears in the calendar.
13. English, Hindi, and Telugu paths are demonstrated or available through Sarvam configuration.
14. Browser simulation works as a fallback.
15. No API secrets are committed.
16. The complete demo can be shown in under three minutes.

## 16. Demo script

1. Show Vivek’s existing calendar with a meeting and project work.
2. Call Vivek’s personal number. If carrier forwarding is configured, the call forwards to Twilio. Otherwise, call the Twilio number directly.
3. Sarvam answers: “I’m Vivek’s personal assistant. He is currently busy.”
4. Sarvam asks for the caller’s purpose.
5. The caller says, “I want to discuss the hackathon project.”
6. End the call and show the request in the dashboard.
7. Enter: “Schedule a 30-minute callback after 3 PM.”
8. The scheduling agent proposes a conflict-free time.
9. Approve the proposal.
10. Show the new callback event in the calendar.
11. Enter: “Schedule 90 minutes for project work tomorrow morning.”
12. Show that the agent respects existing events and protected focus time.

## 17. Delivery priorities

### Must have

- Dashboard.
- Twilio inbound phone-number integration.
- Sarvam voice-agent integration.
- Short call conversation.
- Calendar availability check.
- Call-request persistence.
- Scheduling-agent input.
- Configured LLM adapter.
- Deterministic slot finder.
- Approval before calendar changes.
- `.env.example` and secure server-side configuration.

### Should have

- Google Calendar OAuth.
- English, Hindi, and Telugu handling.
- Persistent PostgreSQL database.
- Personal-number forwarding instructions and testing.
- Browser simulated-call fallback.

### Later

- Additional telephony providers.
- Phone transfer to the owner.
- Caller contact lookup.
- SMS or WhatsApp notifications.
- Email summaries.
- Recurring tasks.
- Multi-user accounts.
- Client billing and agency administration.

## 18. Definition of success

The product succeeds if a judge can call the assistant, hear a concise multilingual response, state a reason for calling, see that request appear in the dashboard, ask the scheduling agent to organise a task, and watch the calendar update only after approval. The demo should feel practical, privacy-conscious, low-cost, and technically credible while remaining small enough to build during the hackathon.
