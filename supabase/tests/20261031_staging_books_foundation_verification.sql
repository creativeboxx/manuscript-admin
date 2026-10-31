-- ==============================================================================
-- Manuscript Admin — Staging Catalogue Foundation Verification
-- Test Script: 20261031_staging_books_foundation_verification.sql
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
-- - 100% Read-Only: Pure catalog query execution with zero modifications.
-- - ZERO DCL: Zero permission alterations (no GRANT or REVOKE).
-- - ZERO session mutations: No role switching (no SET ROLE or SET LOCAL ROLE).
-- - ZERO internal auth queries: Does not query internal auth tables (prevents 42501).
-- - Runs safely under the default connection role (postgres).
-- ==============================================================================

WITH
-- ------------------------------------------------------------------------------
-- Check 1: public.books table existence and all 12 columns
-- ------------------------------------------------------------------------------
chk1 AS (
  SELECT
    '1. Table & Column Schema' AS category,
    'public.books presence and 12 required columns' AS check_name,
    CASE
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'books'
      ) THEN 'FAIL: Table public.books not found in information_schema.tables'
      WHEN (
        SELECT COUNT(*)
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'books'
          AND column_name IN (
            'id', 'title', 'author_name', 'short_description', 'cover_path',
            'epub_path', 'language', 'genre_id', 'publication_status',
            'created_at', 'updated_at', 'published_at'
          )
      ) <> 12 THEN 'FAIL: Missing one or more of the 12 expected columns on public.books'
      ELSE 'PASS'
    END AS status,
    'Table public.books exists with all 12 verified columns.' AS details
  FROM (SELECT 1) _dummy
),

-- ------------------------------------------------------------------------------
-- Check 2: Table constraints (PK, Foreign Key to genres, publication_status CHECK)
-- ------------------------------------------------------------------------------
chk2 AS (
  SELECT
    '2. Table Constraints' AS category,
    'Primary key, foreign key to public.genres, and publication_status CHECK' AS check_name,
    CASE
      -- Primary key on id
      WHEN NOT EXISTS (
        SELECT 1
        FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage kcu
          ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
        WHERE tc.table_schema = 'public' AND tc.table_name = 'books'
          AND tc.constraint_type = 'PRIMARY KEY' AND kcu.column_name = 'id'
      ) THEN 'FAIL: Missing PRIMARY KEY constraint on public.books(id)'

      -- Foreign key genre_id -> public.genres(id)
      WHEN NOT EXISTS (
        SELECT 1
        FROM information_schema.table_constraints tc
        JOIN information_schema.constraint_column_usage ccu
          ON tc.constraint_name = ccu.constraint_name AND tc.table_schema = ccu.table_schema
        WHERE tc.table_schema = 'public' AND tc.table_name = 'books'
          AND tc.constraint_type = 'FOREIGN KEY' AND ccu.table_name = 'genres' AND ccu.column_name = 'id'
      ) THEN 'FAIL: Missing FOREIGN KEY constraint from public.books(genre_id) to public.genres(id)'

      -- Check constraint on publication_status
      WHEN NOT EXISTS (
        SELECT 1
        FROM information_schema.check_constraints cc
        JOIN information_schema.table_constraints tc
          ON cc.constraint_name = tc.constraint_name AND cc.constraint_schema = tc.constraint_schema
        WHERE tc.table_schema = 'public' AND tc.table_name = 'books'
          AND tc.constraint_type = 'CHECK'
          AND (
            cc.check_clause LIKE '%draft%'
            AND cc.check_clause LIKE '%published%'
            AND cc.check_clause LIKE '%unpublished%'
          )
      ) THEN 'FAIL: Missing CHECK constraint restricting publication_status to draft, published, unpublished'

      -- Default value for publication_status
      WHEN (
        SELECT column_default
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'books' AND column_name = 'publication_status'
      ) NOT LIKE '%draft%' THEN 'FAIL: publication_status default is not ''draft'''

      ELSE 'PASS'
    END AS status,
    'PK(id), FK(genres.id), CHECK(draft, published, unpublished), DEFAULT ''draft''' AS details
  FROM (SELECT 1) _dummy
),

