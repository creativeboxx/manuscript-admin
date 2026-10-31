-- ==============================================================================
-- Manuscript Admin — Staging Genres Foundation Verification
-- Test Script: 20261029_staging_genres_verification.sql
-- Environment Target: STAGING ONLY (Supabase project reference: xsykxqeygozpqcsqskhp)
--
-- EXECUTION INSTRUCTIONS:
-- 1. Open the Staging Supabase Dashboard (xsykxqeygozpqcsqskhp) -> SQL Editor.
-- 2. Paste and run this script.
-- 3. The SQL Editor "Results" pane will display a unified tabular verification
--    report (category, check_name, status, details).
-- 4. Verify that every row reports status = 'PASS' and row 9 reports OVERALL 'PASS'.
--
-- STRICT SAFETY & DESIGN GUARANTEES:
-- - 100% Read-Only: Pure catalog and data query execution with zero modifications.
-- - ZERO DCL: Zero permission alterations (no GRANT or REVOKE).
-- - ZERO session mutations: No role switching (no SET ROLE or SET LOCAL ROLE).
-- - ZERO internal auth queries: Does not query internal auth tables (prevents 42501).
-- - Runs safely under the current connection role (postgres).
-- ==============================================================================

WITH
-- ------------------------------------------------------------------------------
-- Check 1: public.genres table existence
-- ------------------------------------------------------------------------------
chk1 AS (
  SELECT
    '1. Table Existence' AS category,
    'public.genres presence in catalog' AS check_name,
    CASE
      WHEN EXISTS (
        SELECT 1
        FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'genres'
      ) THEN 'PASS'
      ELSE 'FAIL: Table public.genres does not exist in information_schema.tables'
    END AS status,
    CASE
      WHEN EXISTS (
        SELECT 1
        FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'genres'
      ) THEN 'Table public.genres exists and is accessible.'
      ELSE 'Table public.genres not found.'
    END AS details
),

-- ------------------------------------------------------------------------------
-- Check 2: Table columns integrity and data types
-- ------------------------------------------------------------------------------
chk2 AS (
  SELECT
    '2. Table Columns' AS category,
    'public.genres verified 4 columns and data types' AS check_name,
    CASE
      WHEN COUNT(*) <> 4 THEN 'FAIL: Expected 4 columns in public.genres, found ' || COUNT(*)::text
      WHEN COUNT(*) FILTER (WHERE column_name = 'id' AND udt_name = 'uuid' AND is_nullable = 'NO') <> 1 THEN 'FAIL: Column "id" (uuid, NOT NULL) missing or invalid'
      WHEN COUNT(*) FILTER (WHERE column_name = 'name' AND udt_name = 'text' AND is_nullable = 'NO') <> 1 THEN 'FAIL: Column "name" (text, NOT NULL) missing or invalid'
      WHEN COUNT(*) FILTER (WHERE column_name = 'slug' AND udt_name = 'text' AND is_nullable = 'NO') <> 1 THEN 'FAIL: Column "slug" (text, NOT NULL) missing or invalid'
      WHEN COUNT(*) FILTER (WHERE column_name = 'created_at' AND udt_name = 'timestamptz' AND is_nullable = 'NO') <> 1 THEN 'FAIL: Column "created_at" (timestamptz, NOT NULL) missing or invalid'
      ELSE 'PASS'
    END AS status,
    'Columns: ' || COALESCE(string_agg(column_name || ' (' || udt_name || ', nullable=' || is_nullable || ')', ', ' ORDER BY ordinal_position), 'none') AS details
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'genres'
),

-- ------------------------------------------------------------------------------
-- Check 3: Primary key and unique constraints
-- ------------------------------------------------------------------------------
chk3 AS (
  SELECT
    '3. Constraints' AS category,
    'Primary key and unique constraints on name & slug' AS check_name,
    CASE
      WHEN COUNT(*) FILTER (WHERE contype = 'p') = 0 THEN 'FAIL: Missing PRIMARY KEY constraint on public.genres'
      WHEN COUNT(*) FILTER (WHERE contype = 'u' AND conname ILIKE '%name%') = 0
        AND NOT EXISTS (
          SELECT 1 FROM pg_indexes
          WHERE schemaname = 'public' AND tablename = 'genres' AND indexdef ILIKE '%UNIQUE%' AND indexdef ILIKE '%(name)%'
        ) THEN 'FAIL: Missing UNIQUE constraint or index on "name"'
      WHEN COUNT(*) FILTER (WHERE contype = 'u' AND conname ILIKE '%slug%') = 0
        AND NOT EXISTS (
          SELECT 1 FROM pg_indexes
          WHERE schemaname = 'public' AND tablename = 'genres' AND indexdef ILIKE '%UNIQUE%' AND indexdef ILIKE '%(slug)%'
        ) THEN 'FAIL: Missing UNIQUE constraint or index on "slug"'
      ELSE 'PASS'
    END AS status,
    'Constraints found: ' || COALESCE(
  string_agg(conname || ' (' || contype::text || ')', ', '),
  'none'
) AS details
  FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
  WHERE nsp.nspname = 'public' AND rel.relname = 'genres'
),

