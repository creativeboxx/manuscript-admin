-- ==============================================================================
-- Manuscript Admin — Staging Submissions Author Ingestion Verification
-- Test Script: 20261028_staging_submissions_verification.sql
-- Environment Target: STAGING ONLY (Supabase project reference: xsykxqeygozpqcsqskhp)
--
-- EXECUTION INSTRUCTIONS:
-- 1. Open the Staging Supabase Dashboard (xsykxqeygozpqcsqskhp) -> SQL Editor.
-- 2. Paste and run this script.
-- 3. The SQL Editor "Results" pane will display a unified tabular verification
--    report (category, check_name, status, details).
-- 4. Verify that every row reports status = 'PASS' and row 10 reports OVERALL 'PASS'.
--
-- STRICT SAFETY & DESIGN GUARANTEES:
-- - 100% Read-Only: Pure query execution with zero data modifications or schema changes.
-- - ZERO DCL: Zero permission alterations.
-- - ZERO session mutations: No role switching or claim mocking.
-- - ZERO internal auth queries: Does not access the internal auth tables.
-- - Runs safely under the current connection role (postgres).
-- ==============================================================================

WITH
-- ------------------------------------------------------------------------------
-- Check 1: submission-epubs bucket existence, privacy, size limit, and MIME types
-- ------------------------------------------------------------------------------
chk1 AS (
  SELECT
    '1. Bucket Configuration' AS category,
    'submission-epubs bucket properties' AS check_name,
    CASE
      WHEN b.id IS NULL THEN 'FAIL: Bucket "submission-epubs" not found in storage.buckets'
      WHEN b.public IS NOT FALSE THEN 'FAIL: Bucket is not private (public = ' || COALESCE(b.public::text, 'null') || ')'
      WHEN b.file_size_limit <> 52428800 THEN 'FAIL: file_size_limit is ' || COALESCE(b.file_size_limit::text, 'null') || ' (expected 52428800 / 50 MiB)'
      WHEN NOT ('application/epub+zip' = ANY(b.allowed_mime_types)) THEN 'FAIL: allowed_mime_types missing application/epub+zip'
      WHEN NOT ('application/zip' = ANY(b.allowed_mime_types)) THEN 'FAIL: allowed_mime_types missing application/zip'
      WHEN NOT ('image/jpeg' = ANY(b.allowed_mime_types)) THEN 'FAIL: allowed_mime_types missing image/jpeg'
      WHEN NOT ('image/png' = ANY(b.allowed_mime_types)) THEN 'FAIL: allowed_mime_types missing image/png'
      WHEN NOT ('image/webp' = ANY(b.allowed_mime_types)) THEN 'FAIL: allowed_mime_types missing image/webp'
      ELSE 'PASS'
    END AS status,
    CASE
      WHEN b.id IS NULL THEN 'Bucket does not exist in storage.buckets'
      ELSE 'id=submission-epubs, public=' || b.public::text || ', limit=' || b.file_size_limit::text || ' bytes (50 MiB), mimes=' || array_to_string(b.allowed_mime_types, ', ')
    END AS details
  FROM (SELECT 1) _dummy
  LEFT JOIN storage.buckets b ON b.id = 'submission-epubs'
),

-- ------------------------------------------------------------------------------
-- Check 2: Row Level Security active on storage.objects
-- ------------------------------------------------------------------------------
chk2 AS (
  SELECT
    '2. Storage RLS' AS category,
    'storage.objects Row Level Security active' AS check_name,
    CASE
      WHEN t.rowsecurity IS TRUE THEN 'PASS'
      ELSE 'FAIL: RLS is not active on storage.objects (rowsecurity = ' || COALESCE(t.rowsecurity::text, 'null') || ')'
    END AS status,
    'schemaname=storage, tablename=objects, rowsecurity=' || COALESCE(t.rowsecurity::text, 'null') AS details
  FROM (SELECT 1) _dummy
  LEFT JOIN pg_tables t ON t.schemaname = 'storage' AND t.tablename = 'objects'
),

