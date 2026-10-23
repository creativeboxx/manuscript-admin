-- ==============================================================================
-- Manuscript Admin — Books RLS & Grant Fix (Security Hardened)
-- Apply this in: Supabase Dashboard → SQL Editor → Run
-- ==============================================================================
-- Security Audit Changes:
-- 1. Removed all checks trusting client-editable `user_metadata` claims.
-- 2. Enforced server-controlled `app_metadata` claims only (`role = 'admin'` and
--    safe text comparison for `is_admin = 'true'`).
-- 3. Removed unsafe Boolean cast (`::boolean`) to prevent runtime exceptions.
-- 4. Preserved exact RLS semantics:
--    - SELECT & DELETE: USING
--    - INSERT: WITH CHECK
--    - UPDATE: both USING and WITH CHECK
-- 5. Preserved private storage bucket isolation and published-only reader reads.
-- 6. Safe and idempotent to rerun (DROP IF EXISTS before CREATE).
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Table-level Grants
-- ------------------------------------------------------------------------------
-- SELECT already exists. Explicitly re-grant for safety (no-op if already set).
GRANT SELECT ON public.books TO anon, authenticated;

-- Ensure authenticated role has necessary table privileges.
-- PostgREST enforces RLS after table privileges are granted.
GRANT INSERT, UPDATE, DELETE ON public.books TO authenticated;

-- ------------------------------------------------------------------------------
-- 2. Ensure RLS is enabled
-- ------------------------------------------------------------------------------
ALTER TABLE public.books ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------------------------
-- 3. Drop and recreate all books RLS policies (idempotent)
-- ------------------------------------------------------------------------------

-- A) Public readers: view published books only (PRESERVE — do not weaken)
DROP POLICY IF EXISTS "Public readers can view published books" ON public.books;
CREATE POLICY "Public readers can view published books"
ON public.books FOR SELECT
TO anon, authenticated
USING (publication_status = 'published');

-- B) Administrators: view ALL books (draft, published, unpublished)
DROP POLICY IF EXISTS "Administrators can select all books" ON public.books;
CREATE POLICY "Administrators can select all books"
ON public.books FOR SELECT
TO authenticated
USING (
  (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
);

-- C) Administrators: INSERT new books
--    WITH CHECK verifies the JWT claim at insert time.
--    Anon cannot insert regardless — anon role has no INSERT grant.
DROP POLICY IF EXISTS "Administrators can insert books" ON public.books;
CREATE POLICY "Administrators can insert books"
ON public.books FOR INSERT
TO authenticated
WITH CHECK (
  (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
);

-- D) Administrators: UPDATE book metadata, asset paths, publication status
DROP POLICY IF EXISTS "Administrators can update books" ON public.books;
CREATE POLICY "Administrators can update books"
ON public.books FOR UPDATE
TO authenticated
USING (
  (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
)
WITH CHECK (
  (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
);

-- E) Administrators: DELETE books
DROP POLICY IF EXISTS "Administrators can delete books" ON public.books;
CREATE POLICY "Administrators can delete books"
ON public.books FOR DELETE
TO authenticated
USING (
  (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
);

-- ------------------------------------------------------------------------------
-- 4. Storage policies — published-epubs (private bucket, admin only)
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Admin select published-epubs" ON storage.objects;
DROP POLICY IF EXISTS "Admin insert published-epubs" ON storage.objects;
DROP POLICY IF EXISTS "Admin update published-epubs" ON storage.objects;
DROP POLICY IF EXISTS "Admin delete published-epubs" ON storage.objects;

CREATE POLICY "Admin select published-epubs"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'published-epubs'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
  )
);

CREATE POLICY "Admin insert published-epubs"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'published-epubs'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
  )
);

CREATE POLICY "Admin update published-epubs"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'published-epubs'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
  )
)
WITH CHECK (
  bucket_id = 'published-epubs'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
  )
);

CREATE POLICY "Admin delete published-epubs"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'published-epubs'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
  )
);

-- ------------------------------------------------------------------------------
-- 5. Storage policies — book-covers (private bucket, admin only)
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Admin select book-covers" ON storage.objects;
DROP POLICY IF EXISTS "Admin insert book-covers" ON storage.objects;
DROP POLICY IF EXISTS "Admin update book-covers" ON storage.objects;
DROP POLICY IF EXISTS "Admin delete book-covers" ON storage.objects;

CREATE POLICY "Admin select book-covers"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'book-covers'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
  )
);

CREATE POLICY "Admin insert book-covers"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'book-covers'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
  )
);

CREATE POLICY "Admin update book-covers"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'book-covers'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
  )
)
WITH CHECK (
  bucket_id = 'book-covers'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
  )
);

CREATE POLICY "Admin delete book-covers"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'book-covers'
  AND (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    OR (auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'
  )
);

-- ------------------------------------------------------------------------------
-- Verification queries (run separately after applying to confirm)
-- ------------------------------------------------------------------------------
-- SELECT policyname, cmd, roles, qual, with_check
-- FROM pg_policies
-- WHERE tablename = 'books';
--
-- SELECT grantee, privilege_type
-- FROM information_schema.role_table_grants
-- WHERE table_name = 'books' AND table_schema = 'public';
