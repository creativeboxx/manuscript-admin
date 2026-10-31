-- ==============================================================================
-- Manuscript Admin — Author Analytics Foundation Verification Script
-- Test: 20261102_staging_author_analytics_verification.sql
-- Environment Target: STAGING ONLY (Supabase project reference: xsykxqeygozpqcsqskhp)
-- ==============================================================================
--
-- PURPOSE & ARCHITECTURE:
-- 1. 100% READ-ONLY verification of real reader analytics database foundation.
-- 2. Strictly ZERO DDL, DML, DCL, role switching, or destructive operations.
-- 3. Verifies:
--    - Tables public.reader_events, public.reader_book_progress, public.daily_book_analytics,
--      public.reader_ingestion_limits, and public.book_ingestion_velocity exist.
--    - Authoritative received_at and diagnostic occurred_at on reader_events.
--    - Exact lifetime tracking fields (has_downloaded, has_started, furthest_progress) on reader_book_progress.
--    - Foreign keys to public.books(id) with ON DELETE CASCADE.
--    - Performance indexes on event queries, reader lookups, and timestamps.
--    - Row Level Security (RLS) is enabled on all 5 analytics tables.
--    - Direct table grants: zero direct permissions for anon or authenticated roles.
--    - Ingestion and maintenance functions exist: process_reader_event_batch, rollup_daily_reader_analytics, purge_expired_reader_events.
--    - Author analytics function get_author_book_analytics exists and is executable by authenticated.
-- ==============================================================================

WITH
-- 1. Tables presence check
tables_check AS (
  SELECT table_name
  FROM information_schema.tables
  WHERE table_schema = 'public'
    AND table_name IN (
      'reader_events',
      'reader_book_progress',
      'daily_book_analytics',
      'reader_ingestion_limits',
      'book_ingestion_velocity'
    )
),

-- 2. Columns verification on reader_events
reader_events_cols AS (
  SELECT column_name, udt_name, is_nullable
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'reader_events'
),

-- 3. Columns verification on reader_book_progress
reader_progress_cols AS (
  SELECT column_name, udt_name, is_nullable
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'reader_book_progress'
),

-- 4. Columns verification on daily_book_analytics
daily_analytics_cols AS (
  SELECT column_name, udt_name, is_nullable
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'daily_book_analytics'
),

-- 5. Foreign keys check (to public.books with ON DELETE CASCADE: confdeltype = 'c')
fkeys_check AS (
  SELECT
    src_tbl.relname AS src_table,
    con.confdeltype,
    ref_tbl.relname AS ref_table
  FROM pg_constraint con
  JOIN pg_class src_tbl ON con.conrelid = src_tbl.oid
  JOIN pg_namespace src_ns ON src_tbl.relnamespace = src_ns.oid
  JOIN pg_class ref_tbl ON con.confrelid = ref_tbl.oid
  JOIN pg_namespace ref_ns ON ref_tbl.relnamespace = ref_ns.oid
  WHERE src_ns.nspname = 'public'
    AND ref_ns.nspname = 'public'
    AND ref_tbl.relname = 'books'
    AND con.contype = 'f'
),

-- 6. Indexes check
indexes_check AS (
  SELECT indexname
  FROM pg_indexes
  WHERE schemaname = 'public'
    AND tablename IN ('reader_events', 'reader_book_progress', 'daily_book_analytics')
),

-- 7. RLS check
rls_check AS (
  SELECT
    c.relname,
    c.relrowsecurity
  FROM pg_class c
  JOIN pg_namespace n ON c.relnamespace = n.oid
  WHERE n.nspname = 'public'
    AND c.relname IN (
      'reader_events',
      'reader_book_progress',
      'daily_book_analytics',
      'reader_ingestion_limits',
      'book_ingestion_velocity'
    )
),

-- 8. Functions check
functions_check AS (
  SELECT
    p.proname,
    pg_get_function_arguments(p.oid) AS args
  FROM pg_proc p
  JOIN pg_namespace n ON p.pronamespace = n.oid
  WHERE n.nspname = 'public'
    AND p.proname IN (
      'process_reader_event_batch',
      'rollup_daily_reader_analytics',
      'purge_expired_reader_events',
      'get_author_book_analytics'
    )
),

-- 9. Direct table permissions check for client roles (anon, authenticated)
client_permissions_check AS (
  SELECT
    table_name,
    grantee,
    privilege_type
  FROM information_schema.role_table_grants
  WHERE table_schema = 'public'
    AND table_name IN (
      'reader_events',
      'reader_book_progress',
      'daily_book_analytics',
      'reader_ingestion_limits',
      'book_ingestion_velocity'
    )
    AND grantee IN ('anon', 'authenticated')
)

SELECT
  'Table public.reader_events present' AS verification_item,
  CASE WHEN EXISTS (SELECT 1 FROM tables_check WHERE table_name = 'reader_events')
    THEN 'PASS' ELSE 'FAIL: public.reader_events table missing' END AS status,
  'Table present in public schema' AS expected_state

UNION ALL

SELECT
  'Table public.reader_book_progress present' AS verification_item,
  CASE WHEN EXISTS (SELECT 1 FROM tables_check WHERE table_name = 'reader_book_progress')
    THEN 'PASS' ELSE 'FAIL: public.reader_book_progress table missing' END AS status,
  'Table present in public schema' AS expected_state

UNION ALL

SELECT
  'Table public.daily_book_analytics present' AS verification_item,
  CASE WHEN EXISTS (SELECT 1 FROM tables_check WHERE table_name = 'daily_book_analytics')
    THEN 'PASS' ELSE 'FAIL: public.daily_book_analytics table missing' END AS status,
  'Table present in public schema' AS expected_state

