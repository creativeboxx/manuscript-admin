-- ==============================================================================
-- Manuscript Admin — Staging Submissions Moderation Workflow
-- Migration: 20261030_staging_submissions_moderation.sql
-- Environment Target: STAGING ONLY (Supabase project reference: xsykxqeygozpqcsqskhp)
-- ==============================================================================
--
-- CRITICAL ENVIRONMENT NOTICES:
-- 1. STAGING ONLY — DO NOT APPLY TO PRODUCTION:
--    This migration is strictly intended for the staging environment (xsykxqeygozpqcsqskhp)
--    to enable administrative review (approval/rejection) of author submissions.
--    Do NOT run this script against the production database (cofybuofqgyasyyqitwc).
--
-- 2. PREREQUISITES:
--    - 20261024_submissions_security_foundation.sql (created public.submissions).
--    - 20261028_staging_submissions_author_workflow.sql (configured author ingestion RLS).
--
-- 3. SCOPE OF CHANGES:
--    - Preflight 0a: Confirms public.submissions table existence and required columns.
--    - Section 1: Table Privileges:
--        * Grants UPDATE on public.submissions to `authenticated`.
--        * Zero mutation privileges granted to `anon` or `PUBLIC`.
--    - Section 2: Row Level Security Policy:
--        * Drops existing "Administrators can update submissions" policy if present.
--        * Creates "Administrators can update submissions" policy FOR UPDATE TO authenticated.
--        * USING: Restricts update selection strictly to verified administrators via `app_metadata`.
--        * WITH CHECK: Enforces admin claim, restricts new review_status to ('approved', 'rejected'),
--          mandates reviewed_by and reviewed_at, and enforces mandatory review_notes on rejection.
--    - Authors cannot update their own submissions (USING evaluates to false for non-admins).
--    - Client-controlled user_metadata is strictly ignored.
--    - Section 3: Rollback reference script for staging reversion.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. Preflight Verification
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  -- 0a. Verify public.submissions table existence
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'submissions'
  ) THEN
    RAISE EXCEPTION 'Preflight Audit Halted: Table public.submissions does not exist. Please apply 20261024_submissions_security_foundation.sql and 20261028_staging_submissions_author_workflow.sql first.';
  END IF;

  -- 0b. Verify required review columns exist
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'submissions' AND column_name = 'review_status'
  ) OR NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'submissions' AND column_name = 'review_notes'
  ) OR NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'submissions' AND column_name = 'reviewed_by'
  ) OR NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'submissions' AND column_name = 'reviewed_at'
  ) THEN
    RAISE EXCEPTION 'Preflight Audit Halted: Required review columns are missing from public.submissions.';
  END IF;

  -- 0c. Verify RLS is enabled on public.submissions
  IF NOT EXISTS (
    SELECT 1
    FROM pg_tables
    WHERE schemaname = 'public'
      AND tablename = 'submissions'
      AND rowsecurity = true
  ) THEN
    RAISE EXCEPTION 'Preflight Audit Halted: Row Level Security is not active on public.submissions.';
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. Table Privileges (Grant UPDATE to authenticated)
-- ------------------------------------------------------------------------------
-- Ensure public and anon have zero mutation privileges
REVOKE ALL ON public.submissions FROM PUBLIC;
REVOKE ALL ON public.submissions FROM anon;

-- Grant least-privilege table access: SELECT, INSERT (from author workflow), and UPDATE (for moderation)
-- Note: Row Level Security ensures only administrators can execute UPDATE statements.
GRANT UPDATE ON public.submissions TO authenticated;

-- ------------------------------------------------------------------------------
-- 2. Row Level Security Policy (Administrator Moderation)
-- ------------------------------------------------------------------------------
-- Drop existing policy idempotently
DROP POLICY IF EXISTS "Administrators can update submissions" ON public.submissions;

-- Create hardened administrator UPDATE policy
-- 1. USING: Evaluated on the existing row. Only authenticated users with trusted admin
--    claims in app_metadata can select rows for modification. Non-admin authors
--    evaluate to false and cannot update any submission (including their own).
-- 2. WITH CHECK: Evaluated on the updated row. Verifies:
--    a) The updater is a verified administrator (app_metadata).
--    b) The new review_status must be either 'approved' or 'rejected'.
--    c) reviewed_by and reviewed_at must be populated.
--    d) When rejected, review_notes must not be null or empty.
CREATE POLICY "Administrators can update submissions"
ON public.submissions FOR UPDATE
TO authenticated
USING (
  ((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = 'admin'::text
  OR ((auth.jwt() -> 'app_metadata'::text) ->> 'is_admin'::text) = 'true'::text
  OR lower(coalesce((auth.jwt() -> 'app_metadata'::text) ->> 'user_role'::text, '')) = 'admin'::text
)
WITH CHECK (
  (
    ((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = 'admin'::text
    OR ((auth.jwt() -> 'app_metadata'::text) ->> 'is_admin'::text) = 'true'::text
    OR lower(coalesce((auth.jwt() -> 'app_metadata'::text) ->> 'user_role'::text, '')) = 'admin'::text
  )
  AND review_status IN ('approved', 'rejected')
  AND reviewed_by IS NOT NULL
  AND reviewed_at IS NOT NULL
  AND (
    review_status = 'approved'
    OR (
      review_status = 'rejected'
      AND review_notes IS NOT NULL
      AND length(trim(review_notes)) > 0
    )
  )
);

-- ------------------------------------------------------------------------------
-- 3. Rollback Reference Script (For Staging Environment Reversion)
-- ------------------------------------------------------------------------------
/*
-- To revert moderation capabilities in Staging (xsykxqeygozpqcsqskhp):
DROP POLICY IF EXISTS "Administrators can update submissions" ON public.submissions;
REVOKE UPDATE ON public.submissions FROM authenticated;
*/

