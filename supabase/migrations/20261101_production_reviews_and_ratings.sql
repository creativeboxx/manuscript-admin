-- ==============================================================================
-- Manuscript Admin — Production Reviews & Ratings Backend Foundation
-- Migration: 20261101_production_reviews_and_ratings.sql
-- Environment Target: PRODUCTION ONLY (Supabase project ref: cofybuofqgyasyyqitwc)
-- Release Commit: 85a7b7642606ea63e47860bfc4b8e00a0bbe4cb1
-- ==============================================================================
--
-- PURPOSE & ARCHITECTURE:
-- 1. Provisions table `public.reviews` for eBook reader ratings and reviews.
-- 2. Enforces strict schema constraints:
--    - Rating between 1 and 5 via CHECK (rating >= 1 AND rating <= 5).
--    - Single review per user per eBook via UNIQUE (book_id, user_id).
--    - Cascade deletions on parent book and auth.users records.
-- 3. Enables Row Level Security (RLS) guaranteeing:
--    - Published book reviews are visible to readers (anon and authenticated).
--    - Unpublished/draft book reviews remain strictly private.
--    - Authenticated users can insert, update, and delete ONLY their own reviews.
--    - Reviewer impersonation prevention (auth.uid() = user_id enforced in USING and WITH CHECK).
--    - Anonymous users granted SELECT only (zero mutation privileges).
--    - Administrators verified strictly via server-controlled (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'.
--    - Strictly NO acceptance of client-supplied metadata or alternative admin claims.
-- 4. Establishes authoritative rating aggregation:
--    - View `public.book_rating_aggregates` computing average rating (rounded to 1 decimal),
--      total reviews, and star breakdown (5, 4, 3, 2, 1) dynamically for published books only.
--    - RPC function `public.get_book_rating_breakdown(p_book_id UUID)` returning the exact
--      aggregate record for single-book queries (STABLE, SECURITY DEFINER, SET search_path = '').
-- 5. Safe, non-destructive, and completely idempotent. Preserves existing 4 catalogue books,
--    14 genres, submissions, and storage configurations.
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
    RAISE EXCEPTION 'Preflight Halted: Prerequisite table public.books does not exist in Production (cofybuofqgyasyyqitwc).';
  END IF;

  -- 0b. Verify publication_status column exists on public.books
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'books' AND column_name = 'publication_status'
  ) THEN
    RAISE EXCEPTION 'Preflight Halted: Column publication_status missing on public.books.';
  END IF;

  -- 0c. Verify author_id and submission_id exist on public.books
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'books' AND column_name = 'author_id'
  ) THEN
    RAISE EXCEPTION 'Preflight Halted: Column author_id missing on public.books. Please ensure books author linkage is applied first.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'books' AND column_name = 'submission_id'
  ) THEN
    RAISE EXCEPTION 'Preflight Halted: Column submission_id missing on public.books. Please ensure books author linkage is applied first.';
  END IF;

  -- 0d. Verify existing public.reviews column types if table already exists (schema conflict check)
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'reviews'
  ) THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'reviews'
        AND column_name = 'id' AND udt_name <> 'uuid'
    ) THEN
      RAISE EXCEPTION 'Preflight Halted: Existing public.reviews.id is not of type UUID.';
    END IF;

    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'reviews'
        AND column_name = 'rating' AND udt_name NOT IN ('int2', 'int4', 'int8')
    ) THEN
      RAISE EXCEPTION 'Preflight Halted: Existing public.reviews.rating is not an integer type.';
    END IF;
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

-- Idempotent column synchronization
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

-- Idempotent constraint synchronization
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'reviews' AND constraint_name = 'reviews_rating_range'
  ) THEN
    ALTER TABLE public.reviews ADD CONSTRAINT reviews_rating_range CHECK (rating >= 1 AND rating <= 5);
  END IF;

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
-- 3. Automatic updated_at and Immutability Triggers
-- ------------------------------------------------------------------------------
-- 3a. Automatic updated_at synchronization trigger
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

-- 3b. Immutability Trigger: Prohibit updates to review id, book_id, user_id, and created_at
CREATE OR REPLACE FUNCTION public.prevent_reviews_immutable_update()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Updates to review id are prohibited.';
  END IF;
  IF NEW.book_id IS DISTINCT FROM OLD.book_id THEN
    RAISE EXCEPTION 'Updates to review book_id are prohibited.';
  END IF;
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Updates to review user_id are prohibited.';
  END IF;
  IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Updates to review created_at are prohibited.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS tr_reviews_prevent_immutable_update ON public.reviews;
CREATE TRIGGER tr_reviews_prevent_immutable_update
BEFORE UPDATE ON public.reviews
FOR EACH ROW
EXECUTE FUNCTION public.prevent_reviews_immutable_update();

-- ------------------------------------------------------------------------------
-- 4. Table Privileges (Strict Least Privilege)
-- ------------------------------------------------------------------------------
REVOKE ALL ON public.reviews FROM anon, PUBLIC;
GRANT SELECT ON public.reviews TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.reviews TO authenticated;

