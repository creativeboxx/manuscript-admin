-- ==============================================================================
-- Manuscript Admin — Staging Submissions Author Ingestion Workflow
-- Migration: 20261028_staging_submissions_author_workflow.sql
-- Environment Target: STAGING ONLY (Supabase project reference: xsykxqeygozpqcsqskhp)
-- ==============================================================================
--
-- CRITICAL ENVIRONMENT NOTICES:
-- 1. STAGING ONLY — DO NOT APPLY TO PRODUCTION:
--    This migration is strictly intended for the staging environment (xsykxqeygozpqcsqskhp)
--    to unblock the Android author EPUB submission workflow.
--    Do NOT run this script against the production database (cofybuofqgyasyyqitwc).
--
-- 2. PREREQUISITE:
--    Assumes 20261024_submissions_security_foundation.sql has been applied, so that
--    public.submissions exists with its verified 13-column schema.
--
-- 3. SCOPE OF CHANGES:
--    - Preflight 0a: Confirms public.submissions table existence.
--    - Preflight 0b: Audits public.submissions for unexpected permissive policies.
--    - Preflight 0c: Audits storage.objects for broad or conflicting storage policies.
--    - Preflight 0d: Validates existing bucket settings before update (50 MiB proposed max).
--    - Section 1: Configures private storage bucket 'submission-epubs' (50 MiB, EPUB/images).
--    - Section 2: Grants author storage RLS (upload, read, delete own UUID folder) and admin read.
--    - Section 3: Grants least-privilege INSERT to authenticated on public.submissions.
--    - Section 4: Grants author RLS to insert own pending submissions and read own submissions.
--    - Section 4: Preserves existing admin queue SELECT policy.
--    - Section 5: Rollback reference script (routine grant reversion vs destructive bucket drop).
--    - Strictly NO UPDATE or moderation mutation privileges granted in this migration.
--    - Migration is completely isolated from verification tests.
--    - Completely idempotent and safe to rerun.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. Preflight Audit: Prerequisites, Conflicting Policies & Bucket Settings
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_unexpected_table_policy RECORD;
  v_unexpected_storage_policy RECORD;
  v_existing_bucket RECORD;