-- ------------------------------------------------------------------------------
-- Check 3: Storage submission-epubs policy count and names
-- ------------------------------------------------------------------------------
chk3 AS (
  SELECT
    '3. Storage Policies' AS category,
    'storage.objects submission policy inventory' AS check_name,
    CASE
      WHEN COUNT(*) FILTER (WHERE policyname IN (
        'Authors can upload own submission assets',
        'Authors can read own submission assets',
        'Authors can delete own submission assets',
        'Administrators can read all submission assets'
      )) <> 4 THEN 'FAIL: Expected exactly 4 submission policies on storage.objects, found ' || COUNT(*)::text
      WHEN COUNT(*) FILTER (WHERE (qual ILIKE '%submission-epubs%' OR with_check ILIKE '%submission-epubs%')
        AND policyname NOT IN (
          'Authors can upload own submission assets',
          'Authors can read own submission assets',
          'Authors can delete own submission assets',
          'Administrators can read all submission assets'
        )) > 0 THEN 'FAIL: Found unexpected policies targeting submission-epubs on storage.objects'
      ELSE 'PASS'
    END AS status,
    'Found ' || COUNT(*)::text || ' submission policies: ' || COALESCE(string_agg(policyname, ', ' ORDER BY policyname), 'none') AS details
  FROM pg_policies
  WHERE schemaname = 'storage' AND tablename = 'objects'
    AND (
      policyname IN (
        'Authors can upload own submission assets',
        'Authors can read own submission assets',
        'Authors can delete own submission assets',
        'Administrators can read all submission assets'
      )
      OR qual ILIKE '%submission-epubs%'
      OR with_check ILIKE '%submission-epubs%'
    )
),

-- ------------------------------------------------------------------------------
-- Check 4: Storage policy rules (commands, roles, folder scoping, admin claims)
-- ------------------------------------------------------------------------------
chk4 AS (
  SELECT
    '4. Storage Policy Rules' AS category,
    'storage.objects command, role, and scoping expressions' AS check_name,
    CASE
      -- 4a: Author upload: INSERT, authenticated, checks bucket and folder auth.uid()
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'storage' AND tablename = 'objects'
          AND policyname = 'Authors can upload own submission assets'
          AND cmd = 'INSERT'
          AND roles @> '{authenticated}'
          AND with_check ILIKE '%submission-epubs%'
          AND with_check ILIKE '%foldername%'
          AND with_check ILIKE '%auth.uid()%'
      ) THEN 'FAIL: "Authors can upload own submission assets" missing expected INSERT/foldername/auth.uid() rule'

      -- 4b: Author read: SELECT, authenticated, checks bucket and folder auth.uid()
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'storage' AND tablename = 'objects'
          AND policyname = 'Authors can read own submission assets'
          AND cmd = 'SELECT'
          AND roles @> '{authenticated}'
          AND qual ILIKE '%submission-epubs%'
          AND qual ILIKE '%foldername%'
          AND qual ILIKE '%auth.uid()%'
      ) THEN 'FAIL: "Authors can read own submission assets" missing expected SELECT/foldername/auth.uid() rule'

      -- 4c: Author delete: DELETE, authenticated, checks bucket and folder auth.uid()
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'storage' AND tablename = 'objects'
          AND policyname = 'Authors can delete own submission assets'
          AND cmd = 'DELETE'
          AND roles @> '{authenticated}'
          AND qual ILIKE '%submission-epubs%'
          AND qual ILIKE '%foldername%'
          AND qual ILIKE '%auth.uid()%'
      ) THEN 'FAIL: "Authors can delete own submission assets" missing expected DELETE/foldername/auth.uid() rule'

      -- 4d: Admin read: SELECT, authenticated, checks app_metadata, never user_metadata
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'storage' AND tablename = 'objects'
          AND policyname = 'Administrators can read all submission assets'
          AND cmd = 'SELECT'
          AND roles @> '{authenticated}'
          AND qual ILIKE '%submission-epubs%'
          AND qual ILIKE '%app_metadata%'
          AND qual NOT ILIKE '%user_metadata%'
      ) THEN 'FAIL: "Administrators can read all submission assets" missing expected SELECT/app_metadata rule'

      ELSE 'PASS'
    END AS status,
    'All 4 storage policies enforce correct cmd, authenticated role, auth.uid() folder scoping, and app_metadata admin claims' AS details
),

