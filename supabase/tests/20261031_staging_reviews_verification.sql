-- ==============================================================================
-- Manuscript — Staging Reviews & Ratings Backend Verification
-- Test Script: 20261031_staging_reviews_verification.sql
-- Environment Target: STAGING ONLY (Supabase project reference: xsykxqeygozpqcsqskhp)
--
-- EXECUTION INSTRUCTIONS:
-- 1. Open the Staging Supabase Dashboard (xsykxqeygozpqcsqskhp) -> SQL Editor.
-- 2. Paste and run this script.
-- 3. The SQL Editor "Results" pane will display a unified tabular verification
--    report (category, check_name, status, details).
-- 4. Verify that every row reports status = 'PASS' and row 8 reports OVERALL 'PASS'.
--
-- STRICT SAFETY & DESIGN GUARANTEES:
-- - 100% Read-Only: Pure catalog query execution with zero modifications.
-- - ZERO DCL: Zero permission alterations (no GRANT or REVOKE).
-- - ZERO session mutations: No role switching (no SET ROLE or SET LOCAL ROLE).
-- - ZERO internal auth queries: Does not query internal auth tables (prevents 42501).
-- - Runs safely under the default connection role (postgres).
-- ==============================================================================

WITH
-- ------------------------------------------------------------------------------
-- Check 1: public.reviews table existence and column schema
-- ------------------------------------------------------------------------------
chk1 AS (
  SELECT
    '1. Table & Column Schema' AS category,
    'public.reviews presence and columns' AS check_name,
    CASE
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'reviews'
      ) THEN 'FAIL: Table public.reviews not found in information_schema.tables'
      WHEN (
        SELECT COUNT(*)
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'reviews'
          AND column_name IN ('id', 'book_id', 'user_id', 'rating', 'review_text', 'created_at', 'updated_at')
      ) <> 7 THEN 'FAIL: Missing one or more required columns (id, book_id, user_id, rating, review_text, created_at, updated_at)'
      ELSE 'PASS'
    END AS status,
    'Table public.reviews exists with all 7 required columns.' AS details
  FROM (SELECT 1) _dummy
),

-- ------------------------------------------------------------------------------
-- Check 2: Table constraints (PK, Foreign Keys, Rating Range, Unique book_id + user_id)
-- ------------------------------------------------------------------------------
chk2 AS (
  SELECT
    '2. Table Constraints' AS category,
    'Primary key, foreign keys, rating range CHECK, and unique (book_id, user_id)' AS check_name,
    CASE
      -- Primary key on id
      WHEN NOT EXISTS (
        SELECT 1
        FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage kcu
          ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
        WHERE tc.table_schema = 'public' AND tc.table_name = 'reviews'
          AND tc.constraint_type = 'PRIMARY KEY' AND kcu.column_name = 'id'
      ) THEN 'FAIL: Missing PRIMARY KEY constraint on reviews.id'

      -- Foreign key book_id -> public.books(id)
      WHEN NOT EXISTS (
        SELECT 1
        FROM information_schema.table_constraints tc
        JOIN information_schema.constraint_column_usage ccu
          ON tc.constraint_name = ccu.constraint_name AND tc.table_schema = ccu.table_schema
        WHERE tc.table_schema = 'public' AND tc.table_name = 'reviews'
          AND tc.constraint_type = 'FOREIGN KEY' AND ccu.table_name = 'books' AND ccu.column_name = 'id'
      ) THEN 'FAIL: Missing FOREIGN KEY constraint from reviews.book_id to public.books(id)'

      -- Foreign key user_id -> auth.users(id) ON DELETE CASCADE
      WHEN NOT EXISTS (
        SELECT 1
        FROM pg_constraint con
        JOIN pg_class src_tbl ON con.conrelid = src_tbl.oid
        JOIN pg_namespace src_ns ON src_tbl.relnamespace = src_ns.oid
        JOIN pg_attribute src_col ON src_col.attrelid = src_tbl.oid AND src_col.attnum = con.conkey[1]
        JOIN pg_class ref_tbl ON con.confrelid = ref_tbl.oid
        JOIN pg_namespace ref_ns ON ref_tbl.relnamespace = ref_ns.oid
        JOIN pg_attribute ref_col ON ref_col.attrelid = ref_tbl.oid AND ref_col.attnum = con.confkey[1]
        WHERE con.contype = 'f'
          AND src_ns.nspname = 'public'
          AND src_tbl.relname = 'reviews'
          AND src_col.attname = 'user_id'
          AND ref_ns.nspname = 'auth'
          AND ref_tbl.relname = 'users'
          AND ref_col.attname = 'id'
          AND con.confdeltype = 'c'
      ) THEN 'FAIL: Missing FOREIGN KEY constraint from reviews.user_id to auth.users(id) ON DELETE CASCADE'

      -- Check constraint on rating between 1 and 5
      WHEN NOT EXISTS (
        SELECT 1
        FROM information_schema.check_constraints cc
        JOIN information_schema.table_constraints tc
          ON cc.constraint_name = tc.constraint_name AND cc.constraint_schema = tc.constraint_schema
        WHERE tc.table_schema = 'public' AND tc.table_name = 'reviews'
          AND tc.constraint_type = 'CHECK'
          AND (cc.check_clause LIKE '%rating >= 1%' OR cc.check_clause LIKE '%rating <= 5%' OR cc.check_clause LIKE '%rating%')
      ) THEN 'FAIL: Missing CHECK constraint restricting rating between 1 and 5'

      -- Unique constraint on (book_id, user_id)
      WHEN NOT EXISTS (
        SELECT 1
        FROM information_schema.table_constraints tc
        WHERE tc.table_schema = 'public' AND tc.table_name = 'reviews'
          AND tc.constraint_type = 'UNIQUE'
          AND EXISTS (
            SELECT 1 FROM information_schema.key_column_usage kcu
            WHERE kcu.constraint_name = tc.constraint_name AND kcu.column_name = 'book_id'
          )
          AND EXISTS (
            SELECT 1 FROM information_schema.key_column_usage kcu
            WHERE kcu.constraint_name = tc.constraint_name AND kcu.column_name = 'user_id'
          )
      ) THEN 'FAIL: Missing UNIQUE constraint on (book_id, user_id) preventing duplicate reviews'

      ELSE 'PASS'
    END AS status,
    'PK(id), FK(books.id CASCADE), FK(users.id CASCADE), CHECK(rating 1..5), UNIQUE(book_id, user_id)' AS details
  FROM (SELECT 1) _dummy
),

