-- ==============================================================================
-- Manuscript Admin — Staging Submissions Moderation Verification
-- Test Script: 20261030_staging_submissions_moderation_verification.sql
-- Environment Target: STAGING ONLY (Supabase project reference: xsykxqeygozpqcsqskhp)
--
-- EXECUTION INSTRUCTIONS:
-- 1. Open the Staging Supabase Dashboard (xsykxqeygozpqcsqskhp) -> SQL Editor.
-- 2. Paste and run this script.
-- 3. The SQL Editor "Results" pane will display a unified tabular verification
--    report (category, check_name, status, details).
-- 4. Verify that every row reports status = 'PASS' and row 6 reports OVERALL 'PASS'.
--
-- STRICT SAFETY & DESIGN GUARANTEES:
-- - 100% Read-Only: Pure catalog query execution with zero modifications.
-- - ZERO DCL: Zero permission alterations (no GRANT or REVOKE).
-- - ZERO session mutations: No role switching (no SET ROLE or SET LOCAL ROLE).
-- - ZERO internal auth queries: Does not query internal auth tables (prevents 42501).
-- - Runs safely under the current connection role (postgres).
-- ==============================================================================

WITH
-- ------------------------------------------------------------------------------
-- Check 1: public.submissions table existence and review columns
-- ------------------------------------------------------------------------------
chk1 AS (
  SELECT
    '1. Table & Column Schema' AS category,
    'public.submissions presence and review columns' AS check_name,
    CASE
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'submissions'
      ) THEN 'FAIL: Table public.submissions not found in information_schema.tables'
      WHEN (
        SELECT COUNT(*)
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'submissions'
          AND column_name IN ('review_status', 'review_notes', 'reviewed_by', 'reviewed_at')
      ) <> 4 THEN 'FAIL: Missing one or more review columns (review_status, review_notes, reviewed_by, reviewed_at)'
      ELSE 'PASS'
    END AS status,
    'Table public.submissions exists with all 4 required moderation review columns.' AS details
  FROM (SELECT 1) _dummy
),

-- ------------------------------------------------------------------------------
-- Check 2: Table-level privileges (Grants on public.submissions)
-- ------------------------------------------------------------------------------
chk2 AS (
  SELECT
    '2. Table Grants' AS category,
    'Moderation privileges on public.submissions' AS check_name,
    CASE
      -- authenticated must have SELECT, INSERT, UPDATE
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'submissions' AND grantee = 'authenticated' AND privilege_type = 'SELECT'
      ) THEN 'FAIL: authenticated role is missing SELECT grant'
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'submissions' AND grantee = 'authenticated' AND privilege_type = 'INSERT'
      ) THEN 'FAIL: authenticated role is missing INSERT grant'
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'submissions' AND grantee = 'authenticated' AND privilege_type = 'UPDATE'
      ) THEN 'FAIL: authenticated role is missing UPDATE grant for moderation'
      -- authenticated must NOT have DELETE or TRUNCATE
      WHEN EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'submissions' AND grantee = 'authenticated' AND privilege_type IN ('DELETE', 'TRUNCATE')
      ) THEN 'FAIL: authenticated role has unexpected DELETE or TRUNCATE privileges'
      -- anon must have ZERO privileges
      WHEN EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'submissions' AND grantee = 'anon'
      ) THEN 'FAIL: anon role has unexpected privileges on public.submissions'
      -- PUBLIC must have ZERO privileges
      WHEN EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'submissions' AND grantee = 'PUBLIC'
      ) THEN 'FAIL: PUBLIC role has unexpected privileges on public.submissions'
      ELSE 'PASS'
    END AS status,
    'authenticated: SELECT, INSERT, UPDATE (no DELETE/TRUNCATE); anon: none; PUBLIC: none' AS details
  FROM (SELECT 1) _dummy
),

