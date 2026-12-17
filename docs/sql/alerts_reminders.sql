
-- ============================================================================
-- Module: Alerts & Reminders (Owner: Karuna)
-- File: docs/sql/alerts_reminders.sql
-- ============================================================================

-- 1. Configurable Early-Warning & Fee Threshold Rules

CREATE TABLE IF NOT EXISTS public.alert_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institute_id TEXT NOT NULL DEFAULT 'SULAV',

    rule_type TEXT NOT NULL CHECK (
        rule_type IN (
            'low_attendance',
            'consecutive_absence',
            'low_marks',
            'declining_marks',
            'missing_assignments',
            'fee_reminder'
        )
    ),

    label TEXT NOT NULL,
    description TEXT,
    threshold_value NUMERIC(10, 2) NOT NULL,
    unit TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT unique_institute_rule_type
        UNIQUE (institute_id, rule_type)
);

-- Insert default rules

INSERT INTO public.alert_rules
    (rule_type, label, description, threshold_value, unit)
VALUES
    ('low_attendance', 'Low Attendance',
     'Trigger when overall attendance drops below threshold', 75.00, '%'),

    ('consecutive_absence', 'Consecutive Absences',
     'Trigger after N consecutive missed classes/days', 3.00, 'days'),

    ('low_marks', 'Low Marks',
     'Trigger when exam/assessment score falls below threshold', 40.00, '%'),

    ('declining_marks', 'Declining Marks',
     'Trigger when score drops by X% compared to previous test', 15.00, '%'),

    ('missing_assignments', 'Missing Assignments',
     'Trigger when unsubmitted assignments reach count', 2.00, 'count'),

    ('fee_reminder', 'Overdue Fee Reminder',
     'Trigger when fee invoice is overdue by N days', 7.00, 'days')

ON CONFLICT (institute_id, rule_type) DO NOTHING;


-- 2. Alert & Fee Reminder Drafts
-- Approval Workflow + Deduplication

CREATE TABLE IF NOT EXISTS public.alerts_reminders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institute_id TEXT NOT NULL DEFAULT 'SULAV',

    student_id UUID NOT NULL,
    student_name TEXT NOT NULL,

    category TEXT NOT NULL CHECK (
        category IN ('academic_warning', 'fee_reminder')
    ),

    rule_type TEXT NOT NULL,

    dedup_key TEXT NOT NULL,

    trigger_context JSONB NOT NULL DEFAULT '{}'::jsonb,

    recipient_email TEXT,
    recipient_phone TEXT,

    subject TEXT NOT NULL,
    draft_body TEXT NOT NULL,

    status TEXT NOT NULL DEFAULT 'pending' CHECK (
        status IN ('pending', 'approved', 'sent', 'rejected')
    ),

    approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    approved_at TIMESTAMPTZ,
    sent_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT unique_institute_dedup_key
        UNIQUE (institute_id, dedup_key),

    CONSTRAINT fk_alert_rule
        FOREIGN KEY (institute_id, rule_type)
        REFERENCES public.alert_rules(institute_id, rule_type)
        ON UPDATE CASCADE
);


-- 3. Indexes

CREATE INDEX IF NOT EXISTS idx_alerts_reminders_status
    ON public.alerts_reminders(status);

CREATE INDEX IF NOT EXISTS idx_alerts_reminders_student
    ON public.alerts_reminders(student_id);

CREATE INDEX IF NOT EXISTS idx_alerts_reminders_institute
    ON public.alerts_reminders(institute_id);

CREATE INDEX IF NOT EXISTS idx_alert_rules_institute
    ON public.alert_rules(institute_id);


-- 4. Enable Row Level Security (RLS)

ALTER TABLE public.alert_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alerts_reminders ENABLE ROW LEVEL SECURITY;


-- 5. RLS Policies

CREATE POLICY "Authenticated users can read rules"
    ON public.alert_rules
    FOR SELECT
    TO authenticated
    USING (true);

CREATE POLICY "Authenticated users can update rules"
    ON public.alert_rules
    FOR UPDATE
    TO authenticated
    USING (true);

CREATE POLICY "Authenticated users can manage alerts"
    ON public.alerts_reminders
    FOR ALL
    TO authenticated
    USING (true)
    WITH CHECK (true);


-- 6. Service Role Permissions
-- Required for FastAPI backend access.

GRANT ALL ON public.alert_rules,
              public.alerts_reminders
TO service_role;

-- ============================================================================
-- End of Alerts & Reminders SQL
-- ============================================================================
