-- ==============================================================================
-- Manuscript — Production Reviews & Ratings Backend Verification
-- Test Script: 20261101_production_reviews_verification.sql
-- Environment Target: PRODUCTION ONLY (Supabase project ref: cofybuofqgyasyyqitwc)
-- Release Commit: 85a7b7642606ea63e47860bfc4b8e00a0bbe4cb1
--
-- EXECUTION INSTRUCTIONS:
-- 1. Open the Production Supabase Dashboard (cofybuofqgyasyyqitwc) -> SQL Editor.
-- 2. Paste and run this script.
-- 3. The SQL Editor "Results" pane will display a unified tabular verification
--    report (category, check_name, status, details).
-- 4. Verify that every check reports status = 'PASS' and row 9 reports OVERALL 'PASS'.
--
-- STRICT SAFETY & DESIGN GUARANTEES:
-- - 100% Read-Only: Pure catalog queries (SELECT only) with zero database modifications.
-- - ZERO DCL: Zero permission alterations (no GRANT or REVOKE).
-- - ZERO session mutations: No role switching (no SET ROLE or SET LOCAL ROLE).
-- - ZERO internal auth queries: Does not query auth.users directly (prevents 42501).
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

      WHEN EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'reviews'
          AND column_name IN ('id', 'book_id', 'user_id')
          AND udt_name <> 'uuid'
      ) THEN 'FAIL: Expected id, book_id, and user_id to be of type UUID'

      WHEN EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'reviews'
          AND column_name = 'rating'
          AND udt_name NOT IN ('int2', 'int4', 'int8')
      ) THEN 'FAIL: Expected rating column to be of integer type'

      ELSE 'PASS'
    END AS status,
    'Table public.reviews exists with all 7 verified columns (UUID PK/FKs, INTEGER rating).' AS details
  FROM (SELECT 1) _dummy
),

-- ------------------------------------------------------------------------------
-- Check 2: Table constraints (PK, FKs, Rating Range, Unique book_id + user_id)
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
          ON tc.constraint_name = kcu.constraint_name
          AND tc.table_schema = kcu.table_schema
          AND tc.table_name = kcu.table_name
        WHERE tc.table_schema = 'public' AND tc.table_name = 'reviews'
          AND tc.constraint_type = 'PRIMARY KEY' AND kcu.column_name = 'id'
      ) THEN 'FAIL: Missing PRIMARY KEY constraint on reviews.id'

      -- Issue 1: Foreign key book_id specifically references public.books(id) ON DELETE CASCADE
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
          AND src_col.attname = 'book_id'
          AND ref_ns.nspname = 'public'
          AND ref_tbl.relname = 'books'
          AND ref_col.attname = 'id'
          AND con.confdeltype = 'c'
      ) THEN 'FAIL: Missing FOREIGN KEY from reviews.book_id to public.books(id) ON DELETE CASCADE'

      -- Issue 2: Foreign key user_id references auth.users(id) ON DELETE CASCADE (via catalog, no direct auth.users SELECT)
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
      ) THEN 'FAIL: Missing FOREIGN KEY from reviews.user_id to auth.users(id) ON DELETE CASCADE'

      -- Issue 3: Exact rating CHECK condition: rating must be between 1 and 5
      WHEN NOT EXISTS (
        SELECT 1
        FROM pg_constraint con
        JOIN pg_class tbl ON con.conrelid = tbl.oid
        JOIN pg_namespace ns ON tbl.relnamespace = ns.oid
        WHERE con.contype = 'c'
          AND ns.nspname = 'public'
          AND tbl.relname = 'reviews'
          AND pg_get_constraintdef(con.oid) ILIKE '%rating >= 1%'
          AND pg_get_constraintdef(con.oid) ILIKE '%rating <= 5%'
      ) THEN 'FAIL: Missing CHECK constraint enforcing rating between 1 and 5 (rating >= 1 AND rating <= 5)'

      -- Issue 4: Exact UNIQUE constraint on (book_id, user_id)
      WHEN NOT EXISTS (
        SELECT 1
        FROM pg_constraint con
        JOIN pg_class tbl ON con.conrelid = tbl.oid
        JOIN pg_namespace ns ON tbl.relnamespace = ns.oid
        WHERE con.contype = 'u'
          AND ns.nspname = 'public'
          AND tbl.relname = 'reviews'
          AND pg_get_constraintdef(con.oid) = 'UNIQUE (book_id, user_id)'
      ) THEN 'FAIL: Missing exact UNIQUE(book_id, user_id) constraint preventing duplicate reviews'

      ELSE 'PASS'
    END AS status,
    'PK(id), FK(books.id CASCADE), FK(users.id CASCADE), CHECK(rating 1..5), UNIQUE(book_id, user_id).' AS details
  FROM (SELECT 1) _dummy
),

