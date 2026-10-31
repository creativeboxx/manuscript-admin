/**
 * Staging Submission Migration & Security Verification Tests
 *
 * Verifies:
 * 1. Migration file presence, environment targeting (Staging only), and separation from verification tests.
 * 2. Preflight security audits:
 *    - Table existence check.
 *    - Conflicting permissive policy check on public.submissions.
 *    - Conflicting or broad/unscoped policy check on storage.objects.
 *    - Existing bucket settings validation (diagnoses incompatible file size limits or MIME types).
 * 3. Storage bucket configuration (50 MiB limit, private, valid MIME types).
 * 4. Author storage RLS rules (upload, read, delete within own UUID folder).
 * 5. Admin storage read access via app_metadata (never user_metadata).
 * 6. Minimum database privileges (SELECT, INSERT only; no UPDATE or DELETE).
 * 7. Author RLS policies on public.submissions (own pending only, review fields unset, scoped paths).
 * 8. Standalone verification script presence with non-destructive transactional rollback testing.
 * 9. Android client payload and path compatibility with SQL policy checks.
 */

import fs from "node:fs";
import path from "node:path";
import { isScopedSubmissionStoragePath } from "../utils/storage";

function runStagingSubmissionMigrationTests() {
  console.log("=== Running Staging Submission Migration Quality & Security Tests ===");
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
    "supabase/migrations/20261028_staging_submissions_author_workflow.sql"
  );
  assert(fs.existsSync(migrationPath), "Migration file 20261028_staging_submissions_author_workflow.sql exists");

  const sqlContent = fs.readFileSync(migrationPath, "utf-8");

  assert(
    sqlContent.includes("STAGING ONLY") &&
      sqlContent.includes("xsykxqeygozpqcsqskhp") &&
      sqlContent.includes("DO NOT APPLY TO PRODUCTION"),
    "Migration is explicitly marked for Staging (xsykxqeygozpqcsqskhp) and warns against Production"
  );

  assert(
    !sqlContent.includes("DELETE FROM public.submissions") &&
      !sqlContent.includes("BEGIN;") &&
      !sqlContent.includes("ROLLBACK;"),
    "Migration is cleanly separated from verification tests (no embedded test runs or test deletions)"
  );

  // 2. Preflight Security Audits
  assert(
    sqlContent.includes("Preflight Audit Halted") &&
      sqlContent.includes("pg_policies") &&
      sqlContent.includes("v_unexpected_table_policy"),
    "Preflight audit halts on unexpected permissive policies for public.submissions"
  );

  assert(
    sqlContent.includes("Preflight Storage Audit Halted") &&
      sqlContent.includes("v_unexpected_storage_policy") &&
      sqlContent.includes("coalesce(qual, '') NOT ILIKE '%bucket_id%'"),
    "Preflight audit halts on broad/unscoped storage policies that lack bucket_id filtering"
  );

  assert(
    sqlContent.includes("Preflight Bucket Audit Halted") &&
      sqlContent.includes("v_existing_bucket.file_size_limit < 52428800") &&
      sqlContent.includes("'application/epub+zip' = ANY(v_existing_bucket.allowed_mime_types)") &&
      sqlContent.includes("v_existing_bucket.public = true"),
    "Preflight audit validates existing bucket settings and halts on incompatible size, MIME, or public status"
  );

  // 3. Storage Bucket Configuration
  assert(
    sqlContent.includes("'submission-epubs'") &&
      sqlContent.includes("52428800") && // 50 MiB
      sqlContent.includes("public, file_size_limit, allowed_mime_types"),
    "Bucket 'submission-epubs' configured with 50 MiB limit and MIME type constraints"
  );

  assert(
    sqlContent.includes("'application/epub+zip'") &&
      sqlContent.includes("'image/jpeg'") &&
      sqlContent.includes("'image/png'"),
    "Bucket includes required EPUB and cover image MIME types"
  );

  assert(
    sqlContent.includes("ON CONFLICT (id) DO UPDATE SET"),
    "Bucket creation is idempotent and safe to rerun"
  );

  // 4. Storage Policies on storage.objects
  assert(
    !sqlContent.includes("ALTER TABLE storage.objects"),
    "Migration does not attempt ALTER TABLE on storage.objects (prevents 42501 ownership error)"
  );

  assert(
    sqlContent.includes("rowsecurity = true") &&
      sqlContent.includes("pg_tables"),
    "Preflight 0c asserts storage.objects RLS is active via pg_tables without modifying table ownership"
  );

  assert(
    sqlContent.includes('"Authors can upload own submission assets"') &&
      sqlContent.includes("FOR INSERT") &&
      sqlContent.includes("(storage.foldername(name))[1] = auth.uid()::text"),
    "Author storage upload policy strictly requires root folder to match auth.uid()"
  );

  assert(
    sqlContent.includes('"Authors can read own submission assets"') &&
      sqlContent.includes("FOR SELECT") &&
      sqlContent.includes("(storage.foldername(name))[1] = auth.uid()::text"),
    "Author storage read policy strictly requires root folder to match auth.uid()"
  );

  assert(
    sqlContent.includes('"Authors can delete own submission assets"') &&
      sqlContent.includes("FOR DELETE") &&
      sqlContent.includes("(storage.foldername(name))[1] = auth.uid()::text"),
    "Author storage delete policy allows rollback strictly within own root folder"
  );

  assert(
    sqlContent.includes('"Administrators can read all submission assets"') &&
      sqlContent.includes("app_metadata") &&
      !sqlContent.includes("user_metadata"),
    "Admin storage read policy trusts only app_metadata, never user_metadata"
  );

  // 5. Table Privilege Boundaries (Least Privilege)
  assert(
    sqlContent.includes("GRANT SELECT, INSERT ON public.submissions TO authenticated;"),
    "Authenticated users granted SELECT and INSERT only"
  );

  assert(
    !sqlContent.includes("GRANT UPDATE ON public.submissions") &&
      !sqlContent.includes("GRANT DELETE ON public.submissions"),
    "Strict least privilege: No UPDATE or DELETE granted on public.submissions"
  );

  assert(
    sqlContent.includes("REVOKE ALL ON public.submissions FROM anon;") &&
      sqlContent.includes("REVOKE ALL ON public.submissions FROM PUBLIC;"),
    "Public and anonymous access strictly revoked from public.submissions"
  );

  // 6. Database Row Level Security Policies
  assert(
    sqlContent.includes('"Authors can insert own pending submissions"') &&
      sqlContent.includes("auth.uid() = user_id") &&
      sqlContent.includes("review_status = 'pending'") &&
      sqlContent.includes("reviewed_by IS NULL") &&
      sqlContent.includes("reviewed_at IS NULL") &&
      sqlContent.includes("review_notes IS NULL"),
    "Author INSERT policy enforces user ownership, pending status, and unassigned review fields"
  );

  assert(
    sqlContent.includes("private_epub_path LIKE (auth.uid()::text || '/%')"),
    "Author INSERT policy enforces private_epub_path scoping to auth.uid()"
  );

  assert(
    sqlContent.includes('"Authors can select own submissions"') &&
      sqlContent.includes("auth.uid() = user_id"),
    "Author SELECT policy enforces user isolation: authors read only own submissions"
  );

  assert(
    sqlContent.includes('"Administrators can select submissions"') &&
      sqlContent.includes("app_metadata"),
    "Admin queue SELECT policy is preserved"
  );

  // 7. Moderation Writes Deferred
  assert(
    !sqlContent.includes('CREATE POLICY "Administrators can update submissions"') &&
      !sqlContent.includes('CREATE POLICY "Authors can update own submissions"'),
    "No UPDATE policies created (moderation writes deferred to separate milestone)"
  );

  // 8. Standalone Verification Script Checks (Read-Only Catalog Verification)
  const verifyPath = path.resolve(
    process.cwd(),
    "supabase/tests/20261028_staging_submissions_verification.sql"
  );
  assert(fs.existsSync(verifyPath), "Standalone verification script exists in supabase/tests/");

  const verifyContent = fs.readFileSync(verifyPath, "utf-8");
  const cleanVerifySql = verifyContent
    .replace(/--.*$/gm, "")
    .replace(/'(?:[^'\\]|\\.)*'/g, "''");

  assert(
    !cleanVerifySql.includes("auth.users"),
    "Verification script contains zero queries to auth.users (avoids 42501 permission denied)"
  );

  assert(
    !/\bINSERT\s+INTO\b/i.test(cleanVerifySql) &&
      !/\bUPDATE\s+[a-z]/i.test(cleanVerifySql) &&
      !/\bDELETE\s+FROM\b/i.test(cleanVerifySql) &&
      !/\bTRUNCATE\b/i.test(cleanVerifySql) &&
      !/\bALTER\s+TABLE\b/i.test(cleanVerifySql) &&
      !/\bCREATE\s+/i.test(cleanVerifySql) &&
      !/\bDROP\s+/i.test(cleanVerifySql),
    "Verification script is strictly read-only: zero INSERT, UPDATE, DELETE, TRUNCATE, ALTER, CREATE, or DROP"
  );

  assert(
    !/\bSET\s+(LOCAL\s+)?ROLE\b/i.test(cleanVerifySql) &&
      !/\bGRANT\s+/i.test(cleanVerifySql) &&
      !/\bREVOKE\s+/i.test(cleanVerifySql),
    "Verification script runs safely under default SQL Editor connection role without role switching or DCL mutations"
  );

  assert(
    verifyContent.includes("storage.buckets") &&
      verifyContent.includes("pg_policies") &&
      verifyContent.includes("information_schema.role_table_grants"),
    "Verification script verifies buckets, storage policies, and table grants via catalogs"
  );

  assert(
    verifyContent.includes("rowsecurity") &&
      verifyContent.includes("pg_tables"),
    "Verification script verifies RLS active on storage.objects and public.submissions via pg_tables"
  );

  assert(
    verifyContent.includes("WITH") &&
      verifyContent.includes("category, check_name, status, details") &&
      verifyContent.includes("10. OVERALL VERIFICATION"),
    "Verification script returns a unified tabular report with check category, status, and details in SQL Editor results grid"
  );

  assert(
    verifyContent.includes("cmd = 'INSERT'") &&
      verifyContent.includes("with_check ILIKE '%auth.uid() = user_id%'") &&
      verifyContent.includes("with_check ILIKE '%pending%'") &&
      verifyContent.includes("qual ILIKE '%app_metadata%'"),
    "Verification script validates policy commands, roles, USING/WITH CHECK expressions, and scoping rules"
  );

  // 9. Android Client Storage Path Compatibility
  const authorUuid = "11111111-1111-4111-a111-111111111111";
  const foreignUuid = "22222222-2222-4222-a222-222222222222";
  const submissionId = "33333333-3333-4333-a333-333333333333";

  const androidEpubPath = `${authorUuid}/${submissionId}_manuscript.epub`;
  const androidCoverPath = `${authorUuid}/${submissionId}_cover.jpg`;

  assert(
    androidEpubPath.startsWith(`${authorUuid}/`) &&
      isScopedSubmissionStoragePath(authorUuid, androidEpubPath),
    "Android generated EPUB path complies with SQL policy scoping check"
  );

  assert(
    androidCoverPath.startsWith(`${authorUuid}/`) &&
      isScopedSubmissionStoragePath(authorUuid, androidCoverPath),
    "Android generated cover path complies with SQL policy scoping check"
  );

  assert(
    !androidEpubPath.startsWith(`${foreignUuid}/`) &&
      !isScopedSubmissionStoragePath(foreignUuid, androidEpubPath),
    "Foreign author cannot access or insert paths owned by Author 1"
  );

  if (failed > 0) {
    console.error(`\n=== Migration Tests Failed: ${failed} errors ===`);
    process.exit(1);
  }
  console.log(`\n=== All ${passed} Staging Migration Quality Checks Passed! ===\n`);
}

runStagingSubmissionMigrationTests();
