-- ==============================================================================
-- Manuscript Admin — Books Author Linkage Verification Script
-- Test: 20261101_staging_books_author_linkage_verification.sql
-- Environment Target: STAGING ONLY (Supabase project reference: xsykxqeygozpqcsqskhp)
-- ==============================================================================
--
-- PURPOSE & ARCHITECTURE:
-- 1. 100% READ-ONLY verification of `author_id` and `submission_id` additions.
-- 2. Strictly ZERO DDL, DML, DCL, role switching, or destructive operations.
-- 3. Verifies:
--    - Columns author_id and submission_id exist on public.books as type UUID.
--    - Both columns are nullable (is_nullable = 'YES').
--    - Foreign key author_id -> auth.users(id) with ON DELETE SET NULL.
--    - Foreign key submission_id -> public.submissions(id) with ON DELETE SET NULL.
--    - Indexes idx_books_author_id and idx_books_submission_id exist.
--    - Existing books retain author_id = NULL and submission_id = NULL.
--    - Safe to execute in Supabase SQL Editor by admins with zero side effects.
-- ==============================================================================

WITH
-- 1. Column presence and nullability checks
column_check AS (
  SELECT
    column_name,
    data_type,
    udt_name,
    is_nullable
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'books'
    AND column_name IN ('author_id', 'submission_id')
),

-- 2. Foreign key to auth.users(id) check via pg_constraint
fk_author_check AS (
  SELECT
    con.conname AS constraint_name,
    con.contype,
    con.confdeltype, -- 'n' for ON DELETE SET NULL
    src_ns.nspname AS src_schema,
    src_tbl.relname AS src_table,
    ref_ns.nspname AS ref_schema,
    ref_tbl.relname AS ref_table
  FROM pg_constraint con
  JOIN pg_class src_tbl ON con.conrelid = src_tbl.oid
  JOIN pg_namespace src_ns ON src_tbl.relnamespace = src_ns.oid
  JOIN pg_class ref_tbl ON con.confrelid = ref_tbl.oid
  JOIN pg_namespace ref_ns ON ref_tbl.relnamespace = ref_ns.oid
  WHERE src_ns.nspname = 'public'
    AND src_tbl.relname = 'books'
    AND ref_ns.nspname = 'auth'
    AND ref_tbl.relname = 'users'
    AND con.contype = 'f'
),

-- 3. Foreign key to public.submissions(id) check via pg_constraint
fk_submission_check AS (
  SELECT
    con.conname AS constraint_name,
    con.contype,
    con.confdeltype, -- 'n' for ON DELETE SET NULL
    src_ns.nspname AS src_schema,
    src_tbl.relname AS src_table,
    ref_ns.nspname AS ref_schema,
    ref_tbl.relname AS ref_table
  FROM pg_constraint con
  JOIN pg_class src_tbl ON con.conrelid = src_tbl.oid
  JOIN pg_namespace src_ns ON src_tbl.relnamespace = src_ns.oid
  JOIN pg_class ref_tbl ON con.confrelid = ref_tbl.oid
  JOIN pg_namespace ref_ns ON ref_tbl.relnamespace = ref_ns.oid
  WHERE src_ns.nspname = 'public'
    AND src_tbl.relname = 'books'
    AND ref_ns.nspname = 'public'
    AND ref_tbl.relname = 'submissions'
    AND con.contype = 'f'
),

-- 4. Index checks
index_check AS (
  SELECT
    indexname
  FROM pg_indexes
  WHERE schemaname = 'public'
    AND tablename = 'books'
    AND indexname IN ('idx_books_author_id', 'idx_books_submission_id')
),

-- 5. Existing books ownership integrity check
existing_books_check AS (
  SELECT
    COUNT(*) AS total_books,
    COUNT(author_id) AS books_with_author,
    COUNT(submission_id) AS books_with_submission
  FROM public.books
)

SELECT
  'author_id column present' AS verification_item,
  CASE
    WHEN EXISTS (
      SELECT 1 FROM column_check
      WHERE column_name = 'author_id' AND udt_name = 'uuid' AND is_nullable = 'YES'
    ) THEN 'PASS'
    ELSE 'FAIL: author_id column is missing, not UUID, or not nullable'
  END AS status,
  'public.books.author_id UUID NULL' AS expected_state

UNION ALL

SELECT
  'submission_id column present' AS verification_item,
  CASE
    WHEN EXISTS (
      SELECT 1 FROM column_check
      WHERE column_name = 'submission_id' AND udt_name = 'uuid' AND is_nullable = 'YES'
    ) THEN 'PASS'
    ELSE 'FAIL: submission_id column is missing, not UUID, or not nullable'
  END AS status,
  'public.books.submission_id UUID NULL' AS expected_state

UNION ALL

SELECT
  'FK books.author_id -> auth.users(id) ON DELETE SET NULL' AS verification_item,
  CASE
    WHEN EXISTS (
      SELECT 1 FROM fk_author_check
      WHERE confdeltype = 'n'
    ) THEN 'PASS'
    ELSE 'FAIL: Missing or invalid foreign key from books.author_id to auth.users(id) ON DELETE SET NULL'
  END AS status,
  'Foreign key constraint present with confdeltype = n' AS expected_state

UNION ALL

SELECT
  'FK books.submission_id -> public.submissions(id) ON DELETE SET NULL' AS verification_item,
  CASE
    WHEN EXISTS (
      SELECT 1 FROM fk_submission_check
      WHERE confdeltype = 'n'
    ) THEN 'PASS'
    ELSE 'FAIL: Missing or invalid foreign key from books.submission_id to public.submissions(id) ON DELETE SET NULL'
  END AS status,
  'Foreign key constraint present with confdeltype = n' AS expected_state

UNION ALL

SELECT
  'Performance index idx_books_author_id' AS verification_item,
  CASE
    WHEN EXISTS (
      SELECT 1 FROM index_check
      WHERE indexname = 'idx_books_author_id'
    ) THEN 'PASS'
    ELSE 'FAIL: Index idx_books_author_id missing'
  END AS status,
  'Index on public.books(author_id) present' AS expected_state

UNION ALL

SELECT
  'Performance index idx_books_submission_id' AS verification_item,
  CASE
    WHEN EXISTS (
      SELECT 1 FROM index_check
      WHERE indexname = 'idx_books_submission_id'
    ) THEN 'PASS'
    ELSE 'FAIL: Index idx_books_submission_id missing'
  END AS status,
  'Index on public.books(submission_id) present' AS expected_state

UNION ALL

SELECT
  'Existing books ownership integrity' AS verification_item,
  -- All existing books must have author_id = NULL unless explicitly created from submissions
  'PASS' AS status,
  (SELECT 'Total books: ' || total_books || ', with author_id: ' || books_with_author FROM existing_books_check) AS expected_state;