-- ------------------------------------------------------------------------------
-- Check 3: Indexes & Triggers
-- ------------------------------------------------------------------------------
chk3 AS (
  SELECT
    '3. Indexes & Trigger' AS category,
    'Performance indexes, updated_at trigger, and immutability trigger' AS check_name,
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

      WHEN NOT EXISTS (
        SELECT 1 FROM pg_indexes
        WHERE schemaname = 'public' AND tablename = 'reviews'
          AND indexname = 'idx_reviews_book_created'
      ) THEN 'FAIL: Missing composite index idx_reviews_book_created'

      -- Automatic updated_at synchronization trigger exists and fires BEFORE UPDATE
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.triggers
        WHERE trigger_schema = 'public' AND event_object_table = 'reviews'
          AND trigger_name = 'tr_reviews_updated_at'
          AND action_timing = 'BEFORE' AND event_manipulation = 'UPDATE'
      ) THEN 'FAIL: Missing BEFORE UPDATE trigger tr_reviews_updated_at'

      -- Automatic updated_at synchronization trigger is enabled in pg_trigger
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_trigger t
        JOIN pg_class c ON t.tgrelid = c.oid
        JOIN pg_namespace n ON c.relnamespace = n.oid
        WHERE n.nspname = 'public' AND c.relname = 'reviews'
          AND t.tgname = 'tr_reviews_updated_at'
          AND t.tgenabled = 'O'
          AND NOT t.tgisinternal
      ) THEN 'FAIL: Trigger tr_reviews_updated_at is disabled or not enabled (tgenabled <> ''O'')'

      -- Immutability trigger: tr_reviews_prevent_immutable_update exists and fires BEFORE UPDATE
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.triggers
        WHERE trigger_schema = 'public' AND event_object_table = 'reviews'
          AND trigger_name = 'tr_reviews_prevent_immutable_update'
          AND action_timing = 'BEFORE' AND event_manipulation = 'UPDATE'
      ) THEN 'FAIL: Missing BEFORE UPDATE trigger tr_reviews_prevent_immutable_update'

      -- Immutability trigger is enabled in pg_trigger
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_trigger t
        JOIN pg_class c ON t.tgrelid = c.oid
        JOIN pg_namespace n ON c.relnamespace = n.oid
        WHERE n.nspname = 'public' AND c.relname = 'reviews'
          AND t.tgname = 'tr_reviews_prevent_immutable_update'
          AND t.tgenabled = 'O'
          AND NOT t.tgisinternal
      ) THEN 'FAIL: Trigger tr_reviews_prevent_immutable_update is disabled or not enabled (tgenabled <> ''O'')'

      ELSE 'PASS'
    END AS status,
    'Indexes (book_id, user_id, book_id+created_at DESC), tr_reviews_updated_at, and tr_reviews_prevent_immutable_update active.' AS details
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
    'authenticated: SELECT, INSERT, UPDATE, DELETE; anon: SELECT only; PUBLIC: zero privileges.' AS details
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
      ELSE 'FAIL: RLS is not active on public.reviews'
    END AS status,
    'schemaname=public, tablename=reviews, rowsecurity=' || COALESCE(t.rowsecurity::text, 'null') AS details
  FROM (SELECT 1) _dummy
  LEFT JOIN pg_tables t ON t.schemaname = 'public' AND t.tablename = 'reviews'
),

