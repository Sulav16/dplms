-- AI Routing, Caching & Memory: routing tables (DPLMS)
-- Owner: Bijay. All tables are prefixed ai_ and scoped by institute_id (TEXT, e.g. 'SULAV').

CREATE TABLE IF NOT EXISTS public.ai_institute_settings (
    institute_id TEXT PRIMARY KEY,
    daily_limit  INTEGER NOT NULL DEFAULT 50 CHECK (daily_limit > 0),
    mode         TEXT NOT NULL DEFAULT 'balanced'
                 CHECK (mode IN ('cost_saver', 'balanced', 'quality')),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ai_routing_logs (
    id            BIGSERIAL PRIMARY KEY,
    institute_id  TEXT NOT NULL,
    user_id       TEXT NOT NULL,
    feature       TEXT NOT NULL DEFAULT 'general',
    prompt_hash   TEXT NOT NULL,
    tier          TEXT CHECK (tier IN ('simple', 'complex', 'hard')),
    model         TEXT,
    reason        TEXT,
    cache_hit     BOOLEAN NOT NULL DEFAULT FALSE,
    fallback_used BOOLEAN NOT NULL DEFAULT FALSE,
    status        TEXT NOT NULL CHECK (status IN (
                      'success',
                      'fallback_success',
                      'quota_exceeded',
                      'rejected_input',
                      'error'
                  )),
    tokens_in     INTEGER NOT NULL DEFAULT 0,
    tokens_out    INTEGER NOT NULL DEFAULT 0,
    cost_usd      NUMERIC(10, 6) NOT NULL DEFAULT 0,
    latency_ms    INTEGER NOT NULL DEFAULT 0,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Safe backfills in case ai_routing_logs was already created earlier
ALTER TABLE public.ai_routing_logs
    ADD COLUMN IF NOT EXISTS feature TEXT NOT NULL DEFAULT 'general',
    ADD COLUMN IF NOT EXISTS cost_usd NUMERIC(10, 6) NOT NULL DEFAULT 0;

-- Quota check: count a user's billable requests since the start of "today"
CREATE INDEX IF NOT EXISTS idx_ai_routing_logs_quota
    ON public.ai_routing_logs (institute_id, user_id, created_at DESC);

-- Lock down direct public/browser access (backend service_role bypasses RLS)
ALTER TABLE public.ai_institute_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_routing_logs ENABLE ROW LEVEL SECURITY;

-- Demo institutes for the isolation demo
INSERT INTO public.ai_institute_settings (institute_id, daily_limit, mode) VALUES
    ('SULAV',  50, 'balanced'),
    ('inst_a', 20, 'cost_saver'),
    ('inst_b', 50, 'quality')
ON CONFLICT (institute_id) DO NOTHING;

-- Required Postgres privileges so FastAPI (service_role) can read/write with RLS on
GRANT ALL ON public.ai_institute_settings, public.ai_routing_logs TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.ai_routing_logs_id_seq TO service_role;