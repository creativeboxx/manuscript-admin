/* eslint-disable @typescript-eslint/no-unused-vars */
/**
 * Submissions Queue & Moderation Validation Tests (Phase 2)
 *
 * Verifies:
 * 1. Status and pagination validation and bounding.
 * 2. Search input sanitization and PostgREST injection prevention.
 * 3. Status counts aggregation and date formatting.
 * 4. Error classification: Distinct error handling for permissions (42501),
 *    missing tables (42P01), and non-masking of errors as empty queues.
 * 5. Deterministic sorting and query parameters.
 * 6. Server-side administrator authorization checks.
 */

import {
  boundPagination,
  sanitizeSubmissionSearch,
  parseSubmissionStatusCounts,
  formatSubmissionDate,
  executeGetSubmissionsCore,
} from "../submissions/query";
import {
  isValidSubmissionStatus,
  SUBMISSION_REVIEW_STATUSES,
  type Submission,
} from "../types/submission";
import { verifyAdminRole } from "../auth/admin";
import type { SupabaseClient, User } from "@supabase/supabase-js";

async function runSubmissionsQueueTests() {
  console.log("=== Running Submissions Queue & Moderation Validation Tests (Phase 2) ===");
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
  // 1. Status Validation (isValidSubmissionStatus)
  // --------------------------------------------------------------------------
  console.log("\n--- 1. Submission Status Validation ---");
  for (const status of SUBMISSION_REVIEW_STATUSES) {
    assert(
      isValidSubmissionStatus(status),
      `Status "${status}" is recognized as a valid review status`
    );
  }

  assert(
    !isValidSubmissionStatus("under_review"),
    '"under_review" is rejected as an invalid status (does not exist in production schema)'
  );
  assert(
    !isValidSubmissionStatus("all"),
    '"all" is a UI filter value, not a valid database row review_status'
  );
  assert(
    !isValidSubmissionStatus("published"),
    '"published" belongs to books, not submissions'
  );
  assert(
    !isValidSubmissionStatus("draft"),
    '"draft" belongs to books, not submissions'
  );
  assert(
    !isValidSubmissionStatus(""),
    "Empty string is rejected as an invalid status"
  );
  assert(
    !isValidSubmissionStatus(null),
    "Null is rejected as an invalid status"
  );
  assert(
    !isValidSubmissionStatus(undefined),
    "Undefined is rejected as an invalid status"
  );

  // --------------------------------------------------------------------------
  // 2. Pagination Bounding & Normalization (boundPagination)
  // --------------------------------------------------------------------------
  console.log("\n--- 2. Pagination Bounding & Normalization ---");

  // Default parameters
  const def = boundPagination();
  assert(
    def.page === 1 && def.pageSize === 10 && def.from === 0 && def.to === 9,
    "Default pagination returns page 1, pageSize 10, range 0..9"
  );

  // Negative and zero page handling
  const zeroPage = boundPagination(0, 10);
  assert(
    zeroPage.page === 1 && zeroPage.from === 0,
    "Page 0 is normalized to page 1"
  );

  const negPage = boundPagination(-5, 10);
  assert(
    negPage.page === 1 && negPage.from === 0,
    "Negative page -5 is clamped to page 1"
  );

  // Float/decimal page
  const floatPage = boundPagination(3.7, 10);
  assert(
    floatPage.page === 3 && floatPage.from === 20,
    "Fractional page 3.7 is floored to integer 3"
  );

  // PageSize bounding (min 1, max 50)
  const excessivePageSize = boundPagination(1, 150);
  assert(
    excessivePageSize.pageSize === 50 && excessivePageSize.to === 49,
    "Excessive pageSize (150) is capped to maximum of 50"
  );

  const zeroPageSize = boundPagination(1, 0);
  assert(
    zeroPageSize.pageSize === 1 && zeroPageSize.to === 0,
    "Zero pageSize is bounded to minimum of 1"
  );

  const negPageSize = boundPagination(1, -20);
  assert(
    negPageSize.pageSize === 1,
    "Negative pageSize is bounded to minimum of 1"
  );

  // Computed range on page 4 with pageSize 15
  const page4 = boundPagination(4, 15);
  assert(
    page4.page === 4 &&
      page4.pageSize === 15 &&
      page4.from === 45 &&
      page4.to === 59,
    "Page 4 with pageSize 15 accurately computes from=45, to=59"
  );

  // --------------------------------------------------------------------------
  // 3. Search Input Sanitization (sanitizeSubmissionSearch)
  // --------------------------------------------------------------------------
  console.log("\n--- 3. Search Input Sanitization ---");

  assert(
    sanitizeSubmissionSearch("") === "",
    "Empty string input returns empty string"
  );
  assert(
    sanitizeSubmissionSearch(undefined) === "",
    "Undefined input safely returns empty string"
  );

  assert(
    sanitizeSubmissionSearch("Pride and Prejudice") === "Pride and Prejudice",
    "Clean alphanumeric search query is preserved verbatim"
  );

  assert(
    sanitizeSubmissionSearch("   Frankenstein   ") === "Frankenstein",
    "Leading and trailing whitespace is trimmed"
  );

  assert(
    sanitizeSubmissionSearch("The    Great     Gatsby") === "The Great Gatsby",
    "Multiple consecutive spaces are collapsed into a single space"
  );

  // PostgREST filter character stripping: `,`, `(`, `)`, `"`, `\`, `%`
  const injectionInput = 'Robert, Downey (Jr.) %admin% "drop table"\\test';
  const sanitized = sanitizeSubmissionSearch(injectionInput);
  assert(
    !sanitized.includes(",") &&
      !sanitized.includes("(") &&
      !sanitized.includes(")") &&
      !sanitized.includes("%") &&
      !sanitized.includes('"') &&
      !sanitized.includes("\\"),
    "PostgREST filter delimiter characters (comma, parens, quotes, backslash, percent) are completely stripped"
  );
  assert(
    sanitized === "Robert Downey Jr. admin drop table test",
    "Sanitized output matches expected whitespace-collapsed tokens"
  );

  // Length capping at 100 characters
  const longInput = "a".repeat(250);
  const capped = sanitizeSubmissionSearch(longInput);
  assert(
    capped.length === 100,
    "Length of oversized search query is strictly capped at 100 characters"
  );

  // --------------------------------------------------------------------------
  // 4. Status Counts Aggregation (parseSubmissionStatusCounts)
  // --------------------------------------------------------------------------
  console.log("\n--- 4. Status Counts Aggregation ---");

  const emptyCounts = parseSubmissionStatusCounts([]);
  assert(
    emptyCounts.total === 0 &&
      emptyCounts.pending === 0 &&
      emptyCounts.approved === 0 &&
      emptyCounts.rejected === 0,
    "Empty row set aggregates to zero across all statuses"
  );

  const nullCounts = parseSubmissionStatusCounts(null);
  assert(
    nullCounts.total === 0 && nullCounts.pending === 0,
    "Null row set safely defaults to zero counts"
  );

  const mockRows = [
    { review_status: "pending" },
    { review_status: "pending" },
    { review_status: "approved" },
    { review_status: "rejected" },
    { review_status: "rejected" },
    { review_status: "rejected" },
    { review_status: "corrupted_status" }, // invalid status
  ];

  const aggregated = parseSubmissionStatusCounts(mockRows);
  assert(
    aggregated.total === 7,
    "Total count includes all rows returned from backend"
  );
  assert(
    aggregated.pending === 2,
    "Pending count accurately aggregated (2)"
  );
  assert(
    aggregated.approved === 1,
    "Approved count accurately aggregated (1)"
  );
  assert(
    aggregated.rejected === 3,
    "Rejected count accurately aggregated (3)"
  );

  // --------------------------------------------------------------------------
  // 5. Date Formatting (formatSubmissionDate)
  // --------------------------------------------------------------------------
  console.log("\n--- 5. Date Formatting ---");

  assert(formatSubmissionDate(null) === "—", "Null date returns fallback em-dash");
  assert(formatSubmissionDate(undefined) === "—", "Undefined date returns fallback em-dash");
  assert(formatSubmissionDate("not-a-valid-date") === "—", "Malformed date string returns fallback em-dash");

  const formattedDate = formatSubmissionDate("2026-10-24T12:00:00Z");
  assert(
    formattedDate.includes("2026") && formattedDate.includes("Oct"),
    "Valid ISO string is properly formatted into readable date"
  );

  // --------------------------------------------------------------------------
  // 6. executeGetSubmissionsCore: Error Differentiation & Query Handling
  // --------------------------------------------------------------------------
  console.log("\n--- 6. Query Executor: Error Differentiation & Determinism ---");

  // A. Permission Denied (42501) on counts query
  const permDeniedCountsClient = {
    from: (_table: string) => ({
      select: async () => ({
        data: null,
        error: { code: "42501", message: "permission denied for table submissions" },
      }),
    }),
  } as unknown as SupabaseClient;

  const permDeniedResult = await executeGetSubmissionsCore(permDeniedCountsClient);
  assert(
    permDeniedResult.success === false,
    "42501 permission error produces success=false"
  );
  assert(
    typeof permDeniedResult.error === "string" &&
      permDeniedResult.error.includes("Permission denied for submissions table"),
    "42501 error returns explicit RLS policy diagnostic, NEVER masking as empty queue"
  );

  // B. Missing Table (42P01)
  const missingTableClient = {
    from: (_table: string) => ({
      select: async () => ({
        data: null,
        error: { code: "42P01", message: 'relation "submissions" does not exist' },
      }),
    }),
  } as unknown as SupabaseClient;

  const missingTableResult = await executeGetSubmissionsCore(missingTableClient);
  assert(
    missingTableResult.success === false &&
      Boolean(missingTableResult.error?.includes("submissions table was not found")),
    "42P01 error returns explicit schema missing diagnostic"
  );

  // C. Genuine Empty Result
  const genuineEmptyClient = {
    from: (_table: string) => ({
      select: (fields?: string, options?: { count?: string }) => {
        if (fields === "review_status") {
          return Promise.resolve({ data: [], error: null });
        }
        return {
          order: () => ({
            order: () => ({
              range: () => Promise.resolve({ data: [], count: 0, error: null }),
            }),
          }),
        };
      },
    }),
  } as unknown as SupabaseClient;

  const genuineEmptyResult = await executeGetSubmissionsCore(genuineEmptyClient);
  assert(
    genuineEmptyResult.success === true &&
      Array.isArray(genuineEmptyResult.data) &&
      genuineEmptyResult.data.length === 0 &&
      genuineEmptyResult.totalCount === 0,
    "Genuine empty queue produces success=true with empty data array and totalCount=0"
  );

  // D. Invalid status filter rejected before database call
  const validClient = {
    from: () => ({
      select: () => Promise.resolve({ data: [], error: null }),
    }),
  } as unknown as SupabaseClient;

  // @ts-expect-error Testing runtime invalid status
  const invalidStatusRes = await executeGetSubmissionsCore(validClient, { status: "invalid_status" });
  assert(
    invalidStatusRes.success === false &&
      Boolean(invalidStatusRes.error?.includes("Invalid status filter")),
    "Invalid status filter is caught and rejected with descriptive error"
  );

  // E. Verified query structure and deterministic sorting
  let capturedColumns = "";
  const capturedOrders: Array<{ column: string; ascending: boolean }> = [];
  let capturedRange: { from: number; to: number } | null = null;
  let capturedOrFilter = "";

  const mockSubmission: Submission = {
    id: "sub-1111-2222-3333-444455556666",
    user_id: "usr-9999-8888-7777-666655554444",
    title: "The Odyssey",
    author_name: "Homer",
    description: "Epic poetry",
    original_filename: "odyssey.epub",
    private_epub_path: "usr-9999-8888-7777-666655554444/odyssey.epub",
    private_cover_path: null,
    review_status: "pending",
    review_notes: null,
    reviewed_by: null,
    reviewed_at: null,
    created_at: "2026-10-24T10:00:00Z",
  };

  const inspectionClient = {
    from: (table: string) => {
      assert(table === "submissions", "Query targets public.submissions table exclusively");
      return {
        select: (fields: string, options?: { count?: string }) => {
          if (fields === "review_status") {
            return Promise.resolve({
              data: [{ review_status: "pending" }],
              error: null,
            });
          }
          capturedColumns = fields;
          const chainable = {
            or: (orFilter: string) => {
              capturedOrFilter = orFilter;
              return chainable;
            },
            eq: (_col: string, _val: unknown) => chainable,
            order: (col: string, opts: { ascending: boolean }) => {
              capturedOrders.push({ column: col, ascending: opts.ascending });
              return chainable;
            },
            range: (from: number, to: number) => {
              capturedRange = { from, to };
              return Promise.resolve({
                data: [mockSubmission],
                count: 1,
                error: null,
              });
            },
          };
          return chainable;
        },
      };
    },
  } as unknown as SupabaseClient;

  const searchRes = await executeGetSubmissionsCore(inspectionClient, {
    search: "Odyssey",
    sortBy: "newest",
    page: 2,
    pageSize: 10,
  });

  assert(
    searchRes.success === true &&
      Array.isArray(searchRes.data) &&
      searchRes.data.length === 1,
    "Successful execution returns loaded submission record"
  );

  // Check columns selected: only verified columns in public.submissions
  assert(
    capturedColumns ===
      "id, user_id, title, author_name, description, original_filename, private_epub_path, private_cover_path, review_status, review_notes, reviewed_by, reviewed_at, created_at",
    "Query selects exclusively the 13 verified columns in public.submissions"
  );

  // Check search filter
  assert(
    capturedOrFilter === "title.ilike.%Odyssey%,author_name.ilike.%Odyssey%",
    "Search builds case-insensitive ILIKE query across title and author_name"
  );

  // Check deterministic sorting: primary created_at desc, secondary id asc tie-breaker
  assert(
    capturedOrders.length === 2 &&
      capturedOrders[0].column === "created_at" &&
      capturedOrders[0].ascending === false &&
      capturedOrders[1].column === "id" &&
      capturedOrders[1].ascending === true,
    "Sorting applies deterministic created_at DESC with id ASC tie-breaker"
  );

  // Check pagination range for page 2, pageSize 10
  const rangeValid =
    capturedRange !== null &&
    (capturedRange as { from: number; to: number }).from === 10 &&
    (capturedRange as { from: number; to: number }).to === 19;
  assert(
    rangeValid,
    "Range correctly computed as 10..19 for page 2"
  );

  // --------------------------------------------------------------------------
  // 7. Server-side Administrator Authorization (verifyAdminRole)
  // --------------------------------------------------------------------------
  console.log("\n--- 7. Administrator Authorization Verification ---");

  // A. Null user (unauthenticated)
  const unauth = verifyAdminRole(null);
  assert(
    unauth.isAdmin === false && unauth.role === "unauthenticated",
    "Null user is rejected as unauthenticated"
  );

  // B. Regular authenticated reader lacking admin claim
  const readerUser: User = {
    id: "reader-uuid",
    app_metadata: {},
    user_metadata: {},
    aud: "authenticated",
    created_at: "2026-10-24T00:00:00Z",
    email: "reader@example.com",
  };
  const readerRes = verifyAdminRole(readerUser);
  assert(
    readerRes.isAdmin === false,
    "Regular authenticated user lacking admin claims is rejected"
  );

  // C. Client-spoofed user_metadata
  const spoofedUser: User = {
    id: "hacker-uuid",
    app_metadata: {},
    user_metadata: { role: "admin", is_admin: true },
    aud: "authenticated",
    created_at: "2026-10-24T00:00:00Z",
    email: "hacker@example.com",
  };
  const spoofedRes = verifyAdminRole(spoofedUser);
  assert(
    spoofedRes.isAdmin === false,
    "Client-controlled user_metadata admin spoofing is strictly rejected"
  );

  // D. Legitimate admin via app_metadata.role = 'admin'
  const adminUser1: User = {
    id: "admin-uuid-1",
    app_metadata: { role: "admin" },
    user_metadata: {},
    aud: "authenticated",
    created_at: "2026-10-24T00:00:00Z",
    email: "editor@manuscript.internal",
  };
  const adminRes1 = verifyAdminRole(adminUser1);
  assert(
    adminRes1.isAdmin === true,
    "User with app_metadata.role='admin' is verified as administrator"
  );

  // E. Legitimate admin via app_metadata.is_admin = true
  const adminUser2: User = {
    id: "admin-uuid-2",
    app_metadata: { is_admin: true },
    user_metadata: {},
    aud: "authenticated",
    created_at: "2026-10-24T00:00:00Z",
    email: "lead@manuscript.internal",
  };
  const adminRes2 = verifyAdminRole(adminUser2);
  assert(
    adminRes2.isAdmin === true,
    "User with app_metadata.is_admin=true is verified as administrator"
  );

  // F. Legitimate admin via app_metadata.user_role = 'admin'
  const adminUser3: User = {
    id: "admin-uuid-3",
    app_metadata: { user_role: "admin" },
    user_metadata: {},
    aud: "authenticated",
    created_at: "2026-10-24T00:00:00Z",
    email: "lead2@manuscript.internal",
  };
  const adminRes3 = verifyAdminRole(adminUser3);
  assert(
    adminRes3.isAdmin === true,
    "User with app_metadata.user_role='admin' is verified as administrator"
  );

  // --------------------------------------------------------------------------
  // Summary
  // --------------------------------------------------------------------------
  console.log(`\n========================================`);
  console.log(`Total: ${passed + failed} | Passed: ${passed} | Failed: ${failed}`);
  console.log(`========================================\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

runSubmissionsQueueTests().catch((err) => {
  console.error("Test runner failed:", err);
  process.exit(1);
});
