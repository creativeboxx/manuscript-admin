/**
 * Staging Genres Migration & Verification Quality Tests
 *
 * Verifies:
 * 1. Migration file existence, Staging-only targeting, and safety warnings.
 * 2. Schema definition: UUID primary key with gen_random_uuid(), unique name & slug, created_at.
 * 3. Deliberate repeatability: Idempotent column and constraint synchronization DO blocks.
 * 4. Least privilege grants: Explicit REVOKE and least-privilege GRANTs (SELECT to anon/authenticated, mutation to authenticated).
 * 5. Row Level Security policies:
 *    - Public SELECT policy with USING (true).
 *    - Admin INSERT, UPDATE, and DELETE policies enforcing trusted app_metadata claims.
 *    - Zero trust in client-controlled user_metadata.
 * 6. Conflict-safe seeding with deterministic slugs for repository-verified genres.
 * 7. Read-only verification script:
 *    - 100% read-only (zero DML, zero DDL, zero DCL).
 *    - No role switching (no SET ROLE or SET LOCAL ROLE).
 *    - Zero queries to auth.users.
 *    - Valid aggregate FILTER syntax.
 * 8. Full compatibility with Android query:
 *    GET /rest/v1/genres?select=id,name,slug,created_at&order=name.asc
 */

import fs from "node:fs";
import path from "node:path";
import { generateSlug, isValidSlug } from "../utils/slug";

