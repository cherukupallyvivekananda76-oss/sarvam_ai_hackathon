# Goal

Plan a functional AI Chief of Staff MVP for Vivek that answers short inbound calls with Sarvam AI, records call requests, and proposes calendar events that require owner approval. The PRD targets a 3–4 day build with ₹0 out-of-pocket spending.

# In scope

- Plan the direct Twilio-number to Sarvam call path. Include optional personal-number forwarding guidance without making forwarding a demo dependency.

- Plan all PRD dashboard sections and controls for the MVP: overview; call requests and actions; calendar day/week views and event controls; AI scheduler and proposal actions; editable preferences.

- Plan Google Calendar integration, deterministic slot finding, an optional scheduling LLM, persistence, and a browser call simulation.

- Define the build order, checks, and a demo that can run in under three minutes.

# Constraints from the PRD

- The assistant must not expose private calendar details or promise a callback.

- The backend must require explicit owner approval and recheck conflicts before calendar changes.

- Secrets stay on the server. The app must open in demo mode without provider keys.

# Current project

The workspace currently contains only [PRD.md](C:/AI-Projects/saravam_ai_hack/PRD.md). No application or Git repository is present.

# Decisions and feasibility

- **Spending limit:** Strictly ₹0 out-of-pocket. The real call path must use existing access or credits.

- **Available accounts:** Vivek has both Twilio and Sarvam accounts, but no Twilio number yet. Acquiring a usable number at ₹0 is the first integration dependency.