BEGIN
  -- 0a. Verify prerequisite table existence
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'submissions'
  ) THEN
    RAISE EXCEPTION 'Preflight Audit Halted: Table public.submissions does not exist. Please apply 20261024_submissions_security_foundation.sql before running this migration.';
  END IF;

  -- 0b. Audit public.submissions policies for unexpected permissive rules
  -- PostgreSQL evaluates permissive policies using logical OR. If an unknown policy
  -- exists from prior ad-hoc testing, it could broaden access beyond author/admin rules.
  -- Recognized safe policies:
  -- - "Administrators can select submissions"
  -- - "Authors can insert own pending submissions"
  -- - "Authors can select own submissions"
  FOR v_unexpected_table_policy IN
    SELECT policyname, cmd, roles, qual, with_check
    FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'submissions'
      AND policyname NOT IN (
        'Administrators can select submissions',
        'Authors can insert own pending submissions',
        'Authors can select own submissions'
      )
  LOOP
    RAISE EXCEPTION 'Preflight Audit Halted: Found unexpected policy "%" on public.submissions (action: %, roles: %). Permissive policies combine via logical OR; an unknown policy could broaden access. Please review and drop it before applying.',
      v_unexpected_table_policy.policyname, v_unexpected_table_policy.cmd, v_unexpected_table_policy.roles;
  END LOOP;

  -- 0c. Audit storage.objects: Verify RLS is enabled and audit for conflicting policies
  -- In Supabase, storage.objects is owned by supabase_storage_admin with RLS enabled by default.
  -- Non-owner roles (including postgres) cannot execute ALTER TABLE on storage.objects,
  -- so we verify rowsecurity = true via pg_tables rather than attempting ALTER TABLE.
  IF NOT EXISTS (
    SELECT 1
    FROM pg_tables
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND rowsecurity = true
  ) THEN
    RAISE EXCEPTION 'Preflight Storage Audit Halted: Row Level Security is unexpectedly not enabled on storage.objects. Supabase manages this table; please inspect storage configuration.';
  END IF;

  -- Audit storage.objects policies for broad or conflicting submission-epubs access
  -- Identifies:
  -- 1. Any policy explicitly targeting 'submission-epubs' that is NOT one of our 4 safe policies.
  -- 2. Any broad/permissive policy that lacks bucket_id filtering entirely (wildcard storage access).
  FOR v_unexpected_storage_policy IN
    SELECT policyname, cmd, roles, qual, with_check
    FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND NOT (roles @> '{service_role}')
      AND (
        (
          (qual ILIKE '%submission-epubs%' OR with_check ILIKE '%submission-epubs%')
          AND policyname NOT IN (
            'Authors can upload own submission assets',
            'Authors can read own submission assets',
            'Authors can delete own submission assets',
            'Administrators can read all submission assets'
          )
        )
        OR
        (
          coalesce(qual, '') NOT ILIKE '%bucket_id%'
          AND coalesce(with_check, '') NOT ILIKE '%bucket_id%'
        )
      )
  LOOP
    RAISE EXCEPTION 'Preflight Storage Audit Halted: Found potentially conflicting or broad policy "%" on storage.objects (action: %, roles: %). This policy lacks bucket isolation or affects submission-epubs. Review and resolve before applying this migration.',
      v_unexpected_storage_policy.policyname, v_unexpected_storage_policy.cmd, v_unexpected_storage_policy.roles;
  END LOOP;

  -- 0d. Validate existing 'submission-epubs' bucket configuration if it already exists
  SELECT * INTO v_existing_bucket
  FROM storage.buckets
  WHERE id = 'submission-epubs';

  IF FOUND THEN
    -- Check 1: File size limit must not be silently altered if a different limit exists.
    -- The proposed maximum upload size is exactly 50 MiB (52428800 bytes).
    -- If an existing limit is stricter (< 50 MiB), halt rather than silently raising it.
    IF v_existing_bucket.file_size_limit IS NOT NULL AND v_existing_bucket.file_size_limit < 52428800 THEN
      RAISE EXCEPTION 'Preflight Bucket Audit Halted: Existing bucket "submission-epubs" has a stricter file_size_limit = % bytes (% MB). The proposed maximum upload size is 50 MiB (52428800 bytes). To avoid silently raising an existing security restriction or rejecting valid 50 MiB manuscripts, migration halts. Review and adjust explicitly if 50 MiB is approved.',
        v_existing_bucket.file_size_limit, (v_existing_bucket.file_size_limit / 1048576);
    END IF;

    -- If an existing limit is looser (> 50 MiB), halt rather than silently lowering it.
    IF v_existing_bucket.file_size_limit IS NOT NULL AND v_existing_bucket.file_size_limit > 52428800 THEN
      RAISE EXCEPTION 'Preflight Bucket Audit Halted: Existing bucket "submission-epubs" has file_size_limit = % bytes (% MB), which exceeds the proposed 50 MiB (52428800 bytes) maximum. To avoid silently lowering an existing configuration without operator review, migration halts. Review and adjust explicitly.',
        v_existing_bucket.file_size_limit, (v_existing_bucket.file_size_limit / 1048576);
    END IF;

    -- Check 2: MIME type restrictions must not exclude EPUBs or covers
    IF v_existing_bucket.allowed_mime_types IS NOT NULL AND cardinality(v_existing_bucket.allowed_mime_types) > 0 THEN
      IF NOT (
        'application/epub+zip' = ANY(v_existing_bucket.allowed_mime_types)
        OR 'application/zip' = ANY(v_existing_bucket.allowed_mime_types)
      ) THEN
        RAISE EXCEPTION 'Preflight Bucket Audit Halted: Existing bucket "submission-epubs" allowed_mime_types (%) does not include "application/epub+zip". EPUB manuscript uploads would be rejected. Please resolve manually.',
          v_existing_bucket.allowed_mime_types;
      END IF;

      IF NOT (
        'image/jpeg' = ANY(v_existing_bucket.allowed_mime_types)
        OR 'image/*' = ANY(v_existing_bucket.allowed_mime_types)
      ) THEN
        RAISE EXCEPTION 'Preflight Bucket Audit Halted: Existing bucket "submission-epubs" allowed_mime_types (%) does not include "image/jpeg". Cover image uploads would be rejected. Please resolve manually.',
          v_existing_bucket.allowed_mime_types;
      END IF;
    END IF;

    -- Check 3: Bucket must not be publicly readable
    IF v_existing_bucket.public = true THEN
      RAISE EXCEPTION 'Preflight Bucket Audit Halted: Existing bucket "submission-epubs" is currently public (public = true). Author submission assets must remain strictly private. Please review and secure the bucket before proceeding.';
    END IF;
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. Storage: Private 'submission-epubs' Bucket Configuration
-- ------------------------------------------------------------------------------
-- Safely creates or updates the private submission-epubs bucket:
-- - Private (public = false)
-- - Proposed maximum upload size: 50 MiB (52,428,800 bytes)
-- - Allowed MIME types: EPUB archives and common image formats for covers
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'submission-epubs',
  'submission-epubs',
  false,
  52428800, -- 50 MiB (52,428,800 bytes) proposed maximum upload size
  ARRAY['application/epub+zip', 'application/zip', 'image/jpeg', 'image/png', 'image/webp']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = COALESCE(storage.buckets.file_size_limit, 52428800),
  allowed_mime_types = COALESCE(
    NULLIF(storage.buckets.allowed_mime_types, '{}'::text[]),
    ARRAY['application/epub+zip', 'application/zip', 'image/jpeg', 'image/png', 'image/webp']::text[]
  );