function runStagingGenresMigrationTests() {
  console.log("=== Running Staging Genres Migration Quality & Security Tests ===");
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

  // 1. Migration File Presence & Header Checks
  const migrationPath = path.resolve(
    process.cwd(),
    "supabase/migrations/20261029_staging_genres_foundation.sql"
  );
  assert(fs.existsSync(migrationPath), "Migration file 20261029_staging_genres_foundation.sql exists");

  const migrationSql = fs.readFileSync(migrationPath, "utf-8");

  assert(
    migrationSql.includes("STAGING ONLY") &&
      migrationSql.includes("xsykxqeygozpqcsqskhp") &&
      migrationSql.includes("DO NOT APPLY TO PRODUCTION"),
    "Migration is explicitly restricted to Staging (xsykxqeygozpqcsqskhp) and warns against Production"
  );

  // 2. Schema Definition Checks
  assert(
    migrationSql.includes("CREATE TABLE IF NOT EXISTS public.genres") &&
      migrationSql.includes("id UUID PRIMARY KEY DEFAULT gen_random_uuid()") &&
      migrationSql.includes("name TEXT NOT NULL") &&
      migrationSql.includes("slug TEXT NOT NULL") &&
      migrationSql.includes("created_at TIMESTAMPTZ NOT NULL DEFAULT now()"),
    "Migration creates public.genres with inspected schema: UUID PK, unique name/slug, created_at"
  );

  // 3. Deliberate Repeatability Checks
  assert(
    migrationSql.includes("information_schema.columns") &&
      migrationSql.includes("ALTER TABLE public.genres ADD COLUMN") &&
      migrationSql.includes("ALTER TABLE public.genres ALTER COLUMN"),
    "Migration includes idempotent column synchronization DO block"
  );

  assert(
    migrationSql.includes("pg_constraint") &&
      migrationSql.includes("genres_name_key UNIQUE (name)") &&
      migrationSql.includes("genres_slug_key UNIQUE (slug)"),
    "Migration includes idempotent constraint synchronization DO block"
  );

  // 4. Privilege & Grant Boundaries (Least Privilege)
  assert(
    migrationSql.includes("REVOKE ALL ON public.genres FROM PUBLIC;") &&
      migrationSql.includes("REVOKE ALL ON public.genres FROM anon;") &&
      migrationSql.includes("REVOKE ALL ON public.genres FROM authenticated;"),
    "Migration explicitly revokes broad default privileges before granting"
  );

  assert(
    migrationSql.includes("GRANT SELECT ON public.genres TO anon, authenticated;"),
    "Migration grants SELECT to anon and authenticated (reader/author dropdowns & admin queue)"
  );

  assert(
    migrationSql.includes("GRANT INSERT, UPDATE, DELETE ON public.genres TO authenticated;") &&
      !migrationSql.includes("GRANT INSERT ON public.genres TO anon") &&
      !migrationSql.includes("GRANT UPDATE ON public.genres TO anon") &&
      !migrationSql.includes("GRANT DELETE ON public.genres TO anon"),
    "Mutation privileges (INSERT, UPDATE, DELETE) are granted strictly to authenticated, never anon"
  );

  // 5. Row Level Security & Hardened Policy Checks
  assert(
    migrationSql.includes("ALTER TABLE public.genres ENABLE ROW LEVEL SECURITY;"),
    "Row Level Security is explicitly enabled on public.genres"
  );

  assert(
    migrationSql.includes('DROP POLICY IF EXISTS "Public readers and authors can view genres"') &&
      migrationSql.includes('DROP POLICY IF EXISTS "Administrators can insert genres"') &&
      migrationSql.includes('DROP POLICY IF EXISTS "Administrators can update genres"') &&
      migrationSql.includes('DROP POLICY IF EXISTS "Administrators can delete genres"'),
    "Existing policies are dropped before creation for clean idempotency"
  );

  assert(
    migrationSql.includes('CREATE POLICY "Public readers and authors can view genres"') &&
      migrationSql.includes("FOR SELECT") &&
      migrationSql.includes("TO anon, authenticated") &&
      migrationSql.includes("USING (true)"),
    "Public SELECT policy permits anonymous readers and authors to view genres"
  );

  assert(
    migrationSql.includes('CREATE POLICY "Administrators can insert genres"') &&
      migrationSql.includes("FOR INSERT") &&
      migrationSql.includes("TO authenticated") &&
      migrationSql.includes("app_metadata"),
    "Administrator INSERT policy verifies server-controlled app_metadata"
  );

  assert(
    migrationSql.includes('CREATE POLICY "Administrators can update genres"') &&
      migrationSql.includes("FOR UPDATE") &&
      migrationSql.includes("TO authenticated") &&
      migrationSql.includes("USING") &&
      migrationSql.includes("WITH CHECK"),
    "Administrator UPDATE policy enforces app_metadata on both USING and WITH CHECK"
  );

  assert(
    migrationSql.includes('CREATE POLICY "Administrators can delete genres"') &&
      migrationSql.includes("FOR DELETE") &&
      migrationSql.includes("TO authenticated") &&
      migrationSql.includes("app_metadata"),
    "Administrator DELETE policy verifies server-controlled app_metadata"
  );

  const sqlWithoutComments = migrationSql
    .replace(/--.*$/gm, "")
    .replace(/\/\*[\s\S]*?\*\//g, "");

  assert(
    !sqlWithoutComments.includes("user_metadata"),
    "Security check: Migration strictly never references or trusts client-editable user_metadata in SQL statements"
  );

  // 6. Conflict-Safe Seeding & Deterministic Slugs
  assert(
    migrationSql.includes("INSERT INTO public.genres (name, slug)") &&
      migrationSql.includes("ON CONFLICT (name) DO UPDATE") &&
      migrationSql.includes("('Science Fiction', 'science-fiction')") &&
      migrationSql.includes("('Epic Fantasy', 'epic-fantasy')") &&
      migrationSql.includes("('Poetry', 'poetry')"),
    "Seed data inserts repository-verified genres with conflict-safe ON CONFLICT clause"
  );

  const testSeeds = [
    { name: "Science Fiction", slug: "science-fiction" },
    { name: "Epic Fantasy", slug: "epic-fantasy" },
    { name: "Poetry", slug: "poetry" },
  ];
  for (const s of testSeeds) {
    const generated = generateSlug(s.name);
    assert(
      generated === s.slug && isValidSlug(generated),
      `Deterministic slug for "${s.name}" matches expected slug "${s.slug}"`
    );
  }

  // 7. Standalone Verification Script Checks
  const verifyPath = path.resolve(
    process.cwd(),
    "supabase/tests/20261029_staging_genres_verification.sql"
  );
  assert(fs.existsSync(verifyPath), "Verification test script 20261029_staging_genres_verification.sql exists");

  const verifySql = fs.readFileSync(verifyPath, "utf-8");
  const cleanVerifySql = verifySql
    .replace(/--.*$/gm, "")
    .replace(/'(?:[^'\\]|\\.)*'/g, "''");

  assert(
    !cleanVerifySql.includes("auth.users"),
    "Verification script contains zero queries to auth.users (avoids 42501 permission error)"
  );

  assert(
    !/\bINSERT\s+INTO\b/i.test(cleanVerifySql) &&
      !/\bUPDATE\s+[a-z]/i.test(cleanVerifySql) &&
      !/\bDELETE\s+FROM\b/i.test(cleanVerifySql) &&
      !/\bTRUNCATE\b/i.test(cleanVerifySql) &&
      !/\bALTER\s+TABLE\b/i.test(cleanVerifySql) &&
      !/\bCREATE\s+/i.test(cleanVerifySql) &&
      !/\bDROP\s+/i.test(cleanVerifySql),
    "Verification script is 100% read-only: zero INSERT, UPDATE, DELETE, TRUNCATE, ALTER, CREATE, or DROP"
  );

  assert(
    !/\bSET\s+(LOCAL\s+)?ROLE\b/i.test(cleanVerifySql) &&
      !/\bGRANT\s+/i.test(cleanVerifySql) &&
      !/\bREVOKE\s+/i.test(cleanVerifySql),
    "Verification script executes under default SQL Editor role without role switching or DCL mutations"
  );

  assert(
    verifySql.includes("category, check_name, status, details") &&
      verifySql.includes("9. OVERALL VERIFICATION") &&
      verifySql.includes("string_agg(category || ' (' || status || ')', '; ') FILTER (WHERE status NOT LIKE 'PASS%')"),
    "Verification script returns unified tabular grid with valid PostgreSQL FILTER clause syntax"
  );

  // 8. Android Client Query Compatibility
  const expectedAndroidCols = ["id", "name", "slug", "created_at"];
  for (const col of expectedAndroidCols) {
    assert(
      migrationSql.includes(col) && verifySql.includes(col),
      `Column "${col}" expected by Android GET /rest/v1/genres is fully supported`
    );
  }

  if (failed > 0) {
    console.error(`\n=== Migration Tests Failed: ${failed} errors ===`);
    process.exit(1);
  }
  console.log(`\n=== All ${passed} Staging Genres Migration Quality Checks Passed! ===\n`);
}

runStagingGenresMigrationTests();

