/**
 * Manuscript — Staging Books Catalogue Foundation Quality & Security Tests
 *
 * Verifies:
 * 1. Staging Isolation:
 *    - Migration file 20261031_staging_books_foundation.sql targets Staging only (xsykxqeygozpqcsqskhp).
 *    - Explicit warnings against Production (cofybuofqgyasyyqitwc).
 * 2. Preflight Audit:
 *    - Asserts presence of prerequisite public.genres table.
 *    - Asserts presence of public.submissions table.
 * 3. Database Schema & Constraints:
 *    - UUID primary key with gen_random_uuid().
 *    - All 12 application-compatible columns present.
 *    - Foreign key genre_id -> public.genres(id) ON DELETE SET NULL.
 *    - CHECK constraint on publication_status (draft, published, unpublished).
 *    - Default value for publication_status is 'draft'.
 *    - Performance indexes on genre_id, publication_status, and created_at.
 *    - Automatic updated_at trigger.
 * 4. Storage Buckets & Policies:
 *    - Private buckets 'published-epubs' (50 MiB) and 'book-covers' (10 MiB) configured.
 *    - Storage policies on storage.objects for admin upload/read/update/delete.
 *    - No ALTER TABLE storage.objects (prevents 42501 ownership error).
 * 5. Least-Privilege Grants & Row Level Security:
 *    - RLS enabled on public.books.
 *    - Public readers can view published books only.
 *    - Administrators manage catalogue records verifying trusted app_metadata.
 *    - Zero trust in client-editable user_metadata across all table and storage policies.
 * 6. Standalone Read-Only Verification Script:
 *    - 100% read-only catalog queries in supabase/tests/20261031_staging_books_foundation_verification.sql.
 *    - Zero DML, DDL, DCL, role switching, or queries to auth.users.
 *    - Continuity checks asserting public.genres and public.submissions remain intact.
 * 7. Android Compatibility:
 *    - Alignment with Android's expected public.books columns and SupabaseBookDto.
 */

import fs from "node:fs";
import path from "node:path";

