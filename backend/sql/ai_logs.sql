-- Run once in the Supabase SQL editor.
create table if not exists ai_logs (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  institute_id text not null,
  user_id text not null,
  feature text not null,
  model text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  estimated_cost_usd numeric(12, 6) not null default 0,
  response_time_ms integer not null default 0,
  status text not null,          -- 'success' or 'error'
  error_message text
);
create index if not exists ai_logs_institute_idx on ai_logs (institute_id, created_at desc);