-- ------------------------------------------------------------------------------
-- 2. Storage Policies on storage.objects for 'submission-epubs'
-- ------------------------------------------------------------------------------
-- NOTE: In Supabase, storage.objects is owned by supabase_storage_admin with RLS
-- enabled by default. Non-owner roles (including postgres) cannot execute ALTER TABLE
-- (attempting ALTER TABLE raises 42501 "must be owner of table objects"), but have full
-- delegated permission to manage policies via DROP POLICY and CREATE POLICY.
-- RLS activation is asserted via pg_tables in Preflight 0c above.

-- Clean up existing submission-epubs storage policies for idempotence
DROP POLICY IF EXISTS "Authors can upload own submission assets" ON storage.objects;
DROP POLICY IF EXISTS "Authors can read own submission assets" ON storage.objects;
DROP POLICY IF EXISTS "Authors can delete own submission assets" ON storage.objects;
DROP POLICY IF EXISTS "Administrators can read all submission assets" ON storage.objects;

-- 2a. Authors: Upload files strictly within their own user UUID root folder (<user_id>/...)
CREATE POLICY "Authors can upload own submission assets"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'submission-epubs'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- 2b. Authors: Read files strictly within their own user UUID root folder
CREATE POLICY "Authors can read own submission assets"
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'submission-epubs'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- 2c. Authors: Delete files strictly within their own user UUID root folder
--     (Required for Android atomic rollback when submission row insert fails)
CREATE POLICY "Authors can delete own submission assets"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'submission-epubs'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- 2d. Administrators: Read all assets in submission-epubs
--     Enforces server-controlled app_metadata claims matching src/lib/auth/admin.ts
CREATE POLICY "Administrators can read all submission assets"
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'submission-epubs'
  AND (
    lower(auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR lower(auth.jwt() -> 'app_metadata' ->> 'user_role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
  )
);

-- ------------------------------------------------------------------------------
-- 3. Table Grants on public.submissions (Least Privilege)
-- ------------------------------------------------------------------------------
-- Ensure anon and PUBLIC have zero access
REVOKE ALL ON public.submissions FROM anon;
REVOKE ALL ON public.submissions FROM PUBLIC;

-- Authenticated users require SELECT (queue inspection for admins, own records for authors)
-- and INSERT (author submission creation). No UPDATE or DELETE is granted.
GRANT SELECT, INSERT ON public.submissions TO authenticated;

-- ------------------------------------------------------------------------------
-- 4. Row Level Security Policies on public.submissions
-- ------------------------------------------------------------------------------
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;

-- Clean up author and moderation policies for idempotence
DROP POLICY IF EXISTS "Authors can insert own pending submissions" ON public.submissions;
DROP POLICY IF EXISTS "Authors can select own submissions" ON public.submissions;
DROP POLICY IF EXISTS "Administrators can select submissions" ON public.submissions;
DROP POLICY IF EXISTS "Administrators can update submissions" ON public.submissions;
DROP POLICY IF EXISTS "Authors can update own submissions" ON public.submissions;
DROP POLICY IF EXISTS "Authors can delete own submissions" ON public.submissions;

-- 4a. Authors: Insert only their own pending submission
--     Security rules:
--     - user_id must match authenticated caller's auth.uid()
--     - review_status must strictly be 'pending'
--     - reviewed_by, reviewed_at, and review_notes must be unset (NULL)
--     - private_epub_path must be scoped to the author's user UUID (<user_id>/...)
--     - private_cover_path (if present) must be scoped to the author's user UUID
CREATE POLICY "Authors can insert own pending submissions"
ON public.submissions FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() = user_id
  AND review_status = 'pending'
  AND reviewed_by IS NULL
  AND reviewed_at IS NULL
  AND review_notes IS NULL
  AND private_epub_path LIKE (auth.uid()::text || '/%')
  AND (private_cover_path IS NULL OR private_cover_path LIKE (auth.uid()::text || '/%'))
);

