
-- -- -- ============================================================================
-- -- -- Module: Alerts & Reminders (Owner: Karuna)
-- -- -- File: docs/sql/alerts_reminders.sql
-- -- -- ============================================================================

-- -- -- 1. Configurable Early-Warning & Fee Threshold Rules

-- -- CREATE TABLE IF NOT EXISTS public.alert_rules (
-- --     id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

-- --     institute_id TEXT NOT NULL DEFAULT 'SULAV',

-- --     rule_type TEXT NOT NULL CHECK (
-- --         rule_type IN (
-- --             'low_attendance',
-- --             'consecutive_absence',
-- --             'low_marks',
-- --             'declining_marks',
-- --             'missing_assignments',
-- --             'fee_reminder'
-- --         )
-- --     ),

-- --     label TEXT NOT NULL,
-- --     description TEXT,
-- --     threshold_value NUMERIC(10, 2) NOT NULL,
-- --     unit TEXT NOT NULL,
-- --     is_active BOOLEAN NOT NULL DEFAULT TRUE,

-- --     updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
-- --     updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

-- --     CONSTRAINT unique_institute_rule_type
-- --         UNIQUE (institute_id, rule_type)
-- -- );

-- -- -- Insert default rules

-- -- INSERT INTO public.alert_rules
-- --     (rule_type, label, description, threshold_value, unit)
-- -- VALUES
-- --     ('low_attendance', 'Low Attendance',
-- --      'Trigger when overall attendance drops below threshold', 75.00, '%'),

-- --     ('consecutive_absence', 'Consecutive Absences',
-- --      'Trigger after N consecutive missed classes/days', 3.00, 'days'),

-- --     ('low_marks', 'Low Marks',
-- --      'Trigger when exam/assessment score falls below threshold', 40.00, '%'),

-- --     ('declining_marks', 'Declining Marks',
-- --      'Trigger when score drops by X% compared to previous test', 15.00, '%'),

-- --     ('missing_assignments', 'Missing Assignments',
-- --      'Trigger when unsubmitted assignments reach count', 2.00, 'count'),

-- --     ('fee_reminder', 'Overdue Fee Reminder',
-- --      'Trigger when fee invoice is overdue by N days', 7.00, 'days')

-- -- ON CONFLICT (institute_id, rule_type) DO NOTHING;


-- -- -- 2. Alert & Fee Reminder Drafts
-- -- -- Approval Workflow + Deduplication

-- -- CREATE TABLE IF NOT EXISTS public.alerts_reminders (
-- --     id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

-- --     institute_id TEXT NOT NULL DEFAULT 'SULAV',

-- --     student_id UUID NOT NULL,
-- --     student_name TEXT NOT NULL,

-- --     category TEXT NOT NULL CHECK (
-- --         category IN ('academic_warning', 'fee_reminder')
-- --     ),

-- --     rule_type TEXT NOT NULL,

-- --     dedup_key TEXT NOT NULL,

-- --     trigger_context JSONB NOT NULL DEFAULT '{}'::jsonb,

-- --     recipient_email TEXT,
-- --     recipient_phone TEXT,

-- --     subject TEXT NOT NULL,
-- --     draft_body TEXT NOT NULL,

-- --     status TEXT NOT NULL DEFAULT 'pending' CHECK (
-- --         status IN ('pending', 'approved', 'sent', 'rejected')
-- --     ),

-- --     approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
-- --     approved_at TIMESTAMPTZ,
-- --     sent_at TIMESTAMPTZ,

-- --     created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
-- --     updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

-- --     CONSTRAINT unique_institute_dedup_key
-- --         UNIQUE (institute_id, dedup_key),

-- --     CONSTRAINT fk_alert_rule
-- --         FOREIGN KEY (institute_id, rule_type)
-- --         REFERENCES public.alert_rules(institute_id, rule_type)
-- --         ON UPDATE CASCADE
-- -- );


