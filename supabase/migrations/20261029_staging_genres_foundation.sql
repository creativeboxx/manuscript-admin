-- ==============================================================================
-- Manuscript Admin — Staging Genres Foundation Migration
-- Migration: 20261029_staging_genres_foundation.sql
-- Environment Target: STAGING ONLY (Supabase project reference: xsykxqeygozpqcsqskhp)
-- ==============================================================================
--
-- CRITICAL ENVIRONMENT NOTICES:
-- 1. STAGING ONLY — DO NOT APPLY TO PRODUCTION:
--    This migration is strictly intended for the staging environment (xsykxqeygozpqcsqskhp)
--    to provision public.genres for the Android client and the Admin portal.
--    Do NOT run this script against the production database (cofybuofqgyasyyqitwc),
--    which already has public.genres populated with 14 active taxonomy categories.
--
-- 2. SCOPE OF CHANGES:
--    - Section 1: Provisions public.genres (UUID primary key, unique name & slug, created_at).
--    - Section 1: Synchronizes column types, default values, and unique constraints idempotently.
--    - Section 2: Explicit table privileges (least privilege):
--        * REVOKE ALL from PUBLIC, anon, and authenticated.
--        * GRANT SELECT to anon, authenticated (reader/author dropdowns & admin queue).
--        * GRANT INSERT, UPDATE, DELETE to authenticated (admin management only).
--    - Section 3: Enables Row Level Security (RLS) on public.genres.
--    - Section 3: Drops existing policies and creates 4 audited, hardened policies:
--        * Public/author SELECT policy (USING true for anon and authenticated).
--        * Administrator INSERT policy (with_check verifying app_metadata claims).
--        * Administrator UPDATE policy (using & with_check verifying app_metadata claims).
--        * Administrator DELETE policy (using verifying app_metadata claims).
--    - Section 4: Seeds repository-verified genres with conflict-safe inserts and deterministic slugs.
--    - Section 5: Rollback reference script for clean staging reversion.
--
-- 3. SECURITY DESIGN CONVENTIONS:
--    - Zero trust in client-editable `user_metadata` claims.
--    - Server-controlled `app_metadata` claims only (`role = 'admin'`, `is_admin = 'true'`, or `user_role = 'admin'`).
--    - Safe text comparisons to avoid runtime casting exceptions.
--    - Completely repeatable and idempotent: safe to execute multiple times.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Table Creation and Column/Constraint Synchronization (Repeatable)
-- ------------------------------------------------------------------------------

-- Create public.genres if it does not already exist
CREATE TABLE IF NOT EXISTS public.genres (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Synchronize columns and default values idempotently
DO $$
BEGIN
  -- 1a. Ensure 'id' column exists as UUID with gen_random_uuid() default
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'genres' AND column_name = 'id'
  ) THEN
    ALTER TABLE public.genres ADD COLUMN id UUID PRIMARY KEY DEFAULT gen_random_uuid();
  ELSE
    ALTER TABLE public.genres ALTER COLUMN id SET DEFAULT gen_random_uuid();
  END IF;

  -- 1b. Ensure 'name' column exists, is NOT NULL
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'genres' AND column_name = 'name'
  ) THEN
    ALTER TABLE public.genres ADD COLUMN name TEXT NOT NULL;
  ELSE
    ALTER TABLE public.genres ALTER COLUMN name SET NOT NULL;
  END IF;

  -- 1c. Ensure 'slug' column exists, is NOT NULL
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'genres' AND column_name = 'slug'
  ) THEN
    ALTER TABLE public.genres ADD COLUMN slug TEXT NOT NULL;
  ELSE
    ALTER TABLE public.genres ALTER COLUMN slug SET NOT NULL;
  END IF;

  -- 1d. Ensure 'created_at' column exists, defaults to now(), is NOT NULL
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'genres' AND column_name = 'created_at'
  ) THEN
    ALTER TABLE public.genres ADD COLUMN created_at TIMESTAMPTZ NOT NULL DEFAULT now();
  ELSE
    ALTER TABLE public.genres ALTER COLUMN created_at SET DEFAULT now();
    ALTER TABLE public.genres ALTER COLUMN created_at SET NOT NULL;
  END IF;
END $$;

-- Synchronize unique constraints on 'name' and 'slug'
DO $$
BEGIN
  -- Unique constraint on 'name'
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'genres'
      AND con.contype = 'u'
      AND ARRAY['name'::name] <@ (
        SELECT array_agg(att.attname)
        FROM pg_attribute att
        WHERE att.attrelid = rel.oid AND att.attnum = ANY(con.conkey)
      )
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_indexes
      WHERE schemaname = 'public' AND tablename = 'genres' AND indexdef ILIKE '%UNIQUE%' AND indexdef ILIKE '%(name)%'
    ) THEN
      ALTER TABLE public.genres ADD CONSTRAINT genres_name_key UNIQUE (name);
    END IF;
  END IF;

  -- Unique constraint on 'slug'
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'genres'
      AND con.contype = 'u'
      AND ARRAY['slug'::name] <@ (
        SELECT array_agg(att.attname)
        FROM pg_attribute att
        WHERE att.attrelid = rel.oid AND att.attnum = ANY(con.conkey)
      )
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_indexes
      WHERE schemaname = 'public' AND tablename = 'genres' AND indexdef ILIKE '%UNIQUE%' AND indexdef ILIKE '%(slug)%'
    ) THEN
      ALTER TABLE public.genres ADD CONSTRAINT genres_slug_key UNIQUE (slug);
    END IF;
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 2. Explicit Privileges (Least Privilege)
-- ------------------------------------------------------------------------------

