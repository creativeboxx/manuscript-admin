-- ==============================================================================
-- Manuscript — Milestone 1: Supabase Reviews & Ratings Backend
-- Migration: 20261031_staging_reviews_and_ratings.sql
-- Environment Target: STAGING ONLY (Supabase project reference: xsykxqeygozpqcsqskhp)
-- ==============================================================================
--
-- CRITICAL ENVIRONMENT NOTICES:
-- 1. STAGING ONLY — DO NOT APPLY TO PRODUCTION:
--    This migration is strictly intended for the Staging environment (xsykxqeygozpqcsqskhp).
--    Do NOT run this script against the Production database (cofybuofqgyasyyqitwc).
--
-- 2. PURPOSE & ARCHITECTURE:
--    - Creates the foundational table `public.reviews` for eBook reader ratings and reviews.
--    - Enforces strict constraints: rating between 1 and 5, single review per user per eBook
--      via UNIQUE(book_id, user_id), and cascade deletions on parent book and user records.
--    - Configures Row Level Security (RLS) guaranteeing:
--      * Published book reviews are visible to readers (anon and authenticated).
--      * Unpublished/draft book reviews remain strictly private.
--      * Authenticated users can insert, update, and delete ONLY their own reviews.
--      * Users cannot impersonate other reviewers (user_id immutability enforced).
--      * Anonymous users cannot create, edit, or delete reviews.
--      * Verified administrators can view all reviews and moderate/delete abusive reviews.
--    - Establishes authoritative rating aggregation:
--      * View `public.book_rating_aggregates` computing average rating (rounded to 1 decimal),
--        total reviews, and star breakdown (5, 4, 3, 2, 1) dynamically.
--      * RPC function `public.get_book_rating_breakdown(p_book_id UUID)` returning the exact
--        aggregate record for single-book queries without client-side static fallbacks.
--    - Preserves all existing books, submissions, genres, and storage policies.
--    - Completely idempotent and safe to rerun.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. Preflight Audit: Verify Prerequisite Tables
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  -- Verify public.books exists
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'books'
  ) THEN
    RAISE EXCEPTION 'Preflight Audit Halted: Prerequisite table public.books does not exist. Ensure catalogue foundation is applied first.';
  END IF;

  -- Verify publication_status column exists on public.books
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'books' AND column_name = 'publication_status'
  ) THEN
    RAISE EXCEPTION 'Preflight Audit Halted: Column publication_status missing on public.books.';
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. Schema: Table public.reviews
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id UUID NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL,
  review_text TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT reviews_rating_range CHECK (rating >= 1 AND rating <= 5),
  CONSTRAINT reviews_book_user_unique UNIQUE (book_id, user_id)
);

-- Synchronize missing columns if table already existed from earlier prototypes
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'reviews' AND column_name = 'rating'
  ) THEN
    ALTER TABLE public.reviews ADD COLUMN rating INTEGER NOT NULL DEFAULT 5;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'reviews' AND column_name = 'review_text'
  ) THEN
    ALTER TABLE public.reviews ADD COLUMN review_text TEXT NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'reviews' AND column_name = 'created_at'
  ) THEN
    ALTER TABLE public.reviews ADD COLUMN created_at TIMESTAMPTZ NOT NULL DEFAULT now();
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'reviews' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.reviews ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
  END IF;
END $$;

-- Synchronize constraints idempotently
DO $$
BEGIN
  -- Rating check constraint (1 to 5)
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'reviews' AND constraint_name = 'reviews_rating_range'
  ) THEN
    ALTER TABLE public.reviews ADD CONSTRAINT reviews_rating_range CHECK (rating >= 1 AND rating <= 5);
  END IF;

  -- Unique constraint: one review per user per book
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'reviews' AND constraint_name = 'reviews_book_user_unique'
  ) THEN
    ALTER TABLE public.reviews ADD CONSTRAINT reviews_book_user_unique UNIQUE (book_id, user_id);
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 2. Performance Indexes
-- ------------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_reviews_book_id ON public.reviews(book_id);
CREATE INDEX IF NOT EXISTS idx_reviews_user_id ON public.reviews(user_id);
CREATE INDEX IF NOT EXISTS idx_reviews_book_created ON public.reviews(book_id, created_at DESC);

-- ------------------------------------------------------------------------------
-- 3. Automatic updated_at Trigger
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_reviews_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS tr_reviews_updated_at ON public.reviews;
CREATE TRIGGER tr_reviews_updated_at
BEFORE UPDATE ON public.reviews
FOR EACH ROW
EXECUTE FUNCTION public.set_reviews_updated_at();

-- ------------------------------------------------------------------------------
-- 4. Table Privileges (Least Privilege)
-- ------------------------------------------------------------------------------
REVOKE ALL ON public.reviews FROM anon, PUBLIC;
GRANT SELECT ON public.reviews TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.reviews TO authenticated;

-- ------------------------------------------------------------------------------
-- 5. Row Level Security (RLS) Policies on public.reviews
-- ------------------------------------------------------------------------------
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;

-- Clean up existing review policies for idempotence
DROP POLICY IF EXISTS "Public and authenticated users can view reviews of published books" ON public.reviews;
DROP POLICY IF EXISTS "Administrators can select all reviews" ON public.reviews;
DROP POLICY IF EXISTS "Authenticated users can insert own reviews" ON public.reviews;
DROP POLICY IF EXISTS "Users can update own reviews" ON public.reviews;
DROP POLICY IF EXISTS "Users can delete own reviews" ON public.reviews;
DROP POLICY IF EXISTS "Administrators can delete reviews" ON public.reviews;

-- 5a. SELECT Policy: Readers (anon & authenticated) can view reviews of published books only
CREATE POLICY "Public and authenticated users can view reviews of published books"
ON public.reviews FOR SELECT
TO anon, authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.books b
    WHERE b.id = reviews.book_id
      AND b.publication_status = 'published'
  )
);