-- -- -- 3. Indexes

-- -- CREATE INDEX IF NOT EXISTS idx_alerts_reminders_status
-- --     ON public.alerts_reminders(status);

-- -- CREATE INDEX IF NOT EXISTS idx_alerts_reminders_student
-- --     ON public.alerts_reminders(student_id);

-- -- CREATE INDEX IF NOT EXISTS idx_alerts_reminders_institute
-- --     ON public.alerts_reminders(institute_id);

-- -- CREATE INDEX IF NOT EXISTS idx_alert_rules_institute
-- --     ON public.alert_rules(institute_id);


-- -- -- 4. Enable Row Level Security (RLS)

-- -- ALTER TABLE public.alert_rules ENABLE ROW LEVEL SECURITY;
-- -- ALTER TABLE public.alerts_reminders ENABLE ROW LEVEL SECURITY;


-- -- -- 5. RLS Policies

-- -- CREATE POLICY "Authenticated users can read rules"
-- --     ON public.alert_rules
-- --     FOR SELECT
-- --     TO authenticated
-- --     USING (true);

-- -- CREATE POLICY "Authenticated users can update rules"
-- --     ON public.alert_rules
-- --     FOR UPDATE
-- --     TO authenticated
-- --     USING (true);

-- -- CREATE POLICY "Authenticated users can manage alerts"
-- --     ON public.alerts_reminders
-- --     FOR ALL
-- --     TO authenticated
-- --     USING (true)
-- --     WITH CHECK (true);


-- -- -- 6. Service Role Permissions
-- -- -- Required for FastAPI backend access.

-- -- GRANT ALL ON public.alert_rules,
-- --               public.alerts_reminders
-- -- TO service_role;

-- -- -- ============================================================================
-- -- -- End of Alerts & Reminders SQL
-- -- -- ============================================================================


-- -- For the Approval Queue
-- INSERT INTO public.alerts_reminders (
--     student_id,
--     student_name,
--     category,
--     rule_type,
--     dedup_key,
--     trigger_context,
--     recipient_email,
--     subject,
--     draft_body,
--     status
-- ) VALUES
-- (
--     '11111111-1111-1111-1111-111111111111',
--     'Alice Johnson',
--     'academic_warning',
--     'low_attendance',
--     'SULAV-student-1111-low_attendance-2026-12-15',
--     '{"attendance_rate": "65%", "days_missed": 4, "threshold": 75}'::jsonb,
--     'alice.johnson@school.edu',
--     'Low Attendance Alert',
--     'Dear Alice Johnson, your attendance rate has dropped to 65%, which is below our 75% threshold.',
--     'pending'
-- ),
-- (
--     '22222222-2222-2222-2222-222222222222',
--     'Bob Chen',
--     'fee_reminder',
--     'fee_reminder',
--     'SULAV-student-2222-fee_reminder-2026-12-10',
--     '{"days_overdue": 8, "amount_due": 250.00}'::jsonb,
--     'bob.chen@parent-school.edu',
--     'Fee Overdue - Action Required',
--     'Bob Chen parents, your fee invoice for $250.00 is now 8 days overdue.',
--     'pending'
-- );