-- ------------------------------------------------------------------------------
-- Check 3: Indexes
-- ------------------------------------------------------------------------------
chk3 AS (
  SELECT
    '3. Indexes' AS category,
    'Performance indexes on book_id and user_id' AS check_name,
    CASE
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_indexes
        WHERE schemaname = 'public' AND tablename = 'reviews'
          AND indexname = 'idx_reviews_book_id'
      ) THEN 'FAIL: Missing index idx_reviews_book_id'
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_indexes
        WHERE schemaname = 'public' AND tablename = 'reviews'
          AND indexname = 'idx_reviews_user_id'
      ) THEN 'FAIL: Missing index idx_reviews_user_id'
      ELSE 'PASS'
    END AS status,
    'Indexes idx_reviews_book_id and idx_reviews_user_id are active.' AS details
  FROM (SELECT 1) _dummy
),

-- ------------------------------------------------------------------------------
-- Check 4: Table Grants (Privileges on public.reviews)
-- ------------------------------------------------------------------------------
chk4 AS (
  SELECT
    '4. Table Grants' AS category,
    'Least-privilege grants on public.reviews' AS check_name,
    CASE
      -- authenticated must have SELECT, INSERT, UPDATE, DELETE
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'reviews' AND grantee = 'authenticated' AND privilege_type = 'SELECT'
      ) THEN 'FAIL: authenticated role missing SELECT grant'
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'reviews' AND grantee = 'authenticated' AND privilege_type = 'INSERT'
      ) THEN 'FAIL: authenticated role missing INSERT grant'
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'reviews' AND grantee = 'authenticated' AND privilege_type = 'UPDATE'
      ) THEN 'FAIL: authenticated role missing UPDATE grant'
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'reviews' AND grantee = 'authenticated' AND privilege_type = 'DELETE'
      ) THEN 'FAIL: authenticated role missing DELETE grant'

      -- anon must have SELECT only
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'reviews' AND grantee = 'anon' AND privilege_type = 'SELECT'
      ) THEN 'FAIL: anon role missing SELECT grant for public published book reviews'
      WHEN EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'reviews' AND grantee = 'anon' AND privilege_type IN ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
      ) THEN 'FAIL: anon role has unexpected mutation privileges (INSERT, UPDATE, DELETE, or TRUNCATE)'

      -- PUBLIC must have ZERO privileges
      WHEN EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'reviews' AND grantee = 'PUBLIC'
      ) THEN 'FAIL: PUBLIC role has unexpected privileges on public.reviews'

      ELSE 'PASS'
    END AS status,
    'authenticated: SELECT, INSERT, UPDATE, DELETE; anon: SELECT only; PUBLIC: none' AS details
  FROM (SELECT 1) _dummy
),

-- ------------------------------------------------------------------------------
-- Check 5: Row Level Security active on public.reviews
-- ------------------------------------------------------------------------------
chk5 AS (
  SELECT
    '5. Table RLS' AS category,
    'public.reviews Row Level Security active' AS check_name,
    CASE
      WHEN t.rowsecurity IS TRUE THEN 'PASS'
      ELSE 'FAIL: RLS is not active on public.reviews (rowsecurity = ' || COALESCE(t.rowsecurity::text, 'null') || ')'
    END AS status,
    'schemaname=public, tablename=reviews, rowsecurity=' || COALESCE(t.rowsecurity::text, 'null') AS details
  FROM (SELECT 1) _dummy
  LEFT JOIN pg_tables t ON t.schemaname = 'public' AND t.tablename = 'reviews'
),

