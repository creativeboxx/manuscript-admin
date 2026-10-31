-- ==============================================================================
-- Manuscript Admin — Staging Submissions Setup (Read-Only Queue Foundation)
-- Migration: 20261024_submissions_security_foundation.sql
-- Environment Target: STAGING ONLY (Supabase project reference: xsykxqeygozpqcsqskhp)
-- ==============================================================================
--
-- CRITICAL ENVIRONMENT NOTICES:
-- 1. STAGING ONLY — DO NOT APPLY TO PRODUCTION:
--    This migration is strictly intended for a fresh staging environment
--    to support local verification of the read-only Submissions Queue.
--    Do NOT run this script against the production database (cofybuofqgyasyyqitwc).
--
-- 2. FRESH STAGING DATABASE REQUIREMENT:
--    This migration checks whether public.submissions already exists. If the
--    table exists, it will abort with an explicit error to prevent silent
--    divergence or schema assumptions. Do not drop existing tables manually
--    without an explicit backup plan.
--
-- 3. PRODUCTION FOREIGN KEY COMPATIBILITY:
--    Matches production foreign key relationships:
--      - user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE
--      - reviewed_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL
--
-- 4. EXPLICIT PRIVILEGES (LEAST PRIVILEGE):
--    All table privileges are explicitly revoked from PUBLIC, anon, and
--    authenticated first. Only SELECT is granted to authenticated users.
--    No INSERT, UPDATE, or DELETE privileges are granted.
--    No moderation mutation actions (approve/reject) are enabled in Phase 2.
--
-- 5. EXTERNAL INGESTION NOT VALIDATED:
--    The author submission ingestion client is external to Manuscript Admin and
--    the Android reader app. This migration intentionally creates no author
--    upload policies, no client INSERT grants, and no storage.objects policies.
--    Test submissions must be inserted using the staging test-data plan below.
--
-- 6. STORAGE ASSETS INACCESSIBLE IN THIS PHASE:
--    No storage buckets or storage RLS policies are created in this migration.
--    Submission assets remain private and inaccessible until author uploader
--    conventions and cover storage locations are verified.
--
-- 7. PERMISSIVE POLICY COMBINATIONS (OR SEMANTICS):
--    PostgreSQL combines permissive RLS policies using logical OR.
--    This migration assumes a fresh staging database with no pre-existing
--    policies on public.submissions. If broad or insecure policies exist
--    from prior testing, this admin policy will NOT override or neutralize them.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Explicit Fresh Staging Guard & Table Creation
-- ------------------------------------------------------------------------------
-- Abort execution immediately if public.submissions already exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'submissions'
  ) THEN
    RAISE EXCEPTION 'Table public.submissions already exists in this database. Migration halted to avoid overwriting or silently assuming compatibility with existing schema.';
  END IF;
END $$;

-- Create public.submissions with confirmed 13 columns, production foreign keys,
-- and the exact three-status check constraint (pending, approved, rejected)
CREATE TABLE public.submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT,
  author_name TEXT,
  description TEXT,
  original_filename TEXT NOT NULL,
  private_epub_path TEXT NOT NULL,
  private_cover_path TEXT,
  review_status TEXT NOT NULL DEFAULT 'pending',
  review_notes TEXT,
  reviewed_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT submissions_review_status_check CHECK (review_status IN ('pending', 'approved', 'rejected'))
);

-- ------------------------------------------------------------------------------
-- 2. Table-level Privileges (Explicit Revoke & Least Privilege Grant)
-- ------------------------------------------------------------------------------
-- Explicitly revoke all privileges from PUBLIC, anon, and authenticated first
REVOKE ALL ON public.submissions FROM PUBLIC;
REVOKE ALL ON public.submissions FROM anon;
REVOKE ALL ON public.submissions FROM authenticated;

-- Grant SELECT only to authenticated users (admin verification handled by RLS)
-- No INSERT, UPDATE, or DELETE privileges are granted
GRANT SELECT ON public.submissions TO authenticated;

-- ------------------------------------------------------------------------------
-- 3. Row Level Security (RLS) Policy
-- ------------------------------------------------------------------------------
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Administrators can select submissions" ON public.submissions;