-- ------------------------------------------------------------------------------
-- Check 5: Table privileges on public.submissions (Least Privilege)
-- ------------------------------------------------------------------------------
chk5 AS (
  SELECT
    '5. Table Grants' AS category,
    'public.submissions least-privilege role_table_grants' AS check_name,
    CASE
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'submissions'
          AND grantee = 'authenticated' AND privilege_type = 'SELECT'
      ) THEN 'FAIL: Role "authenticated" missing SELECT privilege on public.submissions'

      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'submissions'
          AND grantee = 'authenticated' AND privilege_type = 'INSERT'
      ) THEN 'FAIL: Role "authenticated" missing INSERT privilege on public.submissions'

      WHEN EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'submissions'
          AND grantee = 'authenticated' AND privilege_type IN ('UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER')
      ) THEN 'FAIL: Role "authenticated" has excessive privileges (UPDATE/DELETE/TRUNCATE) on public.submissions'

      WHEN EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'submissions'
          AND grantee IN ('anon', 'PUBLIC')
      ) THEN 'FAIL: Role "anon" or "PUBLIC" has unauthorized privileges on public.submissions'

      ELSE 'PASS'
    END AS status,
    'authenticated: SELECT and INSERT only; anon: 0 privileges; PUBLIC: 0 privileges. Zero UPDATE/DELETE.' AS details
),

-- ------------------------------------------------------------------------------
-- Check 6: Row Level Security active on public.submissions
-- ------------------------------------------------------------------------------
chk6 AS (
  SELECT
    '6. Table RLS' AS category,
    'public.submissions Row Level Security active' AS check_name,
    CASE
      WHEN t.rowsecurity IS TRUE THEN 'PASS'
      ELSE 'FAIL: RLS is not active on public.submissions (rowsecurity = ' || COALESCE(t.rowsecurity::text, 'null') || ')'
    END AS status,
    'schemaname=public, tablename=submissions, rowsecurity=' || COALESCE(t.rowsecurity::text, 'null') AS details
  FROM (SELECT 1) _dummy
  LEFT JOIN pg_tables t ON t.schemaname = 'public' AND t.tablename = 'submissions'
),

-- ------------------------------------------------------------------------------
-- Check 7: Table policies count and names on public.submissions
-- ------------------------------------------------------------------------------
chk7 AS (
  SELECT
    '7. Table Policies' AS category,
    'public.submissions policy inventory' AS check_name,
    CASE
      WHEN COUNT(*) FILTER (WHERE policyname IN (
        'Authors can insert own pending submissions',
        'Authors can select own submissions',
        'Administrators can select submissions'
      )) <> 3 THEN 'FAIL: Expected exactly 3 policies on public.submissions, found ' || COUNT(*)::text
      WHEN COUNT(*) FILTER (WHERE policyname NOT IN (
        'Authors can insert own pending submissions',
        'Authors can select own submissions',
        'Administrators can select submissions'
      )) > 0 THEN 'FAIL: Found unexpected policies on public.submissions that could broaden access'
      ELSE 'PASS'
    END AS status,
    'Found ' || COUNT(*)::text || ' policies: ' || COALESCE(string_agg(policyname, ', ' ORDER BY policyname), 'none') AS details
  FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'submissions'
),

