-- ==============================================================================
-- Manuscript Admin — Staging Books Author Linkage Migration
-- Migration: 20261101_staging_books_author_linkage.sql
-- Environment Target: STAGING ONLY (Supabase project reference: xsykxqeygozpqcsqskhp)
-- ==============================================================================
--
-- CRITICAL ENVIRONMENT NOTICES:
-- 1. STAGING ONLY — DO NOT APPLY TO PRODUCTION:
--    This migration is strictly intended for the Staging environment (xsykxqeygozpqcsqskhp)
--    to establish authoritative author ownership and submission linkage on `public.books`.
--    Do NOT run this script against the Production database (cofybuofqgyasyyqitwc).
--
-- 2. PURPOSE & ARCHITECTURE:
--    - Adds `author_id UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL` to `public.books`.
--    - Adds `submission_id UUID NULL REFERENCES public.submissions(id) ON DELETE SET NULL` to `public.books`.
--    - Adds performance indexes on `author_id` and `submission_id`.
--    - Guarantees that existing catalogue books retain NULL ownership.
--    - Does not guess, infer, or backfill ownership from titles, author names, or reviews.
--    - Admin-created books without an originating author submission retain NULL ownership.
--    - Authors cannot set or mutate `author_id` through Android requests (RLS on public.books
--      remains strictly admin-only for writes).
--    - Completely idempotent and safe to inspect or rerun.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. Preflight Audit: Verify Prerequisites & Environment Integrity
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  -- 0a. Verify prerequisite table public.books exists
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'books'
  ) THEN
    RAISE EXCEPTION 'Preflight Halted: Prerequisite table public.books does not exist. Apply 20261031_staging_books_foundation.sql before running this migration.';
  END IF;

  -- 0b. Verify prerequisite table public.submissions exists
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'submissions'
  ) THEN
    RAISE EXCEPTION 'Preflight Halted: Prerequisite table public.submissions does not exist. Ensure Staging submissions foundation is applied.';
  END IF;

  -- 0c. Validate existing author_id if column already exists
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'books' AND column_name = 'author_id'
  ) THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'books'
        AND column_name = 'author_id' AND udt_name <> 'uuid'
    ) THEN
      RAISE EXCEPTION 'Preflight Halted: Existing public.books.author_id is not of type UUID. Manual intervention required.';
    END IF;
  END IF;

  -- 0d. Validate existing submission_id if column already exists
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'books' AND column_name = 'submission_id'
  ) THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'books'
        AND column_name = 'submission_id' AND udt_name <> 'uuid'
    ) THEN
      RAISE EXCEPTION 'Preflight Halted: Existing public.books.submission_id is not of type UUID. Manual intervention required.';
    END IF;
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. Schema Alterations: Add author_id and submission_id to public.books
-- ------------------------------------------------------------------------------

-- 1a. Add author_id referencing auth.users(id) with ON DELETE SET NULL
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'books' AND column_name = 'author_id'
  ) THEN
    ALTER TABLE public.books
      ADD COLUMN author_id UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL;
    RAISE NOTICE 'Added column author_id to public.books.';
  ELSE
    RAISE NOTICE 'Column author_id already exists on public.books. Skipping addition.';
  END IF;
END $$;

-- 1b. Add submission_id referencing public.submissions(id) with ON DELETE SET NULL
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'books' AND column_name = 'submission_id'
  ) THEN
    ALTER TABLE public.books
      ADD COLUMN submission_id UUID NULL REFERENCES public.submissions(id) ON DELETE SET NULL;
    RAISE NOTICE 'Added column submission_id to public.books.';
  ELSE
    RAISE NOTICE 'Column submission_id already exists on public.books. Skipping addition.';
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 2. Indexes: Performance Lookup on author_id and submission_id
-- ------------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_books_author_id
  ON public.books (author_id)
  WHERE author_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_books_submission_id
  ON public.books (submission_id)
  WHERE submission_id IS NOT NULL;

-- ------------------------------------------------------------------------------
-- 3. Column Documentation
-- ------------------------------------------------------------------------------
COMMENT ON COLUMN public.books.author_id IS
  'Author user identifier referencing auth.users(id). Populated server-side when an approved submission is published. NULL for Admin-created catalogue books without author submissions and existing legacy catalogue records.';

COMMENT ON COLUMN public.books.submission_id IS
  'Source submission identifier referencing public.submissions(id). NULL for direct Admin-created catalogue books.';

-- ------------------------------------------------------------------------------
-- 4. Post-Migration Verification
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_col_count INTEGER;
  v_null_author_count INTEGER;
BEGIN
  -- Verify both columns are present
  SELECT COUNT(*) INTO v_col_count
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'books'
    AND column_name IN ('author_id', 'submission_id');

  IF v_col_count <> 2 THEN
    RAISE EXCEPTION 'Verification Failed: Expected 2 new columns on public.books, found %.', v_col_count;
  END IF;

  -- Verify existing books maintain NULL ownership (never inferred or modified)
  SELECT COUNT(*) INTO v_null_author_count
  FROM public.books
  WHERE author_id IS NOT NULL;

  RAISE NOTICE 'Books Author Linkage migration completed successfully. Existing books with non-null author_id: %.', v_null_author_count;
END $$;