-- ------------------------------------------------------------------------------
-- 5. Row Level Security (RLS) Policies on public.reviews
-- ------------------------------------------------------------------------------
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Readers can view reviews of published books" ON public.reviews;
DROP POLICY IF EXISTS "Public and authenticated users can view reviews of published books" ON public.reviews;
DROP POLICY IF EXISTS "Administrators can select all reviews" ON public.reviews;
DROP POLICY IF EXISTS "Authenticated users can insert own reviews" ON public.reviews;
DROP POLICY IF EXISTS "Users can update own reviews" ON public.reviews;
DROP POLICY IF EXISTS "Users can delete own reviews" ON public.reviews;
DROP POLICY IF EXISTS "Administrators can delete reviews" ON public.reviews;

-- 5a. Readers view reviews of published books only
CREATE POLICY "Readers can view reviews of published books"
ON public.reviews FOR SELECT
TO anon, authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.books b
    WHERE b.id = reviews.book_id
      AND b.publication_status = 'published'
  )
);

-- 5b. Administrators view all reviews (strict app_metadata role=admin claim)
CREATE POLICY "Administrators can select all reviews"
ON public.reviews FOR SELECT
TO authenticated
USING (
  (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
);

-- 5c. Authenticated users insert own reviews on published books (auth.uid() = user_id)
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

-- 5d. Users update own reviews (auth.uid() = user_id in USING & WITH CHECK)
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

-- 5e. Users delete own reviews
CREATE POLICY "Users can delete own reviews"
ON public.reviews FOR DELETE
TO authenticated
USING (
  auth.uid() = user_id
);

-- 5f. Administrators delete any review (strict app_metadata claim)
CREATE POLICY "Administrators can delete reviews"
ON public.reviews FOR DELETE
TO authenticated
USING (
  (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
);

-- ------------------------------------------------------------------------------
-- 6. Authoritative Rating Aggregation: Database View & RPC
-- ------------------------------------------------------------------------------

-- 6a. Secure Database View: public.book_rating_aggregates
--     Configured with security_invoker = true so PostgreSQL evaluates underlying
--     table RLS policies under the calling user's credentials.
--     Computes dynamic rating stats exclusively for published books.
--     Zero reliance on static client fallbacks.
CREATE OR REPLACE VIEW public.book_rating_aggregates
WITH (security_invoker = true) AS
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
--     POST /rest/v1/rpc/get_book_rating_breakdown with body {"p_book_id": "<uuid>"}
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
SET search_path = ''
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
-- 7. Post-Migration Verification Assertion
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_col_count INTEGER;
  v_policy_count INTEGER;
  v_view_exists BOOLEAN;
  v_rpc_exists BOOLEAN;
BEGIN
  -- Verify column count
  SELECT COUNT(*) INTO v_col_count
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'reviews';

  IF v_col_count <> 7 THEN
    RAISE EXCEPTION 'Verification Failed: Expected 7 columns on public.reviews, found %.', v_col_count;
  END IF;

  -- Verify policy count
  SELECT COUNT(*) INTO v_policy_count
  FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'reviews';

  IF v_policy_count <> 6 THEN
    RAISE EXCEPTION 'Verification Failed: Expected 6 RLS policies on public.reviews, found %.', v_policy_count;
  END IF;

  -- Verify view
  SELECT EXISTS (
    SELECT 1 FROM information_schema.views
    WHERE table_schema = 'public' AND table_name = 'book_rating_aggregates'
  ) INTO v_view_exists;

  IF NOT v_view_exists THEN
    RAISE EXCEPTION 'Verification Failed: View public.book_rating_aggregates missing.';
  END IF;

  -- Verify view security_invoker
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON c.relnamespace = n.oid
    WHERE n.nspname = 'public' AND c.relname = 'book_rating_aggregates'
      AND c.relkind = 'v'
      AND c.reloptions IS NOT NULL
      AND 'security_invoker=true' = ANY(c.reloptions)
  ) THEN
    RAISE EXCEPTION 'Verification Failed: View public.book_rating_aggregates missing security_invoker=true in reloptions.';
  END IF;

  -- Verify immutability trigger
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.triggers
    WHERE trigger_schema = 'public' AND event_object_table = 'reviews'
      AND trigger_name = 'tr_reviews_prevent_immutable_update'
  ) THEN
    RAISE EXCEPTION 'Verification Failed: Trigger tr_reviews_prevent_immutable_update missing.';
  END IF;

  -- Verify RPC signature public.get_book_rating_breakdown(UUID)
  SELECT EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON p.pronamespace = n.oid
    JOIN pg_type t ON t.oid = p.proargtypes[0]
    WHERE n.nspname = 'public' AND p.proname = 'get_book_rating_breakdown'
      AND p.pronargs = 1 AND t.typname = 'uuid'
  ) INTO v_rpc_exists;

  IF NOT v_rpc_exists THEN
    RAISE EXCEPTION 'Verification Failed: RPC public.get_book_rating_breakdown missing.';
  END IF;

  RAISE NOTICE 'Production Reviews & Ratings migration 20261101_production_reviews_and_ratings.sql completed successfully.';
END $$;