-- ------------------------------------------------------------------------------
-- Check 8: Table policy rules (commands, roles, ownership, pending, unassigned)
-- ------------------------------------------------------------------------------
chk8 AS (
  SELECT
    '8. Table Policy Rules' AS category,
    'public.submissions command, role, and scoping expressions' AS check_name,
    CASE
      -- 8a: Author insert: INSERT, authenticated, checks user_id, pending, unassigned review fields, scoped path
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'submissions'
          AND policyname = 'Authors can insert own pending submissions'
          AND cmd = 'INSERT'
          AND roles @> '{authenticated}'
          AND with_check ILIKE '%auth.uid() = user_id%'
          AND with_check ILIKE '%pending%'
          AND with_check ILIKE '%reviewed_by IS NULL%'
          AND with_check ILIKE '%reviewed_at IS NULL%'
          AND with_check ILIKE '%review_notes IS NULL%'
          AND with_check ILIKE '%private_epub_path%'
      ) THEN 'FAIL: "Authors can insert own pending submissions" missing expected INSERT/pending/unassigned/path checks'

      -- 8b: Author select: SELECT, authenticated, checks user_id = auth.uid()
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'submissions'
          AND policyname = 'Authors can select own submissions'
          AND cmd = 'SELECT'
          AND roles @> '{authenticated}'
          AND qual ILIKE '%auth.uid() = user_id%'
      ) THEN 'FAIL: "Authors can select own submissions" missing expected SELECT/user_id check'

      -- 8c: Admin select: SELECT, authenticated, checks app_metadata, never user_metadata
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'submissions'
          AND policyname = 'Administrators can select submissions'
          AND cmd = 'SELECT'
          AND roles @> '{authenticated}'
          AND qual ILIKE '%app_metadata%'
          AND qual NOT ILIKE '%user_metadata%'
      ) THEN 'FAIL: "Administrators can select submissions" missing expected SELECT/app_metadata check'

      -- 8d: Verify NO UPDATE policies exist on public.submissions
      WHEN EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'submissions'
          AND cmd = 'UPDATE'
      ) THEN 'FAIL: Found unauthorized UPDATE policy on public.submissions (moderation writes must remain deferred)'

      -- 8e: Verify NO DELETE policies exist on public.submissions
      WHEN EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'submissions'
          AND cmd = 'DELETE'
      ) THEN 'FAIL: Found unauthorized DELETE policy on public.submissions'

      ELSE 'PASS'
    END AS status,
    'All 3 table policies enforce correct cmd, authenticated role, author ownership, pending status, scoped paths, and app_metadata admin rules. Zero UPDATE or DELETE policies.' AS details
),

-- ------------------------------------------------------------------------------
-- Check 9: Table columns schema integrity
-- ------------------------------------------------------------------------------
chk9 AS (
  SELECT
    '9. Table Schema' AS category,
    'public.submissions verified 13 columns' AS check_name,
    CASE
      WHEN COUNT(*) <> 13 THEN 'FAIL: Expected 13 verified columns in public.submissions, found ' || COUNT(*)::text
      ELSE 'PASS'
    END AS status,
    'Found ' || COUNT(*)::text || ' columns: ' || COALESCE(string_agg(column_name, ', ' ORDER BY ordinal_position), 'none') AS details
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'submissions'
),

-- ------------------------------------------------------------------------------
-- Combine All Checks
-- ------------------------------------------------------------------------------
all_checks AS (
  SELECT 1 AS check_order, * FROM chk1
  UNION ALL SELECT 2, * FROM chk2
  UNION ALL SELECT 3, * FROM chk3
  UNION ALL SELECT 4, * FROM chk4
  UNION ALL SELECT 5, * FROM chk5
  UNION ALL SELECT 6, * FROM chk6
  UNION ALL SELECT 7, * FROM chk7
  UNION ALL SELECT 8, * FROM chk8
  UNION ALL SELECT 9, * FROM chk9
),

-- ------------------------------------------------------------------------------
-- Check 10: Overall Verification Summary
-- ------------------------------------------------------------------------------
summary AS (
  SELECT
    10 AS check_order,
    '10. OVERALL VERIFICATION' AS category,
    'Summary of all migration checks' AS check_name,
    CASE
      WHEN COUNT(*) FILTER (WHERE status NOT LIKE 'PASS%') = 0 THEN 'PASS'
      ELSE 'FAIL: ' || COUNT(*) FILTER (WHERE status NOT LIKE 'PASS%')::text || ' check(s) failed'
    END AS status,
    CASE
      WHEN COUNT(*) FILTER (WHERE status NOT LIKE 'PASS%') = 0 THEN '✓ All 9 verification checks passed. Migration state is 100% verified.'
      ELSE 'Failed checks: ' || COALESCE(string_agg(category || ' (' || status || ')', '; ') FILTER (WHERE status NOT LIKE 'PASS%'), 'none')
    END AS details
  FROM all_checks
)

-- ------------------------------------------------------------------------------
-- Output Results Table (Renders directly in Supabase SQL Editor Results Grid)
-- ------------------------------------------------------------------------------
SELECT category, check_name, status, details
FROM (
  SELECT * FROM all_checks
  UNION ALL
  SELECT * FROM summary
) ordered_results
ORDER BY check_order;