-- -- For the Sent Table
-- INSERT INTO public.alerts_reminders (
--     student_id,
--     student_name,
--     category,
--     rule_type,
--     dedup_key,
--     trigger_context,
--     recipient_email,
--     subject,
--     draft_body,
--     status,
--     approved_by,
--     approved_at,
--     sent_at
-- ) VALUES
-- (
--     '33333333-3333-3333-3333-333333333333',
--     'Sarah Davis',
--     'academic_warning',
--     'low_marks',
--     'SULAV-student-3333-low_marks-2026-12-01',
--     '{"score": 35, "threshold": 40, "subject": "Mathematics"}'::jsonb,
--     'sarah.davis@student.edu',
--     'Low Marks Notice',
--     'Sarah Davis, your Mathematics score of 35% is below the 40% threshold.',
--     'sent',
--     NULL,
--     NOW() - INTERVAL '2 hours',
--     NOW() - INTERVAL '1.5 hours'
-- ),
-- (
--     '44444444-4444-4444-4444-444444444444',
--     'Michael Lee',
--     'fee_reminder',
--     'fee_reminder',
--     'SULAV-student-4444-fee_reminder-2026-11-28',
--     '{"days_overdue": 12, "amount_due": 420.00}'::jsonb,
--     NULL,
--     'Fee Payment Reminder',
--     'Michael Lee, your outstanding fee of $420.00 is 12 days overdue.',
--     'sent',
--     NULL,
--     NOW() - INTERVAL '1 day',
--     NOW() - INTERVAL '18 hours'
-- );

-- -- For the History Table (All statuses) - Rejected record
-- INSERT INTO public.alerts_reminders (
--     student_id,
--     student_name,
--     category,
--     rule_type,
--     dedup_key,
--     trigger_context,
--     recipient_email,
--     subject,
--     draft_body,
--     status,
--     approved_by,
--     approved_at,
--     sent_at
-- ) VALUES
-- (
--     '55555555-5555-5555-5555-555555555555',
--     'Emma Wilson',
--     'academic_warning',
--     'consecutive_absence',
--     'SULAV-student-5555-consecutive_absence-2026-12-14',
--     '{"days_missed": 3, "threshold": 3}'::jsonb,
--     'emma.wilson@student.edu',
--     'Absence Alert',
--     'Warning: Emma has missed 3 consecutive days.',
--     'rejected',
--     NULL,
--     NOW() - INTERVAL '30 minutes',
--     NULL
-- );


ALTER TABLE public.alerts_reminders
  ADD COLUMN IF NOT EXISTS recipient_role TEXT NOT NULL DEFAULT 'student',
  ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'medium',
  ADD COLUMN IF NOT EXISTS delivery_method TEXT[] NOT NULL DEFAULT ARRAY['email']::TEXT[],
  ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS failure_reason TEXT NULL,
  ADD COLUMN IF NOT EXISTS retry_count INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS created_by UUID NULL,
  ADD COLUMN IF NOT EXISTS edited_by UUID NULL,
  ADD COLUMN IF NOT EXISTS batch_id UUID NULL;


ALTER TABLE public.alerts_reminders
  ADD COLUMN IF NOT EXISTS recipient_role TEXT NOT NULL DEFAULT 'student',
  ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'medium',
  ADD COLUMN IF NOT EXISTS delivery_method TEXT[] NOT NULL DEFAULT ARRAY['email']::TEXT[],
  ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS failure_reason TEXT NULL,
  ADD COLUMN IF NOT EXISTS retry_count INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS created_by UUID NULL,
  ADD COLUMN IF NOT EXISTS edited_by UUID NULL,
  ADD COLUMN IF NOT EXISTS batch_id UUID NULL;

-- Allow all 11 new categories (drop the old 2-value CHECK)
ALTER TABLE public.alerts_reminders
  DROP CONSTRAINT IF EXISTS alerts_reminders_category_check;

-- Allow scheduled, failed, cancelled statuses
ALTER TABLE public.alerts_reminders
  DROP CONSTRAINT IF EXISTS alerts_reminders_status_check;
ALTER TABLE public.alerts_reminders
  ADD CONSTRAINT alerts_reminders_status_check
  CHECK (status IN ('pending', 'scheduled', 'approved', 'sent', 'failed', 'rejected', 'cancelled'));

-- Drop strict foreign key on rule_type so custom/general categories can be saved
ALTER TABLE public.alerts_reminders
  DROP CONSTRAINT IF EXISTS fk_alert_rule;


ALTER TABLE public.alert_rules
  DROP CONSTRAINT IF EXISTS alert_rules_rule_type_check;