-- ------------------------------------------------------------------------------
-- Check 6: Validate all six RLS policies (Commands, Roles, USING, WITH CHECK)
-- ------------------------------------------------------------------------------
chk6 AS (
  SELECT
    '6. Policy Inventory & Logic' AS category,
    'Validation of all six RLS policies, commands, roles, ownership, and admin claims' AS check_name,
    CASE
      -- Count check: exactly 6 policies on public.reviews
      WHEN (
        SELECT COUNT(*) FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'reviews'
      ) <> 6 THEN 'FAIL: Expected exactly 6 policies on public.reviews, found ' || (
        SELECT COUNT(*)::text FROM pg_policies WHERE schemaname = 'public' AND tablename = 'reviews'
      )

      -- Policy 1: Readers view reviews of published books
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'reviews'
          AND policyname = 'Readers can view reviews of published books'
          AND cmd = 'SELECT'
          AND cardinality(roles) = 2
          AND 'anon' = ANY(roles) AND 'authenticated' = ANY(roles)
          AND with_check IS NULL
          AND qual ~* 'EXISTS\s*\(\s*SELECT\s+1\s+FROM\s+(public\.)?books\s+b'
          AND qual ILIKE '%b.id%reviews.book_id%'
          AND qual ILIKE '%publication_status%published%'
          AND qual NOT ILIKE '% OR %'
          AND qual NOT ILIKE '%auth.%'
      ) THEN 'FAIL: Policy 1 "Readers can view reviews of published books" missing or condition invalid'

      -- Ensure no legacy truncated policy exists on public.reviews
      WHEN EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'reviews'
          AND policyname IN (
            'Public and authenticated users can view reviews of published books',
            'Public and authenticated users can view reviews of published bo'
          )
      ) THEN 'FAIL: Legacy truncated policy name still present on public.reviews'

      -- Policy 2: Admin SELECT all reviews (trusted app_metadata.role = admin only)
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'reviews'
          AND policyname = 'Administrators can select all reviews'
          AND cmd = 'SELECT'
          AND cardinality(roles) = 1
          AND 'authenticated' = ANY(roles)
          AND with_check IS NULL
          AND qual ~* 'auth\.jwt\(\)\s*->\s*''app_metadata''(::text)?\)?\s*->>\s*''role''(::text)?\)?\s*=\s*''admin'''
          AND qual NOT ILIKE '%is_admin%'
          AND qual NOT ILIKE '%user_metadata%'
          AND qual NOT ILIKE '%user_role%'
          AND qual NOT ILIKE '% OR %'
      ) THEN 'FAIL: Policy 2 "Administrators can select all reviews" missing or does not strictly enforce app_metadata.role = admin'

      -- Policy 3: Authenticated users insert own reviews on published books
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'reviews'
          AND policyname = 'Authenticated users can insert own reviews'
          AND cmd = 'INSERT'
          AND cardinality(roles) = 1
          AND 'authenticated' = ANY(roles)
          AND qual IS NULL
          AND with_check ~* 'auth\.uid\(\)\s*=\s*(reviews\.)?user_id'
          AND with_check ~* 'EXISTS\s*\(\s*SELECT\s+1\s+FROM\s+(public\.)?books\s+b'
          AND with_check ILIKE '%b.id%reviews.book_id%'
          AND with_check ILIKE '%publication_status%published%'
          AND with_check NOT ILIKE '% OR %'
          AND with_check NOT ILIKE '%app_metadata%'
          AND with_check NOT ILIKE '%user_metadata%'
          AND with_check NOT ILIKE '%is_admin%'
      ) THEN 'FAIL: Policy 3 "Authenticated users can insert own reviews" missing or does not enforce auth.uid()=user_id and published book'

      -- Policy 4: Users update own reviews on published books
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'reviews'
          AND policyname = 'Users can update own reviews'
          AND cmd = 'UPDATE'
          AND cardinality(roles) = 1
          AND 'authenticated' = ANY(roles)
          AND qual ~* '^\s*\(+\s*auth\.uid\(\)\s*=\s*(reviews\.)?user_id\s*\)+\s*$'
          AND qual NOT ILIKE '% OR %'
          AND qual NOT ILIKE '%app_metadata%'
          AND qual NOT ILIKE '%user_metadata%'
          AND with_check ~* 'auth\.uid\(\)\s*=\s*(reviews\.)?user_id'
          AND with_check ~* 'EXISTS\s*\(\s*SELECT\s+1\s+FROM\s+(public\.)?books\s+b'
          AND with_check ILIKE '%b.id%reviews.book_id%'
          AND with_check ILIKE '%publication_status%published%'
          AND with_check NOT ILIKE '% OR %'
          AND with_check NOT ILIKE '%app_metadata%'
          AND with_check NOT ILIKE '%user_metadata%'
          AND with_check NOT ILIKE '%is_admin%'
      ) THEN 'FAIL: Policy 4 "Users can update own reviews" missing or does not enforce auth.uid()=user_id in USING & WITH CHECK'

      -- Policy 5: Users delete own reviews
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'reviews'
          AND policyname = 'Users can delete own reviews'
          AND cmd = 'DELETE'
          AND cardinality(roles) = 1
          AND 'authenticated' = ANY(roles)
          AND with_check IS NULL
          AND qual ~* '^\s*\(+\s*auth\.uid\(\)\s*=\s*(reviews\.)?user_id\s*\)+\s*$'
          AND qual NOT ILIKE '% OR %'
          AND qual NOT ILIKE '%app_metadata%'
          AND qual NOT ILIKE '%user_metadata%'
      ) THEN 'FAIL: Policy 5 "Users can delete own reviews" missing or does not enforce auth.uid()=user_id in USING'

      -- Policy 6: Admin delete any review (trusted app_metadata.role = admin only)
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'reviews'
          AND policyname = 'Administrators can delete reviews'
          AND cmd = 'DELETE'
          AND cardinality(roles) = 1
          AND 'authenticated' = ANY(roles)
          AND with_check IS NULL
          AND qual ~* 'auth\.jwt\(\)\s*->\s*''app_metadata''(::text)?\)?\s*->>\s*''role''(::text)?\)?\s*=\s*''admin'''
          AND qual NOT ILIKE '%is_admin%'
          AND qual NOT ILIKE '%user_metadata%'
          AND qual NOT ILIKE '%user_role%'
          AND qual NOT ILIKE '% OR %'
      ) THEN 'FAIL: Policy 6 "Administrators can delete reviews" missing or does not strictly enforce app_metadata.role = admin'

      ELSE 'PASS'
    END AS status,
    'All 6 RLS policies verified: commands, roles, auth.uid() ownership, published checks, and strict admin claims.' AS details
  FROM (SELECT 1) _dummy
),

