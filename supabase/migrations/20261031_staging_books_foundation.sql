-- ==============================================================================
-- Manuscript Admin — Staging Catalogue Foundation Migration
-- Migration: 20261031_staging_books_foundation.sql
-- Environment Target: STAGING ONLY (Supabase project reference: xsykxqeygozpqcsqskhp)
-- ==============================================================================
--
-- CRITICAL ENVIRONMENT NOTICES:
-- 1. STAGING ONLY — DO NOT APPLY TO PRODUCTION:
--    This migration is strictly intended for the Staging environment (xsykxqeygozpqcsqskhp)
--    to provision the catalogue foundation (public.books, storage buckets, and RLS).
--    Do NOT run this script against the Production database (cofybuofqgyasyyqitwc),
--    which already has public.books populated with catalogue records.
--
-- 2. PURPOSE & ARCHITECTURE:
--    - Provisions `public.books` with the verified 12-column schema required by
--      Manuscript Admin and the Android reader client.
--    - Configures private Storage buckets `published-epubs` and `book-covers`.
--    - Enforces hardened Row Level Security (RLS) on `public.books` and `storage.objects`:
--      * Readers (anon and authenticated) can only read published books.
--      * Verified administrators (via trusted `app_metadata`) manage catalogue records.
--      * Ordinary authenticated users cannot insert, modify, or delete catalogue books.
--      * Client-editable `user_metadata` is strictly NEVER trusted.
--    - Preserves existing `public.genres`, `public.submissions`, and `'submission-epubs'`.
--    - Completely idempotent and safe to rerun.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. Preflight Audit: Verify Prerequisites & Environment Integrity
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  -- 0a. Verify prerequisite table public.genres exists
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'genres'
  ) THEN
    RAISE EXCEPTION 'Preflight Halted: Prerequisite table public.genres does not exist. Apply 20261029_staging_genres_foundation.sql before running this migration.';
  END IF;

  -- 0b. Verify Staging submissions table exists
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'submissions'
  ) THEN
    RAISE EXCEPTION 'Preflight Halted: Expected table public.submissions does not exist. Ensure Staging submissions foundation is applied.';
  END IF;

  -- 0c. Validate existing public.books columns if table already exists
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'books'
  ) THEN
    -- Check that if id column exists, it is of type uuid
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'books'
        AND column_name = 'id' AND udt_name <> 'uuid'
    ) THEN
      RAISE EXCEPTION 'Preflight Halted: Existing public.books.id is not of type UUID. Manual intervention required.';
    END IF;
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. Storage: Private Buckets Configuration ('published-epubs' & 'book-covers')
-- ------------------------------------------------------------------------------
-- Configure private bucket for EPUB manuscripts (50 MiB limit)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'published-epubs',
  'published-epubs',
  false,
  52428800, -- 50 MiB (52,428,800 bytes)
  ARRAY['application/epub+zip', 'application/zip']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = COALESCE(storage.buckets.file_size_limit, 52428800),
  allowed_mime_types = COALESCE(
    NULLIF(storage.buckets.allowed_mime_types, '{}'::text[]),
    ARRAY['application/epub+zip', 'application/zip']::text[]
  );

-- Configure private bucket for book cover images (10 MiB limit)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'book-covers',
  'book-covers',
  false,
  10485760, -- 10 MiB (10,485,760 bytes)
  ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = COALESCE(storage.buckets.file_size_limit, 10485760),
  allowed_mime_types = COALESCE(
    NULLIF(storage.buckets.allowed_mime_types, '{}'::text[]),
    ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
  );

-- ------------------------------------------------------------------------------
-- 2. Storage Policies on storage.objects (Hardened Admin Access)
-- ------------------------------------------------------------------------------
-- Clean up existing book storage policies for idempotence
DROP POLICY IF EXISTS "Admin select published-epubs" ON storage.objects;
DROP POLICY IF EXISTS "Admin insert published-epubs" ON storage.objects;
DROP POLICY IF EXISTS "Admin update published-epubs" ON storage.objects;
DROP POLICY IF EXISTS "Admin delete published-epubs" ON storage.objects;

DROP POLICY IF EXISTS "Admin select book-covers" ON storage.objects;
DROP POLICY IF EXISTS "Admin insert book-covers" ON storage.objects;
DROP POLICY IF EXISTS "Admin update book-covers" ON storage.objects;
DROP POLICY IF EXISTS "Admin delete book-covers" ON storage.objects;