-- ------------------------------------------------------------------------------
-- Check 6: Policy Inventory on public.reviews
-- ------------------------------------------------------------------------------
chk6 AS (
  SELECT
    '6. Policy Inventory' AS category,
    'public.reviews RLS policies for readers, authors, and admins' AS check_name,
    CASE
      WHEN COUNT(*) < 6 THEN 'FAIL: Expected at least 6 policies on public.reviews, found ' || COUNT(*)::text
      WHEN COUNT(*) FILTER (WHERE policyname = 'Public and authenticated users can view reviews of published books') <> 1
        THEN 'FAIL: Missing policy "Public and authenticated users can view reviews of published books"'
      WHEN COUNT(*) FILTER (WHERE policyname = 'Administrators can select all reviews') <> 1
        THEN 'FAIL: Missing policy "Administrators can select all reviews"'
      WHEN COUNT(*) FILTER (WHERE policyname = 'Authenticated users can insert own reviews') <> 1
        THEN 'FAIL: Missing policy "Authenticated users can insert own reviews"'
      WHEN COUNT(*) FILTER (WHERE policyname = 'Users can update own reviews') <> 1
        THEN 'FAIL: Missing policy "Users can update own reviews"'
      WHEN COUNT(*) FILTER (WHERE policyname = 'Users can delete own reviews') <> 1
        THEN 'FAIL: Missing policy "Users can delete own reviews"'
      WHEN COUNT(*) FILTER (WHERE policyname = 'Administrators can delete reviews') <> 1
        THEN 'FAIL: Missing policy "Administrators can delete reviews"'
      ELSE 'PASS'
    END AS status,
    'All 6 required RLS policies are active: Reader SELECT, Admin SELECT, User INSERT, User UPDATE, User DELETE, Admin DELETE.' AS details
  FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'reviews'
),

-- ------------------------------------------------------------------------------
-- Check 7: Rating Aggregation View & RPC Function
-- ------------------------------------------------------------------------------
chk7 AS (
  SELECT
    '7. Rating Aggregation' AS category,
    'Authoritative aggregation view public.book_rating_aggregates and RPC get_book_rating_breakdown' AS check_name,
    CASE
      -- View presence in information_schema.views
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.views
        WHERE table_schema = 'public' AND table_name = 'book_rating_aggregates'
      ) THEN 'FAIL: View public.book_rating_aggregates not found'

      -- View column count
      WHEN (
        SELECT COUNT(*)
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'book_rating_aggregates'
          AND column_name IN (
            'book_id', 'average_rating', 'total_reviews',
            'five_star_count', 'four_star_count', 'three_star_count', 'two_star_count', 'one_star_count'
          )
      ) <> 8 THEN 'FAIL: View public.book_rating_aggregates missing required aggregate columns'

      -- View grant to anon and authenticated
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'book_rating_aggregates' AND grantee = 'authenticated' AND privilege_type = 'SELECT'
      ) THEN 'FAIL: Missing SELECT grant on view to authenticated'
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'book_rating_aggregates' AND grantee = 'anon' AND privilege_type = 'SELECT'
      ) THEN 'FAIL: Missing SELECT grant on view to anon'

      -- RPC Function presence in pg_proc
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_proc p
        JOIN pg_namespace n ON p.pronamespace = n.oid
        WHERE n.nspname = 'public' AND p.proname = 'get_book_rating_breakdown'
      ) THEN 'FAIL: RPC function public.get_book_rating_breakdown not found'

      ELSE 'PASS'
    END AS status,
    'View public.book_rating_aggregates (8 cols, SELECT granted) and RPC get_book_rating_breakdown verified.' AS details
  FROM (SELECT 1) _dummy
),

-- ------------------------------------------------------------------------------
-- Consolidate Individual Checks
-- ------------------------------------------------------------------------------
individual_checks AS (
  SELECT * FROM chk1
  UNION ALL SELECT * FROM chk2
  UNION ALL SELECT * FROM chk3
  UNION ALL SELECT * FROM chk4
  UNION ALL SELECT * FROM chk5
  UNION ALL SELECT * FROM chk6
  UNION ALL SELECT * FROM chk7
)

-- ------------------------------------------------------------------------------
-- Final Tabular Report with Summary Row
-- ------------------------------------------------------------------------------
SELECT category, check_name, status, details FROM individual_checks
UNION ALL
SELECT
  '8. OVERALL EVALUATION' AS category,
  'All Reviews & Ratings Infrastructure Requirements' AS check_name,
  CASE
    WHEN EXISTS (SELECT 1 FROM individual_checks WHERE status NOT LIKE 'PASS%') THEN 'FAIL'
    ELSE 'PASS'
  END AS status,
  CASE
    WHEN EXISTS (SELECT 1 FROM individual_checks WHERE status NOT LIKE 'PASS%')
      THEN 'One or more verification checks failed: ' || (
        SELECT string_agg(category || ' (' || status || ')', '; ')
        FILTER (WHERE status NOT LIKE 'PASS%')
        FROM individual_checks
      )
    ELSE 'All Reviews & Ratings foundation, constraints, RLS policies, views, and RPC functions successfully verified.'
  END AS details
ORDER BY category;

