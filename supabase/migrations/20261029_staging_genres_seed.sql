-- ==============================================================================
-- Manuscript Admin — Staging Genres Seed Script
-- Migration: 20261029_staging_genres_seed.sql
-- Environment Target: STAGING ONLY (Supabase project reference: xsykxqeygozpqcsqskhp)
-- ==============================================================================
--
-- CRITICAL ENVIRONMENT NOTICES:
-- 1. STAGING ONLY — DO NOT APPLY TO PRODUCTION:
--    This seed script is strictly intended for the staging environment (xsykxqeygozpqcsqskhp).
--    Do NOT run this script against the production database (cofybuofqgyasyyqitwc).
--
-- 2. PREREQUISITE:
--    Assumes `supabase/migrations/20261029_staging_genres_foundation.sql` has been
--    applied in Staging, so that `public.genres` exists with primary key, unique
--    constraints on `name` and `slug`, RLS policies, and table grants.
--
-- 3. SCOPE & GENRE INVENTORY:
--    - Seeds all 14 verified Production genres:
--        * Adventure (adventure)
--        * Biography (biography)
--        * Drama (drama)
--        * Educational (educational)
--        * Fantasy (fantasy)
--        * History (history)
--        * Horror (horror)
--        * Mystery (mystery)
--        * Non Fiction (non-fiction)
--        * Religious (religious)
--        * Romance (romance)
--        * Science Fiction (science-fiction)
--        * Thriller (thriller)
--        * Tragedy (tragedy)
--    - Preserves existing Staging genres:
--        * Epic Fantasy (epic-fantasy)
--        * Poetry (poetry)
--        * Science Fiction (science-fiction)
--    - Total resulting distinct genres in Staging: 16 (14 Production + 2 Staging-only).
--
-- 4. CONFLICT HANDLING & DATA SAFETY:
--    - Uses `ON CONFLICT (name) DO NOTHING`.
--    - Strictly non-mutating on existing rows: existing genre IDs, slugs, and created_at timestamps remain untouched.
--    - Never deletes, truncates, or drops any data or schema objects.
--    - Completely idempotent and safe to execute multiple times.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Preflight Validation
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'genres'
  ) THEN
    RAISE EXCEPTION 'Preflight Check Failed: Table public.genres does not exist in this database. Please apply 20261029_staging_genres_foundation.sql before running this seed script.';
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 2. Conflict-Safe Seed Insertion
-- ------------------------------------------------------------------------------
-- Inserts all 14 verified Production genres and preserves existing Staging genres.
-- If a genre already exists by name, it is left completely untouched (DO NOTHING),
-- preserving its existing ID, slug, and created_at timestamp.
INSERT INTO public.genres (name, slug)
VALUES
  ('Adventure', 'adventure'),
  ('Biography', 'biography'),
  ('Drama', 'drama'),
  ('Educational', 'educational'),
  ('Epic Fantasy', 'epic-fantasy'),
  ('Fantasy', 'fantasy'),
  ('History', 'history'),
  ('Horror', 'horror'),
  ('Mystery', 'mystery'),
  ('Non Fiction', 'non-fiction'),
  ('Poetry', 'poetry'),
  ('Religious', 'religious'),
  ('Romance', 'romance'),
  ('Science Fiction', 'science-fiction'),
  ('Thriller', 'thriller'),
  ('Tragedy', 'tragedy')
ON CONFLICT (name) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 3. Verification & Inventory Query
-- ------------------------------------------------------------------------------
-- Lists all genres alphabetically by name, showing row number, id, name, slug,
-- created_at timestamp, and the overall total count across all rows.
SELECT
  row_number() OVER (ORDER BY name ASC) AS row_num,
  name,
  slug,
  id,
  created_at,
  count(*) OVER () AS total_count
FROM public.genres
ORDER BY name ASC;
