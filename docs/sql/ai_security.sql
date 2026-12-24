-- REVIEW ONLY. Team Lead executes after approval.
-- Compare against existing schema, ownership, session columns and policies first.
-- Assumes a pre-existing private security-private bucket and Supabase Auth.
-- Replay assumes compatible columns, constraints, indexes and trusted owners.
-- IF NOT EXISTS does not migrate incompatible objects. Review other policies:
-- additional permissive policies can expand access. Only replace our own names
-- inside this transaction so failures restore the prior policies.
BEGIN;

-- 001_membership

CREATE TABLE IF NOT EXISTS public.ai_security_memberships (
    user_id UUID PRIMARY KEY
        REFERENCES auth.users(id) ON DELETE CASCADE,

    institute_id TEXT NOT NULL,

    role TEXT NOT NULL CHECK (
        role IN ('admin', 'teacher', 'student')
    ),

    active BOOLEAN NOT NULL DEFAULT FALSE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.ai_security_memberships
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.ai_security_memberships
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.ai_security_memberships
TO authenticated, service_role;

DROP POLICY IF EXISTS "Users can read own active membership" ON public.ai_security_memberships;
CREATE POLICY "Users can read own active membership"
ON public.ai_security_memberships
FOR SELECT
TO authenticated
USING (
    auth.uid() = user_id
    AND active = TRUE
);

-- 002_audit

CREATE TABLE IF NOT EXISTS public.security_audit_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "timestamp" timestamptz NOT NULL DEFAULT clock_timestamp(),
    request_id uuid NOT NULL,
    user_id uuid,
    institute_id text,
    event_type text NOT NULL,
    action text NOT NULL CHECK (action IN
        ('me','permissions','file_access','download','document_inspection','events','security')),
    status text NOT NULL,
    reason text NOT NULL,
    CHECK (institute_id IS NULL OR (user_id IS NOT NULL AND btrim(institute_id) <> '')),
    CHECK ((event_type, status, reason) IN (
        ('authentication','success','verified'),
        ('authentication','failure','credentials_rejected'),
        ('authentication','failure','verification_unavailable'),
        ('permission','denied','membership_rejected'),
        ('permission','denied','insufficient_access'),
        ('tenant','denied','institute_mismatch'),
        ('file','success','authorized'),
        ('file','denied','access_rejected'),
        ('file','denied','grant_expired'),
        ('file','failure','storage_unavailable'),
        ('document','flagged','suspicious_content')
    ))
);
CREATE INDEX IF NOT EXISTS security_audit_tenant_time_idx
    ON public.security_audit_events (institute_id, "timestamp" DESC, id DESC);
CREATE INDEX IF NOT EXISTS security_audit_request_idx ON public.security_audit_events (request_id);

ALTER TABLE public.security_audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_audit_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.security_audit_events
    FROM PUBLIC, anon, authenticated, service_role;

-- Backend-only insert. No caller-supplied timestamps, updates, deletes or RETURNING.
GRANT INSERT (request_id, user_id, institute_id, event_type, action, status, reason)
    ON public.security_audit_events TO service_role;
DROP POLICY IF EXISTS audit_append ON public.security_audit_events;
CREATE POLICY audit_append ON public.security_audit_events
    FOR INSERT TO service_role WITH CHECK (true);

-- Membership is the existing one-row-per-user local table. Unattributed failures
-- remain invisible to tenant admins. Readers use their own authenticated session.
GRANT SELECT ON public.security_audit_events TO authenticated;
DROP POLICY IF EXISTS audit_read_own_institute ON public.security_audit_events;
CREATE POLICY audit_read_own_institute ON public.security_audit_events
    FOR SELECT TO authenticated USING (
        institute_id IS NOT NULL AND EXISTS (
            SELECT 1 FROM public.ai_security_memberships AS m
            WHERE m.user_id = (SELECT auth.uid()) AND m.active IS TRUE
              AND m.role = 'admin'
              AND m.institute_id = security_audit_events.institute_id
        )
    );
COMMENT ON TABLE public.security_audit_events IS 'dplms-review-audit-v2';
NOTIFY pgrst, 'reload schema';

-- 003_session_and_storage

CREATE SCHEMA IF NOT EXISTS dplms_security_private;
REVOKE ALL ON SCHEMA dplms_security_private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA dplms_security_private TO authenticated;

CREATE OR REPLACE FUNCTION dplms_security_private.live_session()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM auth.sessions AS sess
    WHERE sess.user_id = auth.uid()
      AND sess.id = NULLIF(auth.jwt() ->> 'session_id', '')::uuid
      AND (sess.not_after IS NULL OR sess.not_after > now())
  );
$$;
REVOKE ALL ON FUNCTION dplms_security_private.live_session() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION dplms_security_private.live_session() TO authenticated;

DROP POLICY IF EXISTS membership_live_session ON public.ai_security_memberships;
CREATE POLICY membership_live_session ON public.ai_security_memberships
AS RESTRICTIVE FOR SELECT TO authenticated
USING ((SELECT dplms_security_private.live_session()));
DROP POLICY IF EXISTS audit_live_session ON public.security_audit_events;
CREATE POLICY audit_live_session ON public.security_audit_events
AS RESTRICTIVE FOR SELECT TO authenticated
USING ((SELECT dplms_security_private.live_session()));

-- A public bucket can bypass object SELECT policies. Do not deploy with public reads.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM storage.buckets WHERE id = 'security-private' AND public IS FALSE)
  THEN RAISE EXCEPTION 'Verify private bucket first';
  END IF;
END;
$$;
DROP POLICY IF EXISTS security_files_server_only ON storage.objects;
CREATE POLICY security_files_server_only ON storage.objects
AS RESTRICTIVE FOR ALL TO anon, authenticated
USING (bucket_id <> 'security-private')
WITH CHECK (bucket_id <> 'security-private');

COMMIT;