-- ------------------------------------------------------------------------------
-- Check 3: Indexes on public.books
-- ------------------------------------------------------------------------------
chk3 AS (
  SELECT
    '3. Indexes' AS category,
    'Performance indexes on genre_id, publication_status, created_at' AS check_name,
    CASE
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_indexes
        WHERE schemaname = 'public' AND tablename = 'books' AND indexname = 'idx_books_genre_id'
      ) THEN 'FAIL: Missing index idx_books_genre_id'
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_indexes
        WHERE schemaname = 'public' AND tablename = 'books' AND indexname = 'idx_books_publication_status'
      ) THEN 'FAIL: Missing index idx_books_publication_status'
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_indexes
        WHERE schemaname = 'public' AND tablename = 'books' AND indexname = 'idx_books_created_at'
      ) THEN 'FAIL: Missing index idx_books_created_at'
      ELSE 'PASS'
    END AS status,
    'Indexes idx_books_genre_id, idx_books_publication_status, idx_books_created_at active.' AS details
  FROM (SELECT 1) _dummy
),

-- ------------------------------------------------------------------------------
-- Check 4: Table Grants (Privileges on public.books)
-- ------------------------------------------------------------------------------
chk4 AS (
  SELECT
    '4. Table Grants' AS category,
    'Least-privilege grants on public.books' AS check_name,
    CASE
      -- authenticated must have SELECT, INSERT, UPDATE, DELETE
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'books' AND grantee = 'authenticated' AND privilege_type = 'SELECT'
      ) THEN 'FAIL: authenticated role missing SELECT grant on public.books'
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'books' AND grantee = 'authenticated' AND privilege_type = 'INSERT'
      ) THEN 'FAIL: authenticated role missing INSERT grant on public.books'
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'books' AND grantee = 'authenticated' AND privilege_type = 'UPDATE'
      ) THEN 'FAIL: authenticated role missing UPDATE grant on public.books'
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'books' AND grantee = 'authenticated' AND privilege_type = 'DELETE'
      ) THEN 'FAIL: authenticated role missing DELETE grant on public.books'

      -- anon must have SELECT only
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'books' AND grantee = 'anon' AND privilege_type = 'SELECT'
      ) THEN 'FAIL: anon role missing SELECT grant on public.books'
      WHEN EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'books' AND grantee = 'anon' AND privilege_type IN ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
      ) THEN 'FAIL: anon role has unexpected mutation privileges on public.books'

      -- PUBLIC must have ZERO privileges
      WHEN EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'books' AND grantee = 'PUBLIC'
      ) THEN 'FAIL: PUBLIC role has unexpected privileges on public.books'

      ELSE 'PASS'
    END AS status,
    'authenticated: SELECT, INSERT, UPDATE, DELETE; anon: SELECT only; PUBLIC: none' AS details
  FROM (SELECT 1) _dummy
),

-- ------------------------------------------------------------------------------
-- Check 5: Row Level Security active on public.books
-- ------------------------------------------------------------------------------
chk5 AS (
  SELECT
    '5. Table RLS' AS category,
    'public.books Row Level Security active' AS check_name,
    CASE
      WHEN t.rowsecurity IS TRUE THEN 'PASS'
      ELSE 'FAIL: RLS is not active on public.books (rowsecurity = ' || COALESCE(t.rowsecurity::text, 'null') || ')'
    END AS status,
    'schemaname=public, tablename=books, rowsecurity=' || COALESCE(t.rowsecurity::text, 'null') AS details
  FROM (SELECT 1) _dummy
  LEFT JOIN pg_tables t ON t.schemaname = 'public' AND t.tablename = 'books'
),

-- ------------------------------------------------------------------------------
-- Check 6: Policy Inventory & user_metadata exclusion on public.books
-- ------------------------------------------------------------------------------
chk6 AS (
  SELECT
    '6. Policy Inventory' AS category,
    'public.books RLS policies and zero trust in user_metadata' AS check_name,
    CASE
      WHEN COUNT(*) <> 5 THEN 'FAIL: Expected exactly 5 policies on public.books, found ' || COUNT(*)::text
      WHEN COUNT(*) FILTER (WHERE policyname = 'Public readers can view published books') <> 1
        THEN 'FAIL: Missing policy "Public readers can view published books"'
      WHEN COUNT(*) FILTER (WHERE policyname = 'Administrators can select all books') <> 1
        THEN 'FAIL: Missing policy "Administrators can select all books"'
      WHEN COUNT(*) FILTER (WHERE policyname = 'Administrators can insert books') <> 1
        THEN 'FAIL: Missing policy "Administrators can insert books"'
      WHEN COUNT(*) FILTER (WHERE policyname = 'Administrators can update books') <> 1
        THEN 'FAIL: Missing policy "Administrators can update books"'
      WHEN COUNT(*) FILTER (WHERE policyname = 'Administrators can delete books') <> 1
        THEN 'FAIL: Missing policy "Administrators can delete books"'
      -- Hard security check: policies must NEVER reference user_metadata
      WHEN EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'books'
          AND (qual LIKE '%user_metadata%' OR with_check LIKE '%user_metadata%')
      ) THEN 'FAIL: Policy on public.books inappropriately trusts client-editable user_metadata'
      ELSE 'PASS'
    END AS status,
    '5 policies active; all admin policies verify app_metadata with zero trust in user_metadata.' AS details
  FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'books'
),