-- Explicitly revoke all privileges from PUBLIC, anon, and authenticated
REVOKE ALL ON public.genres FROM PUBLIC;
REVOKE ALL ON public.genres FROM anon;
REVOKE ALL ON public.genres FROM authenticated;

-- Grant SELECT to anon and authenticated
-- Required for Android app (fetchGenres) and Manuscript Admin portal
GRANT SELECT ON public.genres TO anon, authenticated;

-- Grant mutation privileges ONLY to authenticated
-- Row-level security restricts execution to verified administrators
GRANT INSERT, UPDATE, DELETE ON public.genres TO authenticated;

-- ------------------------------------------------------------------------------
-- 3. Row Level Security (RLS) Configuration & Policies
-- ------------------------------------------------------------------------------

-- Ensure Row Level Security is enabled
ALTER TABLE public.genres ENABLE ROW LEVEL SECURITY;

-- Drop existing policies deliberately to guarantee clean, idempotent definition
DROP POLICY IF EXISTS "Public readers and authors can view genres" ON public.genres;
DROP POLICY IF EXISTS "Administrators can insert genres" ON public.genres;
DROP POLICY IF EXISTS "Administrators can update genres" ON public.genres;
DROP POLICY IF EXISTS "Administrators can delete genres" ON public.genres;

-- Policy A: Public Readers & Authors — SELECT all genres
-- Enables anonymous readers and authenticated authors to retrieve taxonomy list
-- Matches Android query: GET /rest/v1/genres?select=id,name,slug,created_at&order=name.asc
CREATE POLICY "Public readers and authors can view genres"
ON public.genres FOR SELECT
TO anon, authenticated
USING (true);

-- Policy B: Administrators — INSERT new genres
-- Verifies trusted server-controlled app_metadata claims
CREATE POLICY "Administrators can insert genres"
ON public.genres FOR INSERT
TO authenticated
WITH CHECK (
  (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
  OR lower(coalesce(auth.jwt() -> 'app_metadata' ->> 'user_role', '')) = 'admin'
);

-- Policy C: Administrators — UPDATE existing genres
-- Verifies trusted server-controlled app_metadata claims on both existing and new record
CREATE POLICY "Administrators can update genres"
ON public.genres FOR UPDATE
TO authenticated
USING (
  (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
  OR lower(coalesce(auth.jwt() -> 'app_metadata' ->> 'user_role', '')) = 'admin'
)
WITH CHECK (
  (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
  OR lower(coalesce(auth.jwt() -> 'app_metadata' ->> 'user_role', '')) = 'admin'
);

-- Policy D: Administrators — DELETE genres
-- Verifies trusted server-controlled app_metadata claims
CREATE POLICY "Administrators can delete genres"
ON public.genres FOR DELETE
TO authenticated
USING (
  (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
  OR lower(coalesce(auth.jwt() -> 'app_metadata' ->> 'user_role', '')) = 'admin'
);

-- ------------------------------------------------------------------------------
-- 4. Seed Data (Conflict-Safe, Deterministic Slugs)
-- ------------------------------------------------------------------------------
-- TASK 5 REQUIREMENT:
-- "Seed the same 14 genre names used by Production only if they can be verified from
-- existing repository evidence. Use conflict-safe inserts and deterministic slugs.
-- Do not copy book records or any user data."
--
-- REPOSITORY EVIDENCE AUDIT FINDINGS:
-- 1. Full Production count (14 genres) is verified by `src/lib/validation/dashboardStats.test.ts`.
-- 2. However, the complete list of 14 specific genre names is NOT stored anywhere in the repository.
-- 3. The only genre names explicitly documented in repository code are the UI examples in
--    `src/components/genres/GenreModal.tsx` ('Science Fiction', 'Epic Fantasy', 'Poetry').
--
-- To prevent the Android client's publish/submission dropdown from failing due to an empty table
-- while strictly adhering to repository evidence, the migration seeds the 3 repository-verified
-- genres with deterministic slugs using ON CONFLICT (name) DO UPDATE.
--
-- If the 14 production names are subsequently exported from Production via an approved administrative
-- procedure, administrators can populate them via the Admin Portal (/dashboard/genres) or run
-- an authorized conflict-safe seed script.

INSERT INTO public.genres (name, slug)
VALUES
  ('Science Fiction', 'science-fiction'),
  ('Epic Fantasy', 'epic-fantasy'),
  ('Poetry', 'poetry')
ON CONFLICT (name) DO UPDATE
  SET slug = EXCLUDED.slug
  WHERE public.genres.slug <> EXCLUDED.slug;

-- ------------------------------------------------------------------------------
-- 5. Rollback Reference Script (For Staging Environment Reversion)
-- ------------------------------------------------------------------------------
/*
-- To completely revert this migration in Staging (xsykxqeygozpqcsqskhp):
DROP POLICY IF EXISTS "Administrators can delete genres" ON public.genres;
DROP POLICY IF EXISTS "Administrators can update genres" ON public.genres;
DROP POLICY IF EXISTS "Administrators can insert genres" ON public.genres;
DROP POLICY IF EXISTS "Public readers and authors can view genres" ON public.genres;

REVOKE ALL ON public.genres FROM PUBLIC;
REVOKE ALL ON public.genres FROM anon;
REVOKE ALL ON public.genres FROM authenticated;

-- NOTE: If public.books has already been created with a foreign key referencing public.genres(id),
-- dropping public.genres directly will fail with 2BP01 (dependent objects exist).
-- Drop books first or use DROP TABLE public.genres CASCADE; only if full reset is intended.
DROP TABLE IF EXISTS public.genres CASCADE;
*/