-- ------------------------------------------------------------------------------
-- Check 7: Issue 7 - Rating Aggregation View Permissions & Published Book Filtering
-- ------------------------------------------------------------------------------
chk7 AS (
  SELECT
    '7. Aggregation View' AS category,
    'View public.book_rating_aggregates permissions and published book filtering' AS check_name,
    CASE
      -- View existence in information_schema.views
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.views
        WHERE table_schema = 'public' AND table_name = 'book_rating_aggregates'
      ) THEN 'FAIL: View public.book_rating_aggregates not found in information_schema.views'

      -- Published book filtering in view definition
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_views
        WHERE schemaname = 'public' AND viewname = 'book_rating_aggregates'
          AND definition ILIKE '%publication_status = ''published''%'
      ) THEN 'FAIL: View public.book_rating_aggregates does not filter strictly by publication_status = ''published'''

      -- View column count (8 columns)
      WHEN (
        SELECT COUNT(*)
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'book_rating_aggregates'
          AND column_name IN (
            'book_id', 'average_rating', 'total_reviews',
            'five_star_count', 'four_star_count', 'three_star_count', 'two_star_count', 'one_star_count'
          )
      ) <> 8 THEN 'FAIL: View public.book_rating_aggregates missing one or more required aggregate columns'

      -- View grant to authenticated
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'book_rating_aggregates' AND grantee = 'authenticated' AND privilege_type = 'SELECT'
      ) THEN 'FAIL: Missing SELECT grant on view to authenticated'

      -- View grant to anon
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'book_rating_aggregates' AND grantee = 'anon' AND privilege_type = 'SELECT'
      ) THEN 'FAIL: Missing SELECT grant on view to anon'

      -- View grant to PUBLIC: must be revoked
      WHEN EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'book_rating_aggregates' AND grantee = 'PUBLIC'
      ) THEN 'FAIL: PUBLIC role unexpectedly has privileges on view public.book_rating_aggregates'

      -- View security_invoker = true check in pg_class.reloptions
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_class c
        JOIN pg_namespace n ON c.relnamespace = n.oid
        WHERE n.nspname = 'public' AND c.relname = 'book_rating_aggregates'
          AND c.relkind = 'v'
          AND c.reloptions IS NOT NULL
          AND 'security_invoker=true' = ANY(c.reloptions)
      ) THEN 'FAIL: View public.book_rating_aggregates is not configured with security_invoker = true in pg_class.reloptions'

      ELSE 'PASS'
    END AS status,
    'View public.book_rating_aggregates verified: security_invoker=true, 8 columns, published filter, granted to anon/authenticated.' AS details
  FROM (SELECT 1) _dummy
),