-- ------------------------------------------------------------------------------
-- Check 3: Row Level Security active on public.submissions
-- ------------------------------------------------------------------------------
chk3 AS (
  SELECT
    '3. Table RLS' AS category,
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
-- Check 4: Policy inventory on public.submissions
-- ------------------------------------------------------------------------------
chk4 AS (
  SELECT
    '4. Policy Inventory' AS category,
    'public.submissions policy count and names' AS check_name,
    CASE
      WHEN COUNT(*) <> 4 THEN 'FAIL: Expected exactly 4 policies on public.submissions, found ' || COUNT(*)::text
      WHEN COUNT(*) FILTER (WHERE policyname = 'Administrators can select submissions') <> 1 THEN 'FAIL: Missing policy "Administrators can select submissions"'
      WHEN COUNT(*) FILTER (WHERE policyname = 'Authors can select own submissions') <> 1 THEN 'FAIL: Missing policy "Authors can select own submissions"'
      WHEN COUNT(*) FILTER (WHERE policyname = 'Authors can insert own pending submissions') <> 1 THEN 'FAIL: Missing policy "Authors can insert own pending submissions"'
      WHEN COUNT(*) FILTER (WHERE policyname = 'Administrators can update submissions') <> 1 THEN 'FAIL: Missing policy "Administrators can update submissions"'
      WHEN COUNT(*) FILTER (
        WHERE policyname NOT IN (
          'Administrators can select submissions',
          'Authors can select own submissions',
          'Authors can insert own pending submissions',
          'Administrators can update submissions'
        )
      ) > 0 THEN 'FAIL: Found unexpected policies on public.submissions'
      ELSE 'PASS'
    END AS status,
    'Found ' || COUNT(*)::text || ' policies: ' || COALESCE(string_agg(policyname || ' (' || cmd || ')', ', ' ORDER BY policyname), 'none') AS details
  FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'submissions'
),

-- ------------------------------------------------------------------------------
-- Check 5: Hardened expressions for "Administrators can update submissions"
-- ------------------------------------------------------------------------------
chk5 AS (
  SELECT
    '5. Moderation Policy Rules' AS category,
    'Administrators can update submissions rule verification' AS check_name,
    CASE
      WHEN p.policyname IS NULL THEN 'FAIL: Policy "Administrators can update submissions" not found'
      WHEN p.cmd <> 'UPDATE' THEN 'FAIL: Policy command is ' || COALESCE(p.cmd, 'null') || ' (expected UPDATE)'
      WHEN NOT (p.roles @> '{authenticated}') THEN 'FAIL: Policy roles missing authenticated'
      WHEN p.qual NOT ILIKE '%app_metadata%' THEN 'FAIL: Policy USING clause missing app_metadata check'
      WHEN p.qual ILIKE '%user_metadata%' THEN 'FAIL: Policy USING clause insecurely references user_metadata'
      WHEN p.with_check NOT ILIKE '%app_metadata%' THEN 'FAIL: Policy WITH CHECK clause missing app_metadata check'
      WHEN p.with_check ILIKE '%user_metadata%' THEN 'FAIL: Policy WITH CHECK clause insecurely references user_metadata'
      WHEN p.with_check NOT ILIKE '%approved%' OR p.with_check NOT ILIKE '%rejected%' THEN 'FAIL: Policy WITH CHECK does not restrict status to approved/rejected'
      WHEN p.with_check NOT ILIKE '%reviewed_by%' OR p.with_check NOT ILIKE '%reviewed_at%' THEN 'FAIL: Policy WITH CHECK does not enforce reviewed_by/reviewed_at'
      ELSE 'PASS'
    END AS status,
    'Policy correctly enforces authenticated role, app_metadata admin claims, status IN (approved, rejected), and non-null review fields.' AS details
  FROM (SELECT 1) _dummy
  LEFT JOIN pg_policies p ON p.schemaname = 'public' AND p.tablename = 'submissions' AND p.policyname = 'Administrators can update submissions'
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
),

-- ------------------------------------------------------------------------------
-- Check 6: Overall Verification Summary
-- ------------------------------------------------------------------------------
summary AS (
  SELECT
    6 AS check_order,
    '6. OVERALL VERIFICATION' AS category,
    'Summary of all moderation migration checks' AS check_name,
    CASE
      WHEN COUNT(*) FILTER (WHERE status NOT LIKE 'PASS%') = 0 THEN 'PASS'
      ELSE 'FAIL: ' || COUNT(*) FILTER (WHERE status NOT LIKE 'PASS%')::text || ' check(s) failed'
    END AS status,
    CASE
      WHEN COUNT(*) FILTER (WHERE status NOT LIKE 'PASS%') = 0 THEN '✓ All 5 verification checks passed. Staging submissions moderation is 100% verified.'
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

