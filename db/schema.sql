CREATE TABLE IF NOT EXISTS users (
  id text PRIMARY KEY,
  name text NOT NULL,
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  preferences jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS integrations (
  user_id text PRIMARY KEY REFERENCES users(id),
  google_tokens text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS contacts (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id),
  name text NOT NULL,
  phone_number text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS call_logs (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id),
  provider text NOT NULL,
  interaction_id text NOT NULL,
  channel text NOT NULL,
  caller_name text NOT NULL DEFAULT 'Unknown',
  phone_number text,
  purpose text,
  summary text,
  urgency text NOT NULL DEFAULT 'normal',
  language text,
  owner_status text NOT NULL DEFAULT 'unknown',
  suggested_callback_time timestamptz,
  received_at timestamptz NOT NULL,
  duration_seconds integer,
  outcome text,
  status text NOT NULL DEFAULT 'pending',
  UNIQUE(provider, interaction_id)
);
CREATE INDEX IF NOT EXISTS call_logs_received_idx ON call_logs(user_id, received_at DESC);
CREATE TABLE IF NOT EXISTS calendar_events (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id),
  calendar_id text NOT NULL,
  provider_event_id text NOT NULL,
  title text NOT NULL,
  start_time timestamptz NOT NULL,
  end_time timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'confirmed',
  transparency text NOT NULL DEFAULT 'opaque',
  all_day boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, calendar_id, provider_event_id)
);
CREATE INDEX IF NOT EXISTS calendar_events_interval_idx ON calendar_events(user_id, start_time, end_time);
CREATE TABLE IF NOT EXISTS calendar_sync_state (
  user_id text NOT NULL REFERENCES users(id),
  calendar_id text NOT NULL,
  successful_at timestamptz,
  range_start timestamptz,
  range_end timestamptz,
  lease_until timestamptz,
  last_error text,
  PRIMARY KEY(user_id, calendar_id)
);
CREATE TABLE IF NOT EXISTS tasks (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id),
  title text NOT NULL,
  duration_minutes integer NOT NULL,
  deadline timestamptz,
  priority text NOT NULL DEFAULT 'normal',
  status text NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS schedule_proposals (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id),
  source_call_id text REFERENCES call_logs(id),
  title text NOT NULL,
  start_time timestamptz NOT NULL,
  end_time timestamptz NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  version integer NOT NULL DEFAULT 1,
  approval_id text,
  provider_event_id text,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS webhook_events (
  provider text NOT NULL,
  event_id text NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(provider, event_id)
);
INSERT INTO users(id, name, timezone) VALUES ('owner', 'Vivek', 'Asia/Kolkata')
ON CONFLICT (id) DO NOTHING;
