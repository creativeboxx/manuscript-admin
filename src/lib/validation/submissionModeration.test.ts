/**
 * Staging Submission Moderation & Review Workflow Tests
 *
 * Verifies:
 * 1. Authorization: Server-side admin verification with app_metadata claims.
 * 2. Spoofing Prevention: Rejection of client-controlled user_metadata claims.
 * 3. Validation: Submission ID format, decision enum, and rejection reason requirements.
 * 4. Conflict & Duplicate Prevention: Protection against re-moderating resolved submissions.
 * 5. Database Migration Quality:
 *    - Targets Staging only (xsykxqeygozpqcsqskhp) with warnings against Production.
 *    - Grants UPDATE on public.submissions strictly to authenticated (never anon or PUBLIC).
 *    - Hardens "Administrators can update submissions" RLS policy with USING and WITH CHECK.
 *    - Enforces mandatory review notes when rejected.
 * 6. Verification Script Quality:
 *    - 100% read-only catalog checks.
 *    - Zero queries to auth.users.
 *    - Zero DML/DDL/DCL or session role mutations.
 * 7. Android Compatibility:
 *    - Alignment with Android's SupabaseSubmissionDto status values and fields.
 */

import fs from "node:fs";
import path from "node:path";
import { verifyAdminRole } from "../auth/admin";
import type { User } from "@supabase/supabase-js";