-- 2a. published-epubs Storage Policies
CREATE POLICY "Admin select published-epubs"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'published-epubs'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
    OR lower(auth.jwt() -> 'app_metadata' ->> 'user_role') = 'admin'
  )
);

CREATE POLICY "Admin insert published-epubs"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'published-epubs'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
    OR lower(auth.jwt() -> 'app_metadata' ->> 'user_role') = 'admin'
  )
);

CREATE POLICY "Admin update published-epubs"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'published-epubs'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
    OR lower(auth.jwt() -> 'app_metadata' ->> 'user_role') = 'admin'
  )
)
WITH CHECK (
  bucket_id = 'published-epubs'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
    OR lower(auth.jwt() -> 'app_metadata' ->> 'user_role') = 'admin'
  )
);

CREATE POLICY "Admin delete published-epubs"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'published-epubs'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
    OR lower(auth.jwt() -> 'app_metadata' ->> 'user_role') = 'admin'
  )
);

-- 2b. book-covers Storage Policies
CREATE POLICY "Admin select book-covers"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'book-covers'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
    OR lower(auth.jwt() -> 'app_metadata' ->> 'user_role') = 'admin'
  )
);

CREATE POLICY "Admin insert book-covers"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'book-covers'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
    OR lower(auth.jwt() -> 'app_metadata' ->> 'user_role') = 'admin'
  )
);

CREATE POLICY "Admin update book-covers"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'book-covers'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
    OR lower(auth.jwt() -> 'app_metadata' ->> 'user_role') = 'admin'
  )
)
WITH CHECK (
  bucket_id = 'book-covers'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
    OR lower(auth.jwt() -> 'app_metadata' ->> 'user_role') = 'admin'
  )
);

CREATE POLICY "Admin delete book-covers"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'book-covers'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
    OR lower(auth.jwt() -> 'app_metadata' ->> 'user_role') = 'admin'
  )
);

-- ------------------------------------------------------------------------------
-- 3. Schema: Table public.books
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.books (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  author_name TEXT NOT NULL,
  short_description TEXT NULL,
  cover_path TEXT NULL,
  epub_path TEXT NULL,
  language TEXT NULL,
  genre_id UUID NULL REFERENCES public.genres(id) ON DELETE SET NULL,
  publication_status TEXT NOT NULL DEFAULT 'draft',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at TIMESTAMPTZ NULL,
  CONSTRAINT books_publication_status_check CHECK (publication_status IN ('draft', 'published', 'unpublished'))
);

-- Synchronize missing columns idempotently if table already existed
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'books' AND column_name = 'title'
  ) THEN
    ALTER TABLE public.books ADD COLUMN title TEXT NOT NULL DEFAULT 'Untitled';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'books' AND column_name = 'author_name'
  ) THEN
    ALTER TABLE public.books ADD COLUMN author_name TEXT NOT NULL DEFAULT 'Unknown';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'books' AND column_name = 'short_description'
  ) THEN
    ALTER TABLE public.books ADD COLUMN short_description TEXT NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'books' AND column_name = 'cover_path'
  ) THEN
    ALTER TABLE public.books ADD COLUMN cover_path TEXT NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'books' AND column_name = 'epub_path'
  ) THEN
    ALTER TABLE public.books ADD COLUMN epub_path TEXT NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'books' AND column_name = 'language'
  ) THEN
    ALTER TABLE public.books ADD COLUMN language TEXT NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'books' AND column_name = 'genre_id'
  ) THEN
    ALTER TABLE public.books ADD COLUMN genre_id UUID NULL REFERENCES public.genres(id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'books' AND column_name = 'publication_status'
  ) THEN
    ALTER TABLE public.books ADD COLUMN publication_status TEXT NOT NULL DEFAULT 'draft';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'books' AND column_name = 'created_at'
  ) THEN
    ALTER TABLE public.books ADD COLUMN created_at TIMESTAMPTZ NOT NULL DEFAULT now();
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'books' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.books ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'books' AND column_name = 'published_at'
  ) THEN
    ALTER TABLE public.books ADD COLUMN published_at TIMESTAMPTZ NULL;
  END IF;
END $$;