-- ------------------------------------------------------------------------------
-- Check 8: Issue 7 - Rating Breakdown RPC Function Signature, Permissions & Published Filtering
-- ------------------------------------------------------------------------------
chk8 AS (
  SELECT
    '8. Rating RPC Function' AS category,
    'RPC get_book_rating_breakdown exact signature (UUID), security definer, permissions, and published filtering' AS check_name,
    CASE
      -- Exact RPC signature check: public.get_book_rating_breakdown(UUID)
      WHEN to_regprocedure('public.get_book_rating_breakdown(uuid)') IS NULL THEN
        'FAIL: RPC public.get_book_rating_breakdown(uuid) with exact signature (UUID) not found in public schema'

      -- Argument count check: exactly 1 argument (pronargs = 1)
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_proc p
        JOIN pg_namespace n ON p.pronamespace = n.oid
        WHERE n.nspname = 'public' AND p.proname = 'get_book_rating_breakdown'
          AND p.pronargs = 1
      ) THEN 'FAIL: RPC public.get_book_rating_breakdown argument count must be exactly 1'

      -- Argument type check: argument 0 must be of type UUID
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_proc p
        JOIN pg_namespace n ON p.pronamespace = n.oid
        JOIN pg_type t ON t.oid = p.proargtypes[0]
        WHERE n.nspname = 'public' AND p.proname = 'get_book_rating_breakdown'
          AND p.pronargs = 1
          AND t.typname = 'uuid'
      ) THEN 'FAIL: RPC public.get_book_rating_breakdown argument type must be UUID'

      -- Security Definer check
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_proc p
        JOIN pg_namespace n ON p.pronamespace = n.oid
        WHERE n.nspname = 'public' AND p.proname = 'get_book_rating_breakdown'
          AND p.prosecdef IS TRUE
      ) THEN 'FAIL: RPC function public.get_book_rating_breakdown is not SECURITY DEFINER'

      -- Secure search path check (search_path=''): Verify proconfig is not NULL
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_proc p
        JOIN pg_namespace n ON p.pronamespace = n.oid
        WHERE n.nspname = 'public' AND p.proname = 'get_book_rating_breakdown'
          AND p.proconfig IS NOT NULL
      ) THEN 'FAIL: RPC function public.get_book_rating_breakdown has NULL proconfig (no configuration parameters set)'

      -- Explicit empty search_path check using unnest(p.proconfig) with explicit alias settings(setting)
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_proc p
        JOIN pg_namespace n ON p.pronamespace = n.oid
        CROSS JOIN LATERAL unnest(p.proconfig) AS settings(setting)
        WHERE n.nspname = 'public' AND p.proname = 'get_book_rating_breakdown'
          AND lower(trim(setting)) IN ('search_path=', 'search_path=""')
      ) THEN 'FAIL: RPC function public.get_book_rating_breakdown missing explicit empty search_path = '''' in proconfig'

      -- Reject non-empty search_path (such as search_path=public or any other schema) using settings(setting)
      WHEN EXISTS (
        SELECT 1 FROM pg_proc p
        JOIN pg_namespace n ON p.pronamespace = n.oid
        CROSS JOIN LATERAL unnest(p.proconfig) AS settings(setting)
        WHERE n.nspname = 'public' AND p.proname = 'get_book_rating_breakdown'
          AND lower(trim(setting)) LIKE 'search_path=%'
          AND lower(trim(setting)) NOT IN ('search_path=', 'search_path=""')
      ) THEN 'FAIL: RPC function public.get_book_rating_breakdown has non-empty search_path in proconfig'

      -- Published book filtering in function source
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_proc p
        JOIN pg_namespace n ON p.pronamespace = n.oid
        WHERE n.nspname = 'public' AND p.proname = 'get_book_rating_breakdown'
          AND p.prosrc ILIKE '%publication_status%published%'
      ) THEN 'FAIL: RPC function public.get_book_rating_breakdown does not filter strictly by publication_status = ''published'''

      -- Schema-qualified table references in function source (public.books and public.reviews)
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_proc p
        JOIN pg_namespace n ON p.pronamespace = n.oid
        WHERE n.nspname = 'public' AND p.proname = 'get_book_rating_breakdown'
          AND p.prosrc ILIKE '%public.books%'
          AND p.prosrc ILIKE '%public.reviews%'
      ) THEN 'FAIL: RPC function public.get_book_rating_breakdown does not fully schema-qualify public.books and public.reviews'

      -- Function EXECUTE grant to authenticated
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.routine_privileges
        WHERE routine_schema = 'public' AND routine_name = 'get_book_rating_breakdown'
          AND grantee = 'authenticated' AND privilege_type = 'EXECUTE'
      ) THEN 'FAIL: authenticated role missing EXECUTE grant on get_book_rating_breakdown'

      -- Function EXECUTE grant to anon
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.routine_privileges
        WHERE routine_schema = 'public' AND routine_name = 'get_book_rating_breakdown'
          AND grantee = 'anon' AND privilege_type = 'EXECUTE'
      ) THEN 'FAIL: anon role missing EXECUTE grant on get_book_rating_breakdown'

      -- Function grant to PUBLIC: must be revoked
      WHEN EXISTS (
        SELECT 1 FROM information_schema.routine_privileges
        WHERE routine_schema = 'public' AND routine_name = 'get_book_rating_breakdown'
          AND grantee = 'PUBLIC'
      ) THEN 'FAIL: PUBLIC role unexpectedly has EXECUTE grant on get_book_rating_breakdown'

      ELSE 'PASS'
    END AS status,
    'RPC public.get_book_rating_breakdown(UUID) verified: 1 arg (UUID), SECURITY DEFINER, search_path='''', schema-qualified, EXECUTE granted.' AS details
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
  UNION ALL SELECT * FROM chk8
)

-- ------------------------------------------------------------------------------
-- Final Tabular Report with Summary Row
-- ------------------------------------------------------------------------------
SELECT category, check_name, status, details FROM individual_checks
UNION ALL
SELECT
  '9. OVERALL EVALUATION' AS category,
  'All Reviews & Ratings Production Infrastructure Requirements' AS check_name,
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
    ELSE 'All Production Reviews & Ratings foundation, constraints, RLS policies, views, and RPC functions successfully verified.'
  END AS details
ORDER BY category;