-- ------------------------------------------------------------------------------
-- Check 4: Table-level privileges (Role Table Grants)
-- ------------------------------------------------------------------------------
chk4 AS (
  SELECT
    '4. Table Grants' AS category,
    'Least-privilege grants on public.genres' AS check_name,
    CASE
      -- anon must have SELECT only
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'genres' AND grantee = 'anon' AND privilege_type = 'SELECT'
      ) THEN 'FAIL: anon role is missing SELECT grant on public.genres'
      WHEN EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'genres' AND grantee = 'anon' AND privilege_type IN ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
      ) THEN 'FAIL: anon role has unexpected mutation privileges on public.genres'
      -- authenticated must have SELECT, INSERT, UPDATE, DELETE
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'genres' AND grantee = 'authenticated' AND privilege_type = 'SELECT'
      ) THEN 'FAIL: authenticated role is missing SELECT grant'
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'genres' AND grantee = 'authenticated' AND privilege_type = 'INSERT'
      ) THEN 'FAIL: authenticated role is missing INSERT grant'
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'genres' AND grantee = 'authenticated' AND privilege_type = 'UPDATE'
      ) THEN 'FAIL: authenticated role is missing UPDATE grant'
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'genres' AND grantee = 'authenticated' AND privilege_type = 'DELETE'
      ) THEN 'FAIL: authenticated role is missing DELETE grant'
      -- PUBLIC must have zero privileges
      WHEN EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'genres' AND grantee = 'PUBLIC'
      ) THEN 'FAIL: PUBLIC role has unexpected privileges on public.genres'
      ELSE 'PASS'
    END AS status,
    'anon: SELECT; authenticated: SELECT, INSERT, UPDATE, DELETE; PUBLIC: none' AS details
  FROM (SELECT 1) _dummy
),

-- ------------------------------------------------------------------------------
-- Check 5: Row Level Security active on public.genres
-- ------------------------------------------------------------------------------
chk5 AS (
  SELECT
    '5. Table RLS' AS category,
    'public.genres Row Level Security active' AS check_name,
    CASE
      WHEN t.rowsecurity IS TRUE THEN 'PASS'
      ELSE 'FAIL: RLS is not active on public.genres (rowsecurity = ' || COALESCE(t.rowsecurity::text, 'null') || ')'
    END AS status,
    'schemaname=public, tablename=genres, rowsecurity=' || COALESCE(t.rowsecurity::text, 'null') AS details
  FROM (SELECT 1) _dummy
  LEFT JOIN pg_tables t ON t.schemaname = 'public' AND t.tablename = 'genres'
),