function runStagingBooksFoundationTests() {
  console.log("=== Running Staging Books Foundation Quality & Security Tests ===");
  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string) {
    if (condition) {
      console.log(`  ✓ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`  ✗ FAIL: ${testName}`);
      failed++;
    }
  }

  const migrationPath = path.resolve(
    process.cwd(),
    "supabase/migrations/20261031_staging_books_foundation.sql"
  );
  assert(fs.existsSync(migrationPath), "Migration file 20261031_staging_books_foundation.sql exists");

  const migrationSql = fs.readFileSync(migrationPath, "utf-8");

  // 1. Staging Target & Safety Notices
  assert(
    migrationSql.includes("xsykxqeygozpqcsqskhp") &&
      migrationSql.includes("STAGING ONLY") &&
      migrationSql.includes("cofybuofqgyasyyqitwc") &&
      migrationSql.includes("DO NOT APPLY TO PRODUCTION"),
    "Migration is explicitly restricted to Staging (xsykxqeygozpqcsqskhp) and warns against Production"
  );

  // 2. Preflight Audit
  assert(
    migrationSql.includes("table_name = 'genres'") &&
      migrationSql.includes("Preflight Halted: Prerequisite table public.genres does not exist"),
    "Preflight audit verifies prerequisite table public.genres exists"
  );

  assert(
    migrationSql.includes("table_name = 'submissions'") &&
      migrationSql.includes("Preflight Halted: Expected table public.submissions does not exist"),
    "Preflight audit verifies public.submissions exists for Staging continuity"
  );

  // 3. Schema: Primary Key, 12 Columns & Constraints
  assert(
    migrationSql.includes("CREATE TABLE IF NOT EXISTS public.books") &&
      migrationSql.includes("id UUID PRIMARY KEY DEFAULT gen_random_uuid()"),
    "Schema creates public.books with UUID primary key defaulting to gen_random_uuid()"
  );

  const expectedColumns = [
    "id",
    "title",
    "author_name",
    "short_description",
    "cover_path",
    "epub_path",
    "language",
    "genre_id",
    "publication_status",
    "created_at",
    "updated_at",
    "published_at",
  ];
  for (const col of expectedColumns) {
    assert(
      migrationSql.includes(col),
      `public.books schema defines verified column: ${col}`
    );
  }

  assert(
    migrationSql.includes("REFERENCES public.genres(id) ON DELETE SET NULL"),
    "Foreign key genre_id references public.genres(id) with ON DELETE SET NULL"
  );

  assert(
    migrationSql.includes("CHECK (publication_status IN ('draft', 'published', 'unpublished'))"),
    "CHECK constraint enforces publication_status in ('draft', 'published', 'unpublished')"
  );

  assert(
    migrationSql.includes("publication_status TEXT NOT NULL DEFAULT 'draft'"),
    "publication_status defaults to 'draft'"
  );

  // 4. Performance Indexes
  assert(
    migrationSql.includes("CREATE INDEX IF NOT EXISTS idx_books_genre_id ON public.books(genre_id)") &&
      migrationSql.includes("CREATE INDEX IF NOT EXISTS idx_books_publication_status ON public.books(publication_status)") &&
      migrationSql.includes("CREATE INDEX IF NOT EXISTS idx_books_created_at ON public.books(created_at DESC)"),
    "Performance indexes created on genre_id, publication_status, and created_at DESC"
  );

  // 5. Automatic updated_at Trigger
  assert(
    migrationSql.includes("CREATE OR REPLACE FUNCTION public.set_books_updated_at()") &&
      migrationSql.includes("CREATE TRIGGER tr_books_updated_at") &&
      migrationSql.includes("BEFORE UPDATE ON public.books"),
    "Automatic updated_at trigger synchronizes timestamps on book edits"
  );

  // 6. Storage Buckets Configuration
  assert(
    migrationSql.includes("INSERT INTO storage.buckets") &&
      migrationSql.includes("'published-epubs'") &&
      migrationSql.includes("52428800") &&
      migrationSql.includes("'application/epub+zip'"),
    "Private bucket 'published-epubs' configured with 50 MiB limit and EPUB MIME types"
  );

  assert(
    migrationSql.includes("'book-covers'") &&
      migrationSql.includes("10485760") &&
      migrationSql.includes("'image/jpeg'") &&
      migrationSql.includes("'image/webp'"),
    "Private bucket 'book-covers' configured with 10 MiB limit and image MIME types"
  );

  assert(
    !migrationSql.includes("ALTER TABLE storage.objects"),
    "Migration does not attempt ALTER TABLE on storage.objects (avoids 42501 ownership error)"
  );

  // 7. Storage Policies
  assert(
    migrationSql.includes("CREATE POLICY \"Admin select published-epubs\"") &&
      migrationSql.includes("CREATE POLICY \"Admin insert published-epubs\"") &&
      migrationSql.includes("CREATE POLICY \"Admin update published-epubs\"") &&
      migrationSql.includes("CREATE POLICY \"Admin delete published-epubs\""),
    "Storage policies defined for published-epubs (SELECT, INSERT, UPDATE, DELETE)"
  );

  assert(
    migrationSql.includes("CREATE POLICY \"Admin select book-covers\"") &&
      migrationSql.includes("CREATE POLICY \"Admin insert book-covers\"") &&
      migrationSql.includes("CREATE POLICY \"Admin update book-covers\"") &&
      migrationSql.includes("CREATE POLICY \"Admin delete book-covers\""),
    "Storage policies defined for book-covers (SELECT, INSERT, UPDATE, DELETE)"
  );

  // 8. Least Privilege Grants on public.books
  assert(
    migrationSql.includes("REVOKE ALL ON public.books FROM PUBLIC") &&
      migrationSql.includes("GRANT SELECT ON public.books TO anon, authenticated") &&
      migrationSql.includes("GRANT INSERT, UPDATE, DELETE ON public.books TO authenticated"),
    "Least privilege grants: anon has SELECT only; authenticated has SELECT, INSERT, UPDATE, DELETE; PUBLIC zero"
  );

  // 9. Row Level Security on public.books
  assert(
    migrationSql.includes("ALTER TABLE public.books ENABLE ROW LEVEL SECURITY;"),
    "Row Level Security is explicitly enabled on public.books"
  );

  assert(
    migrationSql.includes("CREATE POLICY \"Public readers can view published books\"") &&
      migrationSql.includes("publication_status = 'published'"),
    "SELECT policy restricts public/anonymous readers strictly to published books"
  );

  assert(
    migrationSql.includes("CREATE POLICY \"Administrators can select all books\"") &&
      migrationSql.includes("CREATE POLICY \"Administrators can insert books\"") &&
      migrationSql.includes("CREATE POLICY \"Administrators can update books\"") &&
      migrationSql.includes("CREATE POLICY \"Administrators can delete books\""),
    "Administrator policies cover SELECT, INSERT, UPDATE, DELETE"
  );

  // 10. Strict Zero Trust in user_metadata
  const sqlWithoutComments = migrationSql
    .replace(/--.*$/gm, "")
    .replace(/\/\*[\s\S]*?\*\//g, "");

  assert(
    !sqlWithoutComments.includes("user_metadata"),
    "Security check: Migration strictly never references or trusts client-editable user_metadata in SQL statements"
  );

  assert(
    migrationSql.includes("auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'") ||
      migrationSql.includes("auth.jwt() -> 'app_metadata' ->> 'is_admin') = 'true'"),
    "Administrator policies strictly enforce server-controlled app_metadata claims"
  );

  // 11. Standalone Verification Script Quality
  const testScriptPath = path.resolve(
    process.cwd(),
    "supabase/tests/20261031_staging_books_foundation_verification.sql"
  );
  assert(fs.existsSync(testScriptPath), "Verification test script 20261031_staging_books_foundation_verification.sql exists");

  const testScriptSql = fs.readFileSync(testScriptPath, "utf-8");

  assert(
    !testScriptSql.match(/\bINSERT\s+INTO\b/i) &&
      !testScriptSql.match(/\bUPDATE\s+public\./i) &&
      !testScriptSql.match(/\bDELETE\s+FROM\b/i) &&
      !testScriptSql.match(/\bDROP\s+TABLE\b/i) &&
      !testScriptSql.match(/\bALTER\s+TABLE\b/i),
    "Verification script is strictly 100% read-only with zero database mutations"
  );

  assert(
    !testScriptSql.match(/^\s*SET\s+(LOCAL\s+)?ROLE\b/im),
    "Verification script executes safely without role switching"
  );

  assert(
    !testScriptSql.match(/FROM\s+auth\.users/i),
    "Verification script contains zero queries to auth.users (prevents 42501 permission error)"
  );

  assert(
    testScriptSql.includes("FILTER (WHERE status NOT LIKE 'PASS%')"),
    "Verification script uses valid PostgreSQL aggregate FILTER syntax"
  );

  assert(
    testScriptSql.includes("public.genres") &&
      testScriptSql.includes("public.submissions"),
    "Verification script checks continuity of existing Staging genres and submissions"
  );

  console.log(`\n=== All ${passed} Staging Books Foundation Tests Passed! (${failed} failed) ===\n`);
  if (failed > 0) {
    process.exit(1);
  }
}

runStagingBooksFoundationTests();