-- Synchronize constraints idempotently
DO $$
BEGIN
  -- Publication status check constraint
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'books'
      AND constraint_name = 'books_publication_status_check'
  ) THEN
    ALTER TABLE public.books
      ADD CONSTRAINT books_publication_status_check
      CHECK (publication_status IN ('draft', 'published', 'unpublished'));
  END IF;

  -- Foreign key genre_id -> public.genres(id)
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints tc
    JOIN information_schema.constraint_column_usage ccu
      ON tc.constraint_name = ccu.constraint_name AND tc.table_schema = ccu.table_schema
    WHERE tc.table_schema = 'public' AND tc.table_name = 'books'
      AND tc.constraint_type = 'FOREIGN KEY' AND ccu.table_name = 'genres' AND ccu.column_name = 'id'
  ) THEN
    ALTER TABLE public.books
      ADD CONSTRAINT books_genre_id_fkey
      FOREIGN KEY (genre_id) REFERENCES public.genres(id) ON DELETE SET NULL;
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 4. Performance Indexes
-- ------------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_books_genre_id ON public.books(genre_id);
CREATE INDEX IF NOT EXISTS idx_books_publication_status ON public.books(publication_status);
CREATE INDEX IF NOT EXISTS idx_books_created_at ON public.books(created_at DESC);

-- ------------------------------------------------------------------------------
-- 5. Automatic updated_at Trigger
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_books_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS tr_books_updated_at ON public.books;
CREATE TRIGGER tr_books_updated_at
BEFORE UPDATE ON public.books
FOR EACH ROW
EXECUTE FUNCTION public.set_books_updated_at();

-- ------------------------------------------------------------------------------
-- 6. Table Privileges (Least Privilege)
-- ------------------------------------------------------------------------------
REVOKE ALL ON public.books FROM PUBLIC;
REVOKE ALL ON public.books FROM anon;
REVOKE ALL ON public.books FROM authenticated;

-- Public readers & authenticated users need SELECT
GRANT SELECT ON public.books TO anon, authenticated;

-- Catalogue mutations (INSERT, UPDATE, DELETE) granted to authenticated (RLS restricts to admins)
GRANT INSERT, UPDATE, DELETE ON public.books TO authenticated;

-- ------------------------------------------------------------------------------
-- 7. Row Level Security (RLS) Policies on public.books
-- ------------------------------------------------------------------------------
ALTER TABLE public.books ENABLE ROW LEVEL SECURITY;

-- Clean up existing books policies for clean idempotence
DROP POLICY IF EXISTS "Public readers can view published books" ON public.books;
DROP POLICY IF EXISTS "Administrators can select all books" ON public.books;
DROP POLICY IF EXISTS "Administrators can insert books" ON public.books;
DROP POLICY IF EXISTS "Administrators can update books" ON public.books;
DROP POLICY IF EXISTS "Administrators can delete books" ON public.books;

-- 7a. Public Readers: View published books only
CREATE POLICY "Public readers can view published books"
ON public.books FOR SELECT
TO anon, authenticated
USING (
  publication_status = 'published'
);

-- 7b. Administrators: Select all books (draft, published, unpublished)
CREATE POLICY "Administrators can select all books"
ON public.books FOR SELECT
TO authenticated
USING (
  (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
  OR lower(auth.jwt() -> 'app_metadata' ->> 'user_role') = 'admin'
);

-- 7c. Administrators: INSERT new books
CREATE POLICY "Administrators can insert books"
ON public.books FOR INSERT
TO authenticated
WITH CHECK (
  (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
  OR lower(auth.jwt() -> 'app_metadata' ->> 'user_role') = 'admin'
);

-- 7d. Administrators: UPDATE book metadata, asset paths, and publication status
CREATE POLICY "Administrators can update books"
ON public.books FOR UPDATE
TO authenticated
USING (
  (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
  OR lower(auth.jwt() -> 'app_metadata' ->> 'user_role') = 'admin'
)
WITH CHECK (
  (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
  OR lower(auth.jwt() -> 'app_metadata' ->> 'user_role') = 'admin'
);

-- 7e. Administrators: DELETE books
CREATE POLICY "Administrators can delete books"
ON public.books FOR DELETE
TO authenticated
USING (
  (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
  OR lower(auth.jwt() -> 'app_metadata' ->> 'user_role') = 'admin'
);

-- ------------------------------------------------------------------------------
-- 8. Rollback Reference Script (Comments only)
-- ------------------------------------------------------------------------------
-- To revert this migration in Staging if necessary:
-- DROP TRIGGER IF EXISTS tr_books_updated_at ON public.books;
-- DROP FUNCTION IF EXISTS public.set_books_updated_at();
-- DROP TABLE IF EXISTS public.books CASCADE;
-- DELETE FROM storage.buckets WHERE id IN ('published-epubs', 'book-covers');