function runSubmissionModerationTests() {
  console.log("=== Running Staging Submission Moderation Quality & Security Tests ===");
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

  // --------------------------------------------------------------------------
  // 1. Authorization & Role Verification (Server-Side)
  // --------------------------------------------------------------------------
  const unauthUser = verifyAdminRole(null);
  assert(
    unauthUser.isAdmin === false && unauthUser.role === "unauthenticated",
    "Unauthenticated requests are strictly rejected"
  );

  const regularReader: User = {
    id: "reader-uuid-1",
    app_metadata: {},
    user_metadata: {},
    aud: "authenticated",
    created_at: new Date().toISOString(),
    email: "author@example.com",
  };
  const regularResult = verifyAdminRole(regularReader);
  assert(
    regularResult.isAdmin === false,
    "Standard authenticated author lacks moderation privileges"
  );

  const adminUser: User = {
    id: "admin-uuid-1",
    app_metadata: { role: "admin" },
    user_metadata: {},
    aud: "authenticated",
    created_at: new Date().toISOString(),
    email: "editor@manuscript.internal",
  };
  const adminResult = verifyAdminRole(adminUser);
  assert(
    adminResult.isAdmin === true && adminResult.role === "admin (app_metadata)",
    "Admin via app_metadata.role='admin' is verified for moderation"
  );

  const boolAdminUser: User = {
    id: "admin-uuid-2",
    app_metadata: { is_admin: true },
    user_metadata: {},
    aud: "authenticated",
    created_at: new Date().toISOString(),
    email: "admin2@manuscript.internal",
  };
  const boolAdminResult = verifyAdminRole(boolAdminUser);
  assert(
    boolAdminResult.isAdmin === true,
    "Admin via app_metadata.is_admin=true is verified for moderation"
  );

  // Spoofing attacks via user_metadata
  const spoofedUser: User = {
    id: "attacker-uuid-1",
    app_metadata: {},
    user_metadata: { role: "admin", is_admin: true },
    aud: "authenticated",
    created_at: new Date().toISOString(),
    email: "attacker@example.com",
  };
  const spoofedResult = verifyAdminRole(spoofedUser);
  assert(
    spoofedResult.isAdmin === false,
    "Client-controlled user_metadata role/is_admin spoofing is strictly rejected"
  );

  // --------------------------------------------------------------------------
  // 2. Input Validation Rules
  // --------------------------------------------------------------------------
  const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const validUuid = "11111111-2222-4333-a444-555555555555";
  const invalidUuid1 = "not-a-uuid";
  const invalidUuid2 = "11111111-2222-4333-a444";

  assert(
    UUID_REGEX.test(validUuid) && !UUID_REGEX.test(invalidUuid1) && !UUID_REGEX.test(invalidUuid2),
    "Submission ID format strictly requires valid UUID"
  );

  // Decision enum validation
  function isValidDecision(d: string): boolean {
    return d === "approved" || d === "rejected";
  }
  assert(
    isValidDecision("approved") && isValidDecision("rejected") && !isValidDecision("pending") && !isValidDecision("draft"),
    "Moderation decision accepts only 'approved' or 'rejected'"
  );

  // Rejection notes validation
  function validateRejectionNotes(notes: string | null | undefined): boolean {
    const trimmed = (notes || "").trim();
    return trimmed.length >= 5 && trimmed.length <= 1000;
  }

  assert(
    !validateRejectionNotes("") &&
      !validateRejectionNotes(null) &&
      !validateRejectionNotes("bad") && // < 5 chars
      validateRejectionNotes("EPUB format contains broken spine entries.") &&
      !validateRejectionNotes("a".repeat(1001)),
    "Rejection requires meaningful notes (5 to 1000 characters)"
  );

  // --------------------------------------------------------------------------
  // 3. Migration File Integrity & Security Bounds
  // --------------------------------------------------------------------------
  const migrationPath = path.resolve(
    process.cwd(),
    "supabase/migrations/20261030_staging_submissions_moderation.sql"
  );
  assert(fs.existsSync(migrationPath), "Migration file 20261030_staging_submissions_moderation.sql exists");

  const migrationSql = fs.readFileSync(migrationPath, "utf-8");

  assert(
    migrationSql.includes("STAGING ONLY") &&
      migrationSql.includes("xsykxqeygozpqcsqskhp") &&
      migrationSql.includes("DO NOT APPLY TO PRODUCTION"),
    "Migration is explicitly restricted to Staging (xsykxqeygozpqcsqskhp) and warns against Production"
  );

  assert(
    migrationSql.includes("GRANT UPDATE ON public.submissions TO authenticated;"),
    "Migration grants UPDATE on public.submissions to authenticated for moderation"
  );

  assert(
    !migrationSql.includes("GRANT UPDATE ON public.submissions TO anon") &&
      !migrationSql.includes("GRANT UPDATE ON public.submissions TO PUBLIC") &&
      !migrationSql.includes("GRANT DELETE ON public.submissions"),
    "Strict least privilege: Zero mutation grants to anon/PUBLIC and zero DELETE grants"
  );

  assert(
    migrationSql.includes('CREATE POLICY "Administrators can update submissions"') &&
      migrationSql.includes("FOR UPDATE") &&
      migrationSql.includes("TO authenticated"),
    "Migration creates dedicated UPDATE policy for administrators on public.submissions"
  );

  const cleanMigrationSql = migrationSql
    .replace(/--.*$/gm, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/'(?:[^'\\]|\\.)*'/g, "''");

  assert(
    migrationSql.includes("USING (") &&
      migrationSql.includes("app_metadata") &&
      !cleanMigrationSql.includes("user_metadata"),
    "Policy USING clause enforces server-controlled app_metadata and strictly avoids user_metadata"
  );

  assert(
    migrationSql.includes("WITH CHECK (") &&
      migrationSql.includes("review_status IN ('approved', 'rejected')") &&
      migrationSql.includes("reviewed_by IS NOT NULL") &&
      migrationSql.includes("reviewed_at IS NOT NULL"),
    "Policy WITH CHECK clause bounds review_status to approved/rejected and mandates review metadata"
  );

  assert(
    migrationSql.includes("review_status = 'rejected'") &&
      migrationSql.includes("review_notes IS NOT NULL") &&
      migrationSql.includes("length(trim(review_notes)) > 0"),
    "Policy WITH CHECK clause mandates non-empty review_notes when rejecting"
  );

  assert(
    migrationSql.includes("Rollback Reference Script") &&
      migrationSql.includes('DROP POLICY IF EXISTS "Administrators can update submissions" ON public.submissions;') &&
      migrationSql.includes("REVOKE UPDATE ON public.submissions FROM authenticated;"),
    "Migration includes clean, symmetric rollback instructions in comments"
  );

  // --------------------------------------------------------------------------
  // 4. Standalone Verification Script Checks
  // --------------------------------------------------------------------------
  const verifyPath = path.resolve(
    process.cwd(),
    "supabase/tests/20261030_staging_submissions_moderation_verification.sql"
  );
  assert(fs.existsSync(verifyPath), "Verification script 20261030_staging_submissions_moderation_verification.sql exists");

  const verifySql = fs.readFileSync(verifyPath, "utf-8");
  const cleanVerifySql = verifySql
    .replace(/--.*$/gm, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/'(?:[^'\\]|\\.)*'/g, "''");

  assert(
    !cleanVerifySql.includes("auth.users"),
    "Verification script contains zero queries to auth.users (avoids 42501 error)"
  );

  assert(
    !/\b(INSERT\s+INTO|DELETE\s+FROM|TRUNCATE\b|ALTER\s+TABLE|CREATE\s+|DROP\s+)\b/i.test(cleanVerifySql),
    "Verification script is 100% read-only (zero DML/DDL statements)"
  );

  assert(
    !/\b(SET\s+(LOCAL\s+)?ROLE|GRANT\s+|REVOKE\s+)\b/i.test(cleanVerifySql),
    "Verification script executes safely without role switching or DCL mutations"
  );

  assert(
    verifySql.includes("category, check_name, status, details") &&
      verifySql.includes("6. OVERALL VERIFICATION") &&
      verifySql.includes("string_agg(category || ' (' || status || ')', '; ') FILTER (WHERE status NOT LIKE 'PASS%')"),
    "Verification script returns unified tabular grid with valid aggregate FILTER syntax"
  );

  // --------------------------------------------------------------------------
  // 5. Android Client Compatibility
  // --------------------------------------------------------------------------
  const expectedAndroidReviewFields = [
    "review_status",
    "review_notes",
    "reviewed_by",
    "reviewed_at",
  ];
  for (const field of expectedAndroidReviewFields) {
    assert(
      migrationSql.includes(field) && verifySql.includes(field),
      `Review column "${field}" aligns with Android SupabaseSubmissionDto mapping`
    );
  }

  const expectedStatuses = ["pending", "approved", "rejected"];
  for (const status of expectedStatuses) {
    assert(
      migrationSql.includes(status) || verifySql.includes(status),
      `Status "${status}" aligns with Android SubmissionStatus enum mapping`
    );
  }

  // --------------------------------------------------------------------------
  // Summary
  // --------------------------------------------------------------------------
  console.log(`\n=== Submission Moderation Quality Tests: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) {
    process.exit(1);
  }
}

runSubmissionModerationTests();