-- Enforces server-controlled app_metadata claims matching src/lib/auth/admin.ts:
-- 1. app_metadata.role = 'admin' (case-insensitive)
-- 2. app_metadata.user_role = 'admin' (case-insensitive)
-- 3. app_metadata.is_admin = 'true'
-- Client-editable user_metadata is strictly NEVER trusted.
CREATE POLICY "Administrators can select submissions"
ON public.submissions FOR SELECT
TO authenticated
USING (
  lower(auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  OR lower(auth.jwt() -> 'app_metadata' ->> 'user_role') = 'admin'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
);

-- ==============================================================================
-- 4. Staging Test-Data Plan (Run via Staging SQL Editor)
-- ==============================================================================
-- Because user_id references auth.users(id), inserting records with fabricated
-- non-existent user UUIDs will trigger foreign key constraint violations (code 23503).
--
-- CRITICAL REQUIREMENT:
-- You MUST replace '<STAGING_USER_UUID_1>' and '<STAGING_USER_UUID_2>' with real
-- user UUIDs queried from staging auth.users before executing this seed script.
-- DO NOT run this script with unreplaced placeholder strings.
-- NEVER use production user UUIDs, production emails, or production credentials in staging.
--
-- Choose ONE of the two approaches below:
--
-- ------------------------------------------------------------------------------
-- APPROACH A (Preferred): Use Existing Staging Auth Users
-- ------------------------------------------------------------------------------
-- Step A1: Query staging auth.users to find existing staging user IDs:
--   SELECT id, email FROM auth.users LIMIT 2;
--
-- Step A2: Substitute the retrieved staging UUIDs into the placeholders below:
--   - Replace '<STAGING_USER_UUID_1>' with the first staging user's UUID.
--   - Replace '<STAGING_USER_UUID_2>' with the second staging user's UUID.
--   (reviewed_by is kept NULL to avoid requiring an additional admin user FK)
--
-- INSERT INTO public.submissions (
--   id,
--   user_id,
--   title,
--   author_name,
--   description,
--   original_filename,
--   private_epub_path,
--   private_cover_path,
--   review_status,
--   review_notes,
--   reviewed_by,
--   reviewed_at,
--   created_at
-- ) VALUES
--   -- 1. Pending submission with full synthetic metadata
--   (
--     '11111111-1111-4111-a111-111111111111',
--     '<STAGING_USER_UUID_1>',
--     '[SYNTHETIC TEST] The Odyssey of Dreams',
--     'Eleanor Vance',
--     'Synthetic manuscript record for read-only queue testing.',
--     'synthetic-odyssey-of-dreams.epub',
--     '<STAGING_USER_UUID_1>/synthetic-odyssey.epub',
--     '<STAGING_USER_UUID_1>/synthetic-cover.jpg',
--     'pending',
--     NULL,
--     NULL,
--     NULL,
--     now() - interval '2 hours'
--   ),
--   -- 2. Approved submission with review timestamp (reviewed_by NULL)
--   (
--     '22222222-2222-4222-a222-222222222222',
--     '<STAGING_USER_UUID_1>',
--     '[SYNTHETIC TEST] Chronicles of Eldoria',
--     'Arthur Pendelton',
--     'Synthetic approved manuscript with review notes.',
--     'synthetic-eldoria-chronicles.epub',
--     '<STAGING_USER_UUID_1>/synthetic-eldoria.epub',
--     NULL,
--     'approved',
--     'Synthetic review: Formatting and metadata verified for test approval.',
--     NULL,
--     now() - interval '1 day',
--     now() - interval '3 days'
--   ),
--   -- 3. Rejected submission with review notes (reviewed_by NULL)
--   (
--     '33333333-3333-4333-a333-333333333333',
--     '<STAGING_USER_UUID_2>',
--     '[SYNTHETIC TEST] Fragmented Realities',
--     'Siddharth Roy',
--     'Synthetic rejected manuscript record.',
--     'synthetic-fragmented.epub',
--     '<STAGING_USER_UUID_2>/synthetic-fragmented.epub',
--     NULL,
--     'rejected',
--     'Synthetic review: Rejected due to test formatting constraints.',
--     NULL,
--     now() - interval '4 hours',
--     now() - interval '5 days'
--   ),
--   -- 4. Edge-case submission: NULL title, author, and description (verifies UI fallbacks)
--   (
--     '44444444-4444-4444-a444-444444444444',
--     '<STAGING_USER_UUID_2>',
--     NULL,
--     NULL,
--     NULL,
--     'synthetic-untitled-draft.epub',
--     '<STAGING_USER_UUID_2>/synthetic-untitled.epub',
--     NULL,
--     'pending',
--     NULL,
--     NULL,
--     NULL,
--     now() - interval '15 minutes'
--   );
--
-- ------------------------------------------------------------------------------
-- APPROACH B: Create Staging Test Users First (If staging has 0 users)
-- ------------------------------------------------------------------------------
-- WARNING: Never use production user IDs or production credentials in staging!
-- If staging's auth.users table is currently empty:
-- 1. In Supabase Dashboard (Staging project xsykxqeygozpqcsqskhp):
--    Go to Authentication -> Users -> "Add User" -> "Create user".
--    Create two disposable test accounts:
--      - staging-author1@example.com (Password: disposable test secret)
--      - staging-author2@example.com (Password: disposable test secret)
-- 2. Once created, query their generated UUIDs:
--      SELECT id, email FROM auth.users WHERE email LIKE 'staging-author%@example.com';
-- 3. Substitute those staging UUIDs into '<STAGING_USER_UUID_1>' and
--    '<STAGING_USER_UUID_2>' in Approach A above.
--
-- ------------------------------------------------------------------------------
-- Targeted Cleanup Plan (Delete only synthetic test records)
-- ------------------------------------------------------------------------------
-- Run this query to cleanly remove only the synthetic test records by primary key:
--
-- DELETE FROM public.submissions
-- WHERE id IN (
--   '11111111-1111-4111-a111-111111111111',
--   '22222222-2222-4222-a222-222222222222',
--   '33333333-3333-4333-a333-333333333333',
--   '44444444-4444-4444-a444-444444444444'
-- );

-- ==============================================================================
-- 5. Staging Rollback Plan (STAGING ONLY — DO NOT RUN IN PRODUCTION)
-- ==============================================================================
-- WARNING: This rollback drops public.submissions and all associated policies in staging.
-- Verify that you are connected to STAGING (project xsykxqeygozpqcsqskhp) before executing.
-- DO NOT EXECUTE IN PRODUCTION (cofybuofqgyasyyqitwc).
--
-- DROP POLICY IF EXISTS "Administrators can select submissions" ON public.submissions;
-- REVOKE ALL ON public.submissions FROM authenticated;
-- REVOKE ALL ON public.submissions FROM anon;
-- REVOKE ALL ON public.submissions FROM PUBLIC;
-- DROP TABLE IF EXISTS public.submissions CASCADE;

-- ==============================================================================
-- 6. Verification Queries (Run in Staging SQL Editor after applying)
-- ==============================================================================
-- A) Check table existence and 13 columns:
-- SELECT column_name, data_type, is_nullable, column_default
-- FROM information_schema.columns
-- WHERE table_schema = 'public' AND table_name = 'submissions'
-- ORDER BY ordinal_position;
--
-- B) Check foreign key constraints:
-- SELECT
--   tc.constraint_name,
--   kcu.column_name,
--   ccu.table_schema AS foreign_table_schema,
--   ccu.table_name AS foreign_table_name,
--   ccu.column_name AS foreign_column_name,
--   rc.delete_rule
-- FROM information_schema.table_constraints AS tc
-- JOIN information_schema.key_column_usage AS kcu
--   ON tc.constraint_name = kcu.constraint_name
-- JOIN information_schema.referential_constraints AS rc
--   ON tc.constraint_name = rc.constraint_name
-- JOIN information_schema.constraint_column_usage AS ccu
--   ON ccu.constraint_name = tc.constraint_name
-- WHERE tc.constraint_type = 'FOREIGN KEY'
--   AND tc.table_schema = 'public'
--   AND tc.table_name = 'submissions';
--
-- C) Check review_status check constraint:
-- SELECT c.conname, pg_get_constraintdef(c.oid)
-- FROM pg_constraint c
-- JOIN pg_class t ON c.conrelid = t.oid
-- JOIN pg_namespace n ON t.relnamespace = n.oid
-- WHERE n.nspname = 'public'
--   AND t.relname = 'submissions'
--   AND c.conname = 'submissions_review_status_check';
--
-- D) Check table grants (SELECT only for authenticated, none for anon or PUBLIC):
-- SELECT grantee, privilege_type
-- FROM information_schema.role_table_grants
-- WHERE table_schema = 'public' AND table_name = 'submissions';
--
-- E) Check RLS status and policies:
-- SELECT tablename, rowsecurity
-- FROM pg_tables
-- WHERE schemaname = 'public' AND tablename = 'submissions';
--
-- SELECT policyname, cmd, roles, qual
-- FROM pg_policies
-- WHERE schemaname = 'public' AND tablename = 'submissions';