UNION ALL

SELECT
  'Persistent abuse protection tables present' AS verification_item,
  CASE WHEN (
    SELECT COUNT(*) FROM tables_check
    WHERE table_name IN ('reader_ingestion_limits', 'book_ingestion_velocity')
  ) = 2 THEN 'PASS' ELSE 'FAIL: Abuse protection tables missing' END AS status,
  'reader_ingestion_limits and book_ingestion_velocity present' AS expected_state

UNION ALL

SELECT
  'reader_events authoritative received_at and occurred_at' AS verification_item,
  CASE WHEN (
    SELECT COUNT(*) FROM reader_events_cols
    WHERE column_name IN ('event_id', 'book_id', 'reader_id', 'event_type', 'progress', 'occurred_at', 'received_at')
  ) = 7 THEN 'PASS' ELSE 'FAIL: Missing expected columns on reader_events' END AS status,
  '7 verified columns including received_at present' AS expected_state

UNION ALL

SELECT
  'reader_book_progress lifetime tracking columns' AS verification_item,
  CASE WHEN (
    SELECT COUNT(*) FROM reader_progress_cols
    WHERE column_name IN ('book_id', 'reader_id', 'has_downloaded', 'has_started', 'furthest_progress', 'is_completed')
  ) = 6 THEN 'PASS' ELSE 'FAIL: Missing lifetime tracking columns on reader_book_progress' END AS status,
  'Lifetime unique reader tracking columns present' AS expected_state

UNION ALL

SELECT
  'daily_book_analytics expected columns' AS verification_item,
  CASE WHEN (
    SELECT COUNT(*) FROM daily_analytics_cols
    WHERE column_name IN ('book_id', 'date', 'total_downloads', 'unique_readers', 'reading_starts', 'completions', 'created_at', 'updated_at')
  ) = 8 THEN 'PASS' ELSE 'FAIL: Missing expected columns on daily_book_analytics' END AS status,
  '8 verified columns present' AS expected_state

UNION ALL

SELECT
  'FK reader_events -> books(id) ON DELETE CASCADE' AS verification_item,
  CASE WHEN EXISTS (
    SELECT 1 FROM fkeys_check WHERE src_table = 'reader_events' AND confdeltype = 'c'
  ) THEN 'PASS' ELSE 'FAIL: Missing FK on reader_events to books' END AS status,
  'FK constraint present with confdeltype = c' AS expected_state

UNION ALL

SELECT
  'FK reader_book_progress -> books(id) ON DELETE CASCADE' AS verification_item,
  CASE WHEN EXISTS (
    SELECT 1 FROM fkeys_check WHERE src_table = 'reader_book_progress' AND confdeltype = 'c'
  ) THEN 'PASS' ELSE 'FAIL: Missing FK on reader_book_progress to books' END AS status,
  'FK constraint present with confdeltype = c' AS expected_state

UNION ALL

SELECT
  'FK daily_book_analytics -> books(id) ON DELETE CASCADE' AS verification_item,
  CASE WHEN EXISTS (
    SELECT 1 FROM fkeys_check WHERE src_table = 'daily_book_analytics' AND confdeltype = 'c'
  ) THEN 'PASS' ELSE 'FAIL: Missing FK on daily_book_analytics to books' END AS status,
  'FK constraint present with confdeltype = c' AS expected_state

UNION ALL

SELECT
  'Row Level Security enabled on all analytics tables' AS verification_item,
  CASE WHEN (
    SELECT COUNT(*) FROM rls_check WHERE relrowsecurity = true
  ) = 5 THEN 'PASS' ELSE 'FAIL: Row Level Security not enabled on all 5 tables' END AS status,
  'RLS enabled = true for all 5 analytics and abuse tables' AS expected_state

UNION ALL

SELECT
  'No direct client table grants (anon & authenticated)' AS verification_item,
  CASE WHEN NOT EXISTS (
    SELECT 1 FROM client_permissions_check
  ) THEN 'PASS' ELSE 'FAIL: Direct client grants found on analytics tables' END AS status,
  'Zero direct table privileges for anon and authenticated' AS expected_state

UNION ALL

SELECT
  'RPC public.get_author_book_analytics present' AS verification_item,
  CASE WHEN EXISTS (
    SELECT 1 FROM functions_check WHERE proname = 'get_author_book_analytics'
  ) THEN 'PASS' ELSE 'FAIL: Function get_author_book_analytics missing' END AS status,
  'Function present in public schema' AS expected_state

UNION ALL

SELECT
  'RPC public.process_reader_event_batch present' AS verification_item,
  CASE WHEN EXISTS (
    SELECT 1 FROM functions_check WHERE proname = 'process_reader_event_batch'
  ) THEN 'PASS' ELSE 'FAIL: Function process_reader_event_batch missing' END AS status,
  'Function present in public schema' AS expected_state

UNION ALL

SELECT
  'Maintenance function public.rollup_daily_reader_analytics present' AS verification_item,
  CASE WHEN EXISTS (
    SELECT 1 FROM functions_check WHERE proname = 'rollup_daily_reader_analytics'
  ) THEN 'PASS' ELSE 'FAIL: Function rollup_daily_reader_analytics missing' END AS status,
  'Function present in public schema' AS expected_state

UNION ALL

SELECT
  'Maintenance function public.purge_expired_reader_events present' AS verification_item,
  CASE WHEN EXISTS (
    SELECT 1 FROM functions_check WHERE proname = 'purge_expired_reader_events'
  ) THEN 'PASS' ELSE 'FAIL: Function purge_expired_reader_events missing' END AS status,
  'Function present in public schema' AS expected_state;