- **Real-call check:** On day one, inspect Twilio Active numbers for a voice-capable number with an editable inbound webhook; confirm Sarvam can import it, deploy the agent, and receive a call from a verified phone. [Twilio's current trial guide](https://www.twilio.com/docs/usage/trials) describes a shared trial number, while [Sarvam's setup](https://docs.sarvam.ai/voice-agents/deploy/telephony/twilio) requires an Active number. A free route is unproven until tested in Vivek's accounts.

- **Demo fallback:** If the real call path cannot be enabled at ₹0, use the browser call simulation to submit through the same backend call-request endpoint and demonstrate the dashboard and scheduling flow. Keep the real call integration in the build plan and report its live-test result clearly.

- **Call data path, proposed:** A Sarvam start tool fetches safe availability; a signed call-end webhook delivers captured fields and transcript to the backend for storage. See [Sarvam API tools](https://docs.sarvam.ai/voice-agents/build/tools/https-tool) and [webhook payloads](https://docs.sarvam.ai/api-reference/deployments/webhooks/webhook-payload).

- **Carrier forwarding:** The first live demo may dial the Twilio number directly. Include setup guidance for personal-number forwarding, but do not make forwarding a demo dependency.

- **Calendar demo:** Show Vivek's live Google Calendar, with seeded events as fallback if OAuth or connectivity fails. Use a one-owner OAuth app in Testing and reconnect shortly before the demo because [Testing refresh tokens expire after seven days](https://developers.google.com/identity/protocols/oauth2). Keep both modes on the same availability and approval path.

- **Dashboard scope:** Build every dashboard section and control listed in the PRD within the 3–4 day target. Order the work around the complete call-to-approved-event flow, then fill in the remaining views and controls. The broad scope makes schedule and integration checks important.

- **Manual calendar actions:** The owner's Save click for Add/Edit and confirmed Delete click count as approval. AI-created proposals always wait for a separate Approve action; the server rechecks conflicts before writing.

- **Scheduling LLM:** Vivek has an NVIDIA NIM API key. Use it for natural-language parsing or prioritization when needed, with a deterministic parser and slot finder for provider errors and simple requests. Verify the selected hosted model, response shape, and available quota with a small live request.

- **Demo location:** Run the app on Vivek's laptop. Use a free public HTTPS tunnel for Sarvam webhooks and the availability tool; use localhost for the Google OAuth redirect and dashboard. A separate local worker handles hourly sync while the laptop is running.

# Setup to confirm during implementation

- Which tunnel account and URL will be used for the laptop demo? Confirm when implementation starts; the plan can proceed with a free HTTPS tunnel as the proposed setup.

# Proposed technical design

## One call to one approved callback

1. A caller dials the Twilio number. Sarvam answers, identifies itself as Vivek's assistant, and calls a public HTTPS tool exposed through the laptop tunnel for a safe busy/free status and a cautious callback window.

2. Sarvam collects the caller's name and purpose in English, Hindi, Telugu, or code-mixed speech. Its signed call-end webhook sends an interaction ID, captured fields, and transcript to the backend. The backend validates the signature, deduplicates retries, stores a call request, and refreshes the dashboard.

3. Vivek selects **Schedule callback** or types a request. The server parses the request, reads relevant events and preferences, and finds candidate slots with deterministic code. NVIDIA NIM may interpret ambiguous language or help rank candidates; it never writes events.

4. The dashboard shows the proposed slot, reason, and any conflicts. **Approve** triggers a fresh Google Calendar read and a second rule check. The server creates the event only if still valid, stores the provider event ID, updates the related call request, and refreshes availability. Reject and Another slot do not write to the calendar.

If the live phone route is unavailable at ₹0, browser call simulation submits through the same normalized call-request service and keeps the rest of this flow unchanged. If Google OAuth is unavailable, seeded events use the same scheduling and approval rules.

## Components and ownership

- **Next.js with TypeScript:** Local dashboard and server routes. The five sections share one owner session, one calendar service, and one call-request store. Day/week views use the same event data.

- **Call integration:** Configure Twilio's inbound number in Sarvam. Backend endpoints supply safe availability and receive signed Sarvam completion events. Keep the public tunnel limited to required API paths where possible; protect dashboard routes with owner authentication.

- **Calendar service:** Google OAuth in Testing for Vivek, a Calendar adapter for read/write, and a seeded demo adapter. Store times as UTC instants with the Asia/Kolkata display zone. Run hourly sync in a separate local worker while the laptop is on; also refresh at call start, manual Sync, event changes, and proposal approval. Mark a failed refresh as stale and avoid precise callback claims.

- **Scheduler:** Parse request into a validated schema, apply working days/hours, 15-minute buffer, blocked periods, callback windows, urgency rules, and two-hour focus protection, then return candidate slots. Ask for clarification when a date or duration is unclear; explain when no slot fits.

- **Storage:** Use a local seeded store for key-free demo mode and a free PostgreSQL database such as Neon for connected persistence. Keep the PRD tables and add unique call interaction ID, proposal expiry, calendar sync state, encrypted OAuth token storage, and an action log. Retain a raw transcript only when extraction fails, with a delete action.

- **Configuration:** Provide .env.example and server-side validation. Twilio, Sarvam, NVIDIA, Google, database, tunnel, and session secrets never enter client bundles or Git.

## State and failure rules

- Proposals move from pending to approved, rejected, or expired. Approval is one-time and idempotent. Recheck Google events and preferences on the server before a write; if a conflict appears, ask for another slot. If the provider write fails, show the failure and do not mark the proposal approved.

- Manual Add/Edit Save and confirmed Delete are the owner's explicit authorization. Validate and log them, then refresh availability. The assistant and LLM have no direct calendar write access.

- A repeated Sarvam webhook must create one call request. If extraction fails, keep phone and raw text when available, set name to Unknown and urgency to normal, and let Vivek correct or delete the request.

- Sarvam receives only busy/free and a safe callback window, never event titles, people, or descriptions. When calendar data is stale, it says availability cannot be confirmed.

# Build sequence and evidence

1. **Day 1 — Foundation and risk spike.** Scaffold the local app, owner authentication, configuration, schema, seeded demo data, and a single call-request ingestion service. Inspect Twilio Active numbers, editable inbound webhook, Sarvam import, and available credits. Prove or rule out a ₹0 real call early. Verify the dashboard opens without provider keys and a simulated call persists a request.

2. **Day 2 — Full calendar and dashboard.** Add Google OAuth, event sync, availability, manual Add/Edit/Delete, day/week views, Overview, Call requests actions, editable Preferences, and sync status. Use the shared calendar service for live and seeded modes. Verify all controls work, the timezone is correct, and a disconnected Google account has a clear fallback.

3. **Day 3 — Scheduling and voice.** Build deterministic slot finding, proposal lifecycle, approval recheck, and NIM adapter. Configure Sarvam's voice agent, safe availability tool, signed completion webhook, and direct Twilio route if the number spike passed. Verify no event exists before approval, a conflict blocks approval, and a repeated webhook produces one request.

4. **Day 4 — Integrate and rehearse.** Exercise English, Hindi, Telugu, and code-mixed calls where Sarvam access allows; test provider failures and transcript fallback; check no secrets are committed. Reconnect Google OAuth, confirm tunnel reachability, and rehearse a three-minute live or browser-fallback demo. Record which live paths were actually verified.

# Acceptance checks

- A caller hears the assistant identity, safe availability wording, and a purpose question; the resulting request shows name, number, purpose, summary, urgency, and callback window.

- Overview, Call requests, Calendar day/week, AI scheduler, and Preferences all render and their PRD actions work. Calendar changes refresh displayed availability.

- Natural-language scheduling returns a reasoned, conflict-free proposal. No AI event is created before approval; approval rechecks the slot and writes exactly once. Reject and Another slot do not write.

- The app opens in demo mode without provider keys. Browser call simulation and seeded calendar use the same service rules as live modes. English, Hindi, and Telugu paths are demonstrated or available in Sarvam configuration.

- The owner can show the flow in under three minutes, with the chosen live/fallback status made explicit.

# Delivery risks

- **Phone number at ₹0:** The Twilio trial's shared number may not satisfy Sarvam's Active-number setup. The day-one account test decides whether the live PSTN path can run; the agreed browser fallback preserves the demo.

- **Time:** All five dashboard sections plus live services in 3–4 days is aggressive from a PRD-only workspace. Keep one end-to-end flow working after each day; use shared services and simple views to avoid duplicate behavior.

- **Local uptime:** The laptop, app, worker, and HTTPS tunnel must remain running during a live call. Google OAuth can return to localhost; Sarvam calls the tunnel URL. Check the public endpoint before the demo.

- **Calendar token lifetime:** Google's External Testing refresh token expires after seven days for Calendar scopes. Reconnect shortly before presenting.