-- 4b. Authors: Select only their own submissions
CREATE POLICY "Authors can select own submissions"
ON public.submissions FOR SELECT
TO authenticated
USING (
  auth.uid() = user_id
);

-- 4c. Administrators: Select all submissions (preserves existing admin queue functionality)
--     PostgreSQL combines SELECT policies with logical OR, so admins can read all rows
--     while authors read only their own.
CREATE POLICY "Administrators can select submissions"
ON public.submissions FOR SELECT
TO authenticated
USING (
  lower(auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  OR lower(auth.jwt() -> 'app_metadata' ->> 'user_role') = 'admin'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
);

-- ==============================================================================
-- 5. Rollback Script (STAGING ONLY — Routine Policy Reversion vs Decommissioning)
-- ==============================================================================
-- Routine rollback safely reverts staging to the Phase 2 read-only foundation
-- without deleting the bucket or destroying stored assets:
--
-- DROP POLICY IF EXISTS "Authors can insert own pending submissions" ON public.submissions;
-- DROP POLICY IF EXISTS "Authors can select own submissions" ON public.submissions;
-- REVOKE INSERT ON public.submissions FROM authenticated;
--
-- DROP POLICY IF EXISTS "Authors can upload own submission assets" ON storage.objects;
-- DROP POLICY IF EXISTS "Authors can read own submission assets" ON storage.objects;
-- DROP POLICY IF EXISTS "Authors can delete own submission assets" ON storage.objects;
-- DROP POLICY IF EXISTS "Administrators can read all submission assets" ON storage.objects;
--
-- ------------------------------------------------------------------------------
-- DESTRUCTIVE BUCKET DECOMMISSIONING (Separately Reviewed):
-- Do NOT execute as part of routine rollback. Execute ONLY if permanently removing
-- the submission pipeline AND after confirming the bucket contains zero objects:
--
-- DO $$
-- BEGIN
--   IF EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'submission-epubs') THEN
--     RAISE EXCEPTION 'Cannot delete bucket "submission-epubs": bucket is not empty. Remove all objects first.';
--   END IF;
--   DELETE FROM storage.buckets WHERE id = 'submission-epubs';
-- END $$;