-- ------------------------------------------------------------------------------
-- Check 6: Table RLS policies inventory and expression integrity
-- ------------------------------------------------------------------------------
chk6 AS (
  SELECT
    '6. RLS Policies' AS category,
    'public.genres policy inventory and rule verification' AS check_name,
    CASE
      WHEN COUNT(*) <> 4 THEN 'FAIL: Expected exactly 4 policies on public.genres, found ' || COUNT(*)::text
      -- Policy A: Public SELECT
      WHEN COUNT(*) FILTER (
        WHERE policyname = 'Public readers and authors can view genres'
          AND cmd = 'SELECT'
          AND roles @> '{anon}'
          AND roles @> '{authenticated}'
          AND qual = 'true'
      ) <> 1 THEN 'FAIL: Policy "Public readers and authors can view genres" is missing or incorrectly configured'
      -- Policy B: Admin INSERT
      WHEN COUNT(*) FILTER (
        WHERE policyname = 'Administrators can insert genres'
          AND cmd = 'INSERT'
          AND roles @> '{authenticated}'
          AND with_check ILIKE '%app_metadata%'
          AND with_check NOT ILIKE '%user_metadata%'
      ) <> 1 THEN 'FAIL: Policy "Administrators can insert genres" is missing or does not enforce app_metadata'
      -- Policy C: Admin UPDATE
      WHEN COUNT(*) FILTER (
        WHERE policyname = 'Administrators can update genres'
          AND cmd = 'UPDATE'
          AND roles @> '{authenticated}'
          AND qual ILIKE '%app_metadata%'
          AND with_check ILIKE '%app_metadata%'
          AND qual NOT ILIKE '%user_metadata%'
      ) <> 1 THEN 'FAIL: Policy "Administrators can update genres" is missing or does not enforce app_metadata'
      -- Policy D: Admin DELETE
      WHEN COUNT(*) FILTER (
        WHERE policyname = 'Administrators can delete genres'
          AND cmd = 'DELETE'
          AND roles @> '{authenticated}'
          AND qual ILIKE '%app_metadata%'
          AND qual NOT ILIKE '%user_metadata%'
      ) <> 1 THEN 'FAIL: Policy "Administrators can delete genres" is missing or does not enforce app_metadata'
      -- Unexpected policies check
      WHEN COUNT(*) FILTER (
        WHERE policyname NOT IN (
          'Public readers and authors can view genres',
          'Administrators can insert genres',
          'Administrators can update genres',
          'Administrators can delete genres'
        )
      ) > 0 THEN 'FAIL: Found unexpected permissive policies on public.genres'
      ELSE 'PASS'
    END AS status,
    'Found ' || COUNT(*)::text || ' policies: ' || COALESCE(string_agg(policyname || ' (' || cmd || ')', ', ' ORDER BY policyname), 'none') AS details
  FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'genres'
),

-- ------------------------------------------------------------------------------
-- Check 7: Android API query compatibility
-- ------------------------------------------------------------------------------
chk7 AS (
  SELECT
    '7. Android Query Compatibility' AS category,
    'GET /rest/v1/genres?select=id,name,slug,created_at&order=name.asc' AS check_name,
    CASE
      -- All 4 expected columns present
      WHEN (
        SELECT COUNT(*)
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'genres'
          AND column_name IN ('id', 'name', 'slug', 'created_at')
      ) <> 4 THEN 'FAIL: One or more columns requested by Android client are missing'
      -- anon has SELECT grant
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'genres' AND grantee = 'anon' AND privilege_type = 'SELECT'
      ) THEN 'FAIL: anon role lacks SELECT privilege for Android REST client'
      -- Public SELECT policy exists
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'genres' AND policyname = 'Public readers and authors can view genres'
      ) THEN 'FAIL: Public SELECT RLS policy missing for Android REST client'
      ELSE 'PASS'
    END AS status,
    'Table public.genres satisfies all REST schema, column, grant, and RLS requirements for Android client.' AS details
  FROM (SELECT 1) _dummy
),

-- ------------------------------------------------------------------------------
-- Check 8: Genre records inventory
-- ------------------------------------------------------------------------------
chk8 AS (
  SELECT
    '8. Genre Records' AS category,
    'public.genres row inventory' AS check_name,
    CASE
      WHEN count_rows > 0 THEN 'PASS'
      ELSE 'PASS (Empty): Table exists with 0 rows; seed data can be inserted'
    END AS status,
    'Total genres: ' || count_rows::text || CASE WHEN count_rows > 0 THEN '. Genres: ' || sample_names ELSE '. No rows populated.' END AS details
  FROM (
    SELECT
      COUNT(*) AS count_rows,
      COALESCE(string_agg(name, ', ' ORDER BY name), '') AS sample_names
    FROM public.genres
  ) _data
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
),

-- ------------------------------------------------------------------------------
-- Check 9: Overall Verification Summary
-- ------------------------------------------------------------------------------
summary AS (
  SELECT
    9 AS check_order,
    '9. OVERALL VERIFICATION' AS category,
    'Summary of all genres foundation checks' AS check_name,
    CASE
      WHEN COUNT(*) FILTER (WHERE status NOT LIKE 'PASS%') = 0 THEN 'PASS'
      ELSE 'FAIL: ' || COUNT(*) FILTER (WHERE status NOT LIKE 'PASS%')::text || ' check(s) failed'
    END AS status,
    CASE
      WHEN COUNT(*) FILTER (WHERE status NOT LIKE 'PASS%') = 0 THEN '✓ All 8 verification checks passed. Staging genres foundation is 100% verified.'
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

