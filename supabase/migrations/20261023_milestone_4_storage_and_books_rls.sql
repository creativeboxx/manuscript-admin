-- ==============================================================================
-- Milestone 4: Security Grants, Row Level Security (RLS), and Storage Policies
-- Manuscript Admin & Reader Platform
-- ==============================================================================
-- Purpose:
-- 1. Ensure public.books has robust RLS protecting drafts, unpublished volumes,
--    and restricting mutations exclusively to verified administrators.
-- 2. Ensure private Storage buckets (published-epubs and book-covers) permit
--    authenticated administrators to upload, read, and manage assets while
--    preventing anonymous direct access.
-- 3. Preserve private storage isolation: Buckets remain private.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Table Grants for public.books
-- ------------------------------------------------------------------------------
GRANT SELECT ON public.books TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.books TO authenticated;

-- ------------------------------------------------------------------------------
-- 2. Row Level Security for public.books
-- ------------------------------------------------------------------------------
ALTER TABLE public.books ENABLE ROW LEVEL SECURITY;

-- Drop existing overlapping policies if any exist
DROP POLICY IF EXISTS "Public readers can view published books" ON public.books;
DROP POLICY IF EXISTS "Administrators can select all books" ON public.books;
DROP POLICY IF EXISTS "Administrators can insert books" ON public.books;
DROP POLICY IF EXISTS "Administrators can update books" ON public.books;
DROP POLICY IF EXISTS "Administrators can delete books" ON public.books;

-- A) Public / Readers: Can only select published books
CREATE POLICY "Public readers can view published books"
ON public.books FOR SELECT
TO anon, authenticated
USING (
  publication_status = 'published'
);

-- B) Administrators: Can view all books (draft, published, unpublished)
CREATE POLICY "Administrators can select all books"
ON public.books FOR SELECT
TO authenticated
USING (
  (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
  OR (auth.jwt() -> 'user_metadata' ->> 'role') = 'admin'
);

-- C) Administrators: Can insert books
CREATE POLICY "Administrators can insert books"
ON public.books FOR INSERT
TO authenticated
WITH CHECK (
  (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
  OR (auth.jwt() -> 'user_metadata' ->> 'role') = 'admin'
);

-- D) Administrators: Can update book metadata, asset paths, and publication status
CREATE POLICY "Administrators can update books"
ON public.books FOR UPDATE
TO authenticated
USING (
  (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
  OR (auth.jwt() -> 'user_metadata' ->> 'role') = 'admin'
)
WITH CHECK (
  (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
  OR (auth.jwt() -> 'user_metadata' ->> 'role') = 'admin'
);

-- E) Administrators: Can delete books
CREATE POLICY "Administrators can delete books"
ON public.books FOR DELETE
TO authenticated
USING (
  (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
  OR (auth.jwt() -> 'user_metadata' ->> 'role') = 'admin'
);

-- ------------------------------------------------------------------------------
-- 3. Storage Policies for storage.objects (Private Buckets)
-- ------------------------------------------------------------------------------
-- Note: Buckets remain private (public = false).
-- Anonymous access is strictly denied.
-- Access is granted to verified administrators using their authenticated JWT.

-- A) PUBLISHED EPUBS: Allow Admin upload, select, update, and delete
DROP POLICY IF EXISTS "Admin select published-epubs" ON storage.objects;
DROP POLICY IF EXISTS "Admin insert published-epubs" ON storage.objects;
DROP POLICY IF EXISTS "Admin update published-epubs" ON storage.objects;
DROP POLICY IF EXISTS "Admin delete published-epubs" ON storage.objects;

CREATE POLICY "Admin select published-epubs"
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'published-epubs'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
    OR (auth.jwt() -> 'user_metadata' ->> 'role') = 'admin'
  )
);

CREATE POLICY "Admin insert published-epubs"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'published-epubs'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
    OR (auth.jwt() -> 'user_metadata' ->> 'role') = 'admin'
  )
);

CREATE POLICY "Admin update published-epubs"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id = 'published-epubs'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
    OR (auth.jwt() -> 'user_metadata' ->> 'role') = 'admin'
  )
);

CREATE POLICY "Admin delete published-epubs"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'published-epubs'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
    OR (auth.jwt() -> 'user_metadata' ->> 'role') = 'admin'
  )
);

-- B) BOOK COVERS: Allow Admin upload, select, update, and delete
DROP POLICY IF EXISTS "Admin select book-covers" ON storage.objects;
DROP POLICY IF EXISTS "Admin insert book-covers" ON storage.objects;
DROP POLICY IF EXISTS "Admin update book-covers" ON storage.objects;
DROP POLICY IF EXISTS "Admin delete book-covers" ON storage.objects;

CREATE POLICY "Admin select book-covers"
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'book-covers'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
    OR (auth.jwt() -> 'user_metadata' ->> 'role') = 'admin'
  )
);

CREATE POLICY "Admin insert book-covers"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'book-covers'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
    OR (auth.jwt() -> 'user_metadata' ->> 'role') = 'admin'
  )
);

CREATE POLICY "Admin update book-covers"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id = 'book-covers'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
    OR (auth.jwt() -> 'user_metadata' ->> 'role') = 'admin'
  )
);

CREATE POLICY "Admin delete book-covers"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'book-covers'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true
    OR (auth.jwt() -> 'user_metadata' ->> 'role') = 'admin'
  )
);