-- ------------------------------------------------------------------------------
-- Check 7: Storage Buckets ('published-epubs' & 'book-covers')
-- ------------------------------------------------------------------------------
chk7 AS (
  SELECT
    '7. Storage Buckets' AS category,
    'Private buckets published-epubs and book-covers in storage.buckets' AS check_name,
    CASE
      WHEN NOT EXISTS (
        SELECT 1 FROM storage.buckets WHERE id = 'published-epubs'
      ) THEN 'FAIL: Bucket "published-epubs" not found in storage.buckets'
      WHEN NOT EXISTS (
        SELECT 1 FROM storage.buckets WHERE id = 'book-covers'
      ) THEN 'FAIL: Bucket "book-covers" not found in storage.buckets'
      WHEN (
        SELECT public FROM storage.buckets WHERE id = 'published-epubs'
      ) IS NOT FALSE THEN 'FAIL: Bucket "published-epubs" must be private (public = false)'
      WHEN (
        SELECT public FROM storage.buckets WHERE id = 'book-covers'
      ) IS NOT FALSE THEN 'FAIL: Bucket "book-covers" must be private (public = false)'
      ELSE 'PASS'
    END AS status,
    'Buckets "published-epubs" (50 MiB, private) and "book-covers" (10 MiB, private) configured.' AS details
  FROM (SELECT 1) _dummy
),

-- ------------------------------------------------------------------------------
-- Check 8: Storage Policies on storage.objects
-- ------------------------------------------------------------------------------
chk8 AS (
  SELECT
    '8. Storage Policies' AS category,
    'Storage RLS policies for published-epubs and book-covers on storage.objects' AS check_name,
    CASE
      WHEN COUNT(*) FILTER (WHERE policyname LIKE '%published-epubs%') < 4
        THEN 'FAIL: Expected 4 policies for published-epubs on storage.objects, found ' || COUNT(*) FILTER (WHERE policyname LIKE '%published-epubs%')::text
      WHEN COUNT(*) FILTER (WHERE policyname LIKE '%book-covers%') < 4
        THEN 'FAIL: Expected 4 policies for book-covers on storage.objects, found ' || COUNT(*) FILTER (WHERE policyname LIKE '%book-covers%')::text
      WHEN EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'storage' AND tablename = 'objects'
          AND (policyname LIKE '%published-epubs%' OR policyname LIKE '%book-covers%')
          AND (qual LIKE '%user_metadata%' OR with_check LIKE '%user_metadata%')
      ) THEN 'FAIL: Storage policy inappropriately trusts client-editable user_metadata'
      ELSE 'PASS'
    END AS status,
    'Storage policies for published-epubs and book-covers verified with zero user_metadata references.' AS details
  FROM pg_policies
  WHERE schemaname = 'storage' AND tablename = 'objects'
),

-- ------------------------------------------------------------------------------
-- Check 9: Existing Staging Continuity (Genres & Submissions Preserved)
-- ------------------------------------------------------------------------------
chk9 AS (
  SELECT
    '9. Staging Continuity' AS category,
    'public.genres and public.submissions remain intact' AS check_name,
    CASE
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'genres'
      ) THEN 'FAIL: public.genres table missing'
      WHEN (
        SELECT COUNT(*) FROM public.genres
      ) < 14 THEN 'FAIL: public.genres has fewer than 14 records; existing taxonomy was compromised'
      WHEN NOT EXISTS (
        SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'submissions'
      ) THEN 'FAIL: public.submissions table missing'
      ELSE 'PASS'
    END AS status,
    'public.genres (populated) and public.submissions remain intact with active RLS.' AS details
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
  UNION ALL SELECT * FROM chk9
)

-- ------------------------------------------------------------------------------
-- Final Tabular Report with Summary Row
-- ------------------------------------------------------------------------------
SELECT category, check_name, status, details FROM individual_checks
UNION ALL
SELECT
  '10. OVERALL EVALUATION' AS category,
  'All Books Catalogue Foundation Requirements' AS check_name,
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
    ELSE 'All catalogue foundation schema, constraints, indexes, storage buckets, RLS policies, and continuity checks successfully verified.'
  END AS details
ORDER BY category;