-- 5b. SELECT Policy: Administrators can view all reviews (including unpublished book drafts)
CREATE POLICY "Administrators can select all reviews"
ON public.reviews FOR SELECT
TO authenticated
USING (
  (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
);

-- 5c. INSERT Policy: Authenticated users can insert only their own review for published books
--     - auth.uid() must match reviews.user_id (prevents impersonation)
--     - book must be published (prevents reviews on private submissions or draft books)
CREATE POLICY "Authenticated users can insert own reviews"
ON public.reviews FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() = user_id
  AND EXISTS (
    SELECT 1 FROM public.books b
    WHERE b.id = reviews.book_id
      AND b.publication_status = 'published'
  )
);

-- 5d. UPDATE Policy: Users can update only their own reviews
--     - USING (auth.uid() = user_id): user can only target their own existing review
--     - WITH CHECK (auth.uid() = user_id): user cannot reassign user_id to someone else
--     - Book must remain published
CREATE POLICY "Users can update own reviews"
ON public.reviews FOR UPDATE
TO authenticated
USING (
  auth.uid() = user_id
)
WITH CHECK (
  auth.uid() = user_id
  AND EXISTS (
    SELECT 1 FROM public.books b
    WHERE b.id = reviews.book_id
      AND b.publication_status = 'published'
  )
);

-- 5e. DELETE Policy: Users can delete only their own reviews
CREATE POLICY "Users can delete own reviews"
ON public.reviews FOR DELETE
TO authenticated
USING (
  auth.uid() = user_id
);

-- 5f. DELETE Policy: Administrators can delete any review (for moderation of abusive content)
CREATE POLICY "Administrators can delete reviews"
ON public.reviews FOR DELETE
TO authenticated
USING (
  (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
);

-- ------------------------------------------------------------------------------
-- 6. Authoritative Rating Aggregation: Database View & RPC
-- ------------------------------------------------------------------------------

-- 6a. Secure Database View: public.book_rating_aggregates
--     Computes dynamic rating stats exclusively for published books.
--     Zero reliance on static client fallbacks.
CREATE OR REPLACE VIEW public.book_rating_aggregates AS
SELECT
  b.id AS book_id,
  COALESCE(ROUND(AVG(r.rating)::numeric, 1), 0.0)::numeric(3, 1) AS average_rating,
  COUNT(r.id)::integer AS total_reviews,
  COUNT(r.id) FILTER (WHERE r.rating = 5)::integer AS five_star_count,
  COUNT(r.id) FILTER (WHERE r.rating = 4)::integer AS four_star_count,
  COUNT(r.id) FILTER (WHERE r.rating = 3)::integer AS three_star_count,
  COUNT(r.id) FILTER (WHERE r.rating = 2)::integer AS two_star_count,
  COUNT(r.id) FILTER (WHERE r.rating = 1)::integer AS one_star_count
FROM public.books b
LEFT JOIN public.reviews r ON r.book_id = b.id
WHERE b.publication_status = 'published'
GROUP BY b.id;

REVOKE ALL ON public.book_rating_aggregates FROM PUBLIC;
GRANT SELECT ON public.book_rating_aggregates TO anon, authenticated;

-- 6b. Secure RPC Function: public.get_book_rating_breakdown(p_book_id UUID)
--     Allows direct single-book query via PostgREST RPC endpoint:
--     GET /rest/v1/rpc/get_book_rating_breakdown?p_book_id=<uuid>
--     or POST /rest/v1/rpc/get_book_rating_breakdown with body {"p_book_id": "<uuid>"}
CREATE OR REPLACE FUNCTION public.get_book_rating_breakdown(p_book_id UUID)
RETURNS TABLE (
  book_id UUID,
  average_rating NUMERIC(3, 1),
  total_reviews INTEGER,
  five_star_count INTEGER,
  four_star_count INTEGER,
  three_star_count INTEGER,
  two_star_count INTEGER,
  one_star_count INTEGER
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    b.id AS book_id,
    COALESCE(ROUND(AVG(r.rating)::numeric, 1), 0.0)::NUMERIC(3, 1) AS average_rating,
    COUNT(r.id)::INTEGER AS total_reviews,
    COUNT(r.id) FILTER (WHERE r.rating = 5)::INTEGER AS five_star_count,
    COUNT(r.id) FILTER (WHERE r.rating = 4)::INTEGER AS four_star_count,
    COUNT(r.id) FILTER (WHERE r.rating = 3)::INTEGER AS three_star_count,
    COUNT(r.id) FILTER (WHERE r.rating = 2)::INTEGER AS two_star_count,
    COUNT(r.id) FILTER (WHERE r.rating = 1)::INTEGER AS one_star_count
  FROM public.books b
  LEFT JOIN public.reviews r ON r.book_id = b.id
  WHERE b.id = p_book_id
    AND b.publication_status = 'published'
  GROUP BY b.id;
$$;

REVOKE ALL ON FUNCTION public.get_book_rating_breakdown(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_book_rating_breakdown(UUID) TO anon, authenticated;

-- ------------------------------------------------------------------------------
-- 7. Rollback Reference Script (Comments only)
-- ------------------------------------------------------------------------------
-- To revert this migration in Staging if necessary:
-- DROP FUNCTION IF EXISTS public.get_book_rating_breakdown(UUID);
-- DROP VIEW IF EXISTS public.book_rating_aggregates;
-- DROP TRIGGER IF EXISTS tr_reviews_updated_at ON public.reviews;
-- DROP FUNCTION IF EXISTS public.set_reviews_updated_at();
-- DROP TABLE IF EXISTS public.reviews CASCADE;

