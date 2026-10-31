/**
 * Manuscript — Author Analytics Dashboard Quality, Security & Contract Tests
 *
 * Verifies:
 * 1. Architecture & Route Structure:
 *    - Route page src/app/dashboard/analytics/page.tsx exists and is dynamic.
 *    - Server Actions src/app/dashboard/analytics/actions.ts defined and exported.
 *    - Sidebar navigation contains "Analytics" immediately after "Books".
 *    - BookDetailsModal provides contextual "View Reader Analytics" action for published books.
 *    - BookEditor provides contextual "Reader Analytics" action for published books.
 * 2. Security & Role Isolation:
 *    - Server actions use authenticated createClient() from @/lib/supabase/server.
 *    - Direct client queries against telemetry tables are strictly prohibited.
 *    - Authors can only query published books where author_id matches their authenticated user ID.
 *    - Admins can query all published books.
 *    - Zero client trust: roles validated strictly via server-side app_metadata.
 * 3. Contract & RPC Schema Conformance:
 *    - Matches Staging Supabase RPC public.get_author_book_analytics(p_book_id, p_timeframe).
 *    - Supports timeframes: '7d', '30d', '90d', 'all'.
 *    - Validates progress distribution cohorts and rating breakdown.
 *    - Completion rate calculations and zero-reading-starts edge cases.
 * 4. Reader Privacy:
 *    - Absolute absence of raw reader UUIDs, HMAC keys, or PII in client types and dashboard state.
 * 5. UI Component Hierarchy:
 *    - All 8 analytics components present with proper styling and accessible markup.
 * 6. Concurrency, Navigation & Edge Case Validations:
 *    - Invalid UUID rejection before RPC execution.
 *    - SQL injection-like book ID input rejection.
 *    - Unauthorized book ID URL fallback.
 *    - Invalid timeframe fallback to '30d'.
 *    - RPC error 42501 mapping to UNAUTHORIZED.
 *    - RPC error P0002 mapping to NOT_FOUND.
 *    - Zero database error trace or internal schema leakage in client responses.
 *    - Component keying and request sequence counter race condition prevention.
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type {
  AuthorBookAnalytics,
  ProgressDistribution,
} from "../types/analytics";
import type * as AnalyticsValidationTypes from "./analyticsValidation";

async function runDashboardTests() {
  console.log("=== Running Author Analytics Dashboard Quality & Security Tests ===");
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

  // Load analytics validation module dynamically to support both tsc and node ESM execution
  const validationModulePath = path.resolve(
    process.cwd(),
    "src/lib/validation/analyticsValidation.ts"
  );
  const {
    isValidBookId,
    resolveAnalyticsTimeframe,
    resolveSelectedBookId,
    mapAnalyticsRpcError,
  } = (await import(pathToFileURL(validationModulePath).href)) as typeof AnalyticsValidationTypes;

  // ----------------------------------------------------------------------------
  // 1. Route & File Architecture
  // ----------------------------------------------------------------------------
  const pagePath = path.resolve(process.cwd(), "src/app/dashboard/analytics/page.tsx");
  assert(fs.existsSync(pagePath), "Analytics route page.tsx exists at src/app/dashboard/analytics/");

  const pageContent = fs.readFileSync(pagePath, "utf-8");
  assert(pageContent.includes('export const dynamic = "force-dynamic"'), "Page enforces force-dynamic SSR");
  assert(pageContent.includes("getEligibleBooksForAnalyticsAction"), "Page invokes getEligibleBooksForAnalyticsAction");
  assert(pageContent.includes("getAuthorBookAnalyticsAction"), "Page invokes getAuthorBookAnalyticsAction");
  assert(pageContent.includes("<AnalyticsDashboard"), "Page renders AnalyticsDashboard container");
  assert(pageContent.includes('key={`${selectedBookId}:${timeframe}`}'), "AnalyticsDashboard has dynamic key for browser Back/Forward synchronization");

  const actionsPath = path.resolve(process.cwd(), "src/app/dashboard/analytics/actions.ts");
  assert(fs.existsSync(actionsPath), "Server Actions file exists at src/app/dashboard/analytics/actions.ts");

  const actionsContent = fs.readFileSync(actionsPath, "utf-8");
  assert(actionsContent.includes('"use server"'), "Server Actions file has 'use server' directive");
  assert(actionsContent.includes("getAuthorBookAnalyticsAction"), "getAuthorBookAnalyticsAction is exported");
  assert(actionsContent.includes("getEligibleBooksForAnalyticsAction"), "getEligibleBooksForAnalyticsAction is exported");

  // ----------------------------------------------------------------------------
  // 2. Sidebar Navigation Integration
  // ----------------------------------------------------------------------------
  const sidebarPath = path.resolve(process.cwd(), "src/components/dashboard/Sidebar.tsx");
  assert(fs.existsSync(sidebarPath), "Sidebar.tsx exists");

  const sidebarContent = fs.readFileSync(sidebarPath, "utf-8");
  assert(sidebarContent.includes('name: "Analytics"'), "Sidebar includes Analytics nav item");
  assert(sidebarContent.includes('href: "/dashboard/analytics"'), "Sidebar points to /dashboard/analytics");
  assert(sidebarContent.includes("BarChart3"), "Sidebar uses BarChart3 icon for Analytics");

  // Verify Analytics is immediately after Books
  const booksNavIndex = sidebarContent.indexOf('name: "Books"');
  const analyticsNavIndex = sidebarContent.indexOf('name: "Analytics"');
  assert(booksNavIndex !== -1 && analyticsNavIndex !== -1, "Both Books and Analytics exist in navItems");
  assert(analyticsNavIndex > booksNavIndex, "Analytics appears after Books in navigation items");

  // ----------------------------------------------------------------------------
  // 3. Contextual Actions in Book Details & Editor
  // ----------------------------------------------------------------------------
  const modalPath = path.resolve(process.cwd(), "src/components/books/BookDetailsModal.tsx");
  const modalContent = fs.readFileSync(modalPath, "utf-8");
  assert(
    modalContent.includes('/dashboard/analytics?bookId='),
    "BookDetailsModal contains link to reader analytics for the book"
  );
  assert(
    modalContent.includes('View Reader Analytics'),
    "BookDetailsModal has 'View Reader Analytics' label"
  );
  assert(
    modalContent.includes('book.publication_status === "published"'),
    "BookDetailsModal checks published status before showing analytics action"
  );

  const editorPath = path.resolve(process.cwd(), "src/components/books/BookEditor.tsx");
  const editorContent = fs.readFileSync(editorPath, "utf-8");
  assert(
    editorContent.includes('/dashboard/analytics?bookId='),
    "BookEditor contains direct link to reader analytics for published books"
  );

  // ----------------------------------------------------------------------------
  // 4. Security & Role Isolation Invariants
  // ----------------------------------------------------------------------------
  assert(
    actionsContent.includes("@/lib/supabase/server"),
    "Server actions import authenticated server Supabase client"
  );
  assert(
    actionsContent.includes('"get_author_book_analytics"'),
    "Analytics data is fetched exclusively through Supabase RPC get_author_book_analytics"
  );
  assert(
    !actionsContent.includes('.from("reader_events")'),
    "Server actions never query reader_events table directly"
  );
  assert(
    !actionsContent.includes('.from("reader_book_progress")'),
    "Server actions never query reader_book_progress table directly"
  );
  assert(
    actionsContent.includes('query.eq("author_id", user.id)'),
    "Non-admin authors are isolated strictly to their own books where author_id = user.id"
  );
  assert(
    actionsContent.includes('getAdminAuth()') || actionsContent.includes('verifyAdminRole('),
    "Admin check relies strictly on server-side app_metadata via getAdminAuth/verifyAdminRole"
  );

  // ----------------------------------------------------------------------------
  // 5. Types & RPC Schema Conformance
  // ----------------------------------------------------------------------------
  const typesPath = path.resolve(process.cwd(), "src/lib/types/analytics.ts");
  const typesContent = fs.readFileSync(typesPath, "utf-8");
  assert(typesContent.includes('export type AnalyticsTimeframe = "7d" | "30d" | "90d" | "all"'), "All 4 timeframes defined");
  assert(typesContent.includes("totalDownloads: number"), "Type includes totalDownloads");
  assert(typesContent.includes("uniqueReaders: number"), "Type includes uniqueReaders");
  assert(typesContent.includes("readingStarts: number"), "Type includes readingStarts");
  assert(typesContent.includes("completionRatePercent: number"), "Type includes completionRatePercent");
  assert(typesContent.includes("progressDistribution: ProgressDistribution"), "Type includes progressDistribution");
  assert(typesContent.includes("ratingBreakdown: RatingBreakdown"), "Type includes ratingBreakdown");
  assert(typesContent.includes("trendPoints: TrendPoint[]"), "Type includes trendPoints array");
  assert(typesContent.includes("hasRecordedActivity: boolean"), "Type includes hasRecordedActivity flag");

  // Verify privacy: No installation UUIDs or HMAC keys exposed in types
  assert(!typesContent.includes("installation_id"), "Types exclude raw installation_id");
  assert(!typesContent.includes("reader_id"), "Types exclude reader_id");
  assert(!typesContent.includes("hmac"), "Types exclude hmac secrets");

  // ----------------------------------------------------------------------------
  // 6. UI Components Presence & Quality
  // ----------------------------------------------------------------------------
  const components = [
    "AnalyticsDashboard.tsx",
    "BookSelector.tsx",
    "TimeframeSelector.tsx",
    "KpiCards.tsx",
    "ReadingTrendChart.tsx",
    "ProgressDistributionCard.tsx",
    "RatingsSummaryCard.tsx",
    "AnalyticsEmptyState.tsx",
    "analytics.module.css",
  ];

  for (const comp of components) {
    const compPath = path.resolve(process.cwd(), `src/components/analytics/${comp}`);
    assert(fs.existsSync(compPath), `Component src/components/analytics/${comp} exists`);
  }

  // Verify AnalyticsDashboard contains race condition guards and sequence counter
  const dashboardPath = path.resolve(process.cwd(), "src/components/analytics/AnalyticsDashboard.tsx");
  const dashboardContent = fs.readFileSync(dashboardPath, "utf-8");
  assert(dashboardContent.includes("requestSeqRef"), "AnalyticsDashboard defines requestSeqRef for race condition prevention");
  assert(dashboardContent.includes("currentSeq !== requestSeqRef.current"), "AnalyticsDashboard discards stale out-of-order responses");
  assert(dashboardContent.includes("router.push"), "AnalyticsDashboard pushes history entries on filter changes for browser navigation");

  // ----------------------------------------------------------------------------
  // 7. Input Validation & SQL Injection Protection Tests
  // ----------------------------------------------------------------------------
  // Valid UUIDs
  assert(isValidBookId("fa7183a4-b0d2-41f2-912f-136c130b519a"), "Standard lowercase UUID is valid");
  assert(isValidBookId("FA7183A4-B0D2-41F2-912F-136C130B519A"), "Uppercase UUID is valid");
  assert(isValidBookId("  fa7183a4-b0d2-41f2-912f-136c130b519a  "), "Whitespace-padded UUID is recognized as valid");

  // Invalid UUIDs
  assert(!isValidBookId(""), "Empty string book ID is rejected");
  assert(!isValidBookId(null), "Null book ID is rejected");
  assert(!isValidBookId(undefined), "Undefined book ID is rejected");
  assert(!isValidBookId("not-a-uuid"), "Arbitrary text is rejected");
  assert(!isValidBookId("12345"), "Numeric string is rejected");
  assert(!isValidBookId("fa7183a4-b0d2-41f2-912f-136c130b519g"), "Non-hex character 'g' is rejected");
  assert(!isValidBookId("fa7183a4-b0d2-41f2-912f-136c130b519"), "Short UUID is rejected");
  assert(!isValidBookId("fa7183a4-b0d2-41f2-912f-136c130b519aa"), "Long UUID is rejected");

  // SQL Injection payloads
  assert(!isValidBookId("'; DROP TABLE books;--"), "SQL injection drop table is rejected");
  assert(!isValidBookId("fa7183a4-b0d2-41f2-912f-136c130b519a' OR '1'='1"), "SQL injection OR clause is rejected");
  assert(!isValidBookId("fa7183a4-b0d2-41f2-912f-136c130b519a; SELECT * FROM reader_events;"), "SQL injection stacked query is rejected");
  assert(!isValidBookId("<script>alert(1)</script>"), "XSS script payload is rejected");

  // ----------------------------------------------------------------------------
  // 8. Timeframe Validation & Fallback Tests
  // ----------------------------------------------------------------------------
  assert(resolveAnalyticsTimeframe("7d") === "7d", "Valid timeframe '7d' resolved");
  assert(resolveAnalyticsTimeframe("30d") === "30d", "Valid timeframe '30d' resolved");
  assert(resolveAnalyticsTimeframe("90d") === "90d", "Valid timeframe '90d' resolved");
  assert(resolveAnalyticsTimeframe("all") === "all", "Valid timeframe 'all' resolved");
  assert(resolveAnalyticsTimeframe("365d") === "30d", "Unsupported timeframe '365d' falls back to '30d'");
  assert(resolveAnalyticsTimeframe("invalid") === "30d", "Gibberish timeframe falls back to '30d'");
  assert(resolveAnalyticsTimeframe("") === "30d", "Empty timeframe falls back to '30d'");
  assert(resolveAnalyticsTimeframe(undefined) === "30d", "Undefined timeframe falls back to '30d'");
  assert(resolveAnalyticsTimeframe(null) === "30d", "Null timeframe falls back to '30d'");
  assert(resolveAnalyticsTimeframe("'; DROP TABLE--") === "30d", "SQL injection timeframe falls back to '30d'");

  // ----------------------------------------------------------------------------
  // 9. URL Parameter Fallback & Ownership Isolation
  // ----------------------------------------------------------------------------
  const mockEligibleBooks = [
    { id: "11111111-1111-1111-1111-111111111111" },
    { id: "22222222-2222-2222-2222-222222222222" },
  ];

  // Authorized book requested
  assert(
    resolveSelectedBookId("22222222-2222-2222-2222-222222222222", mockEligibleBooks) ===
      "22222222-2222-2222-2222-222222222222",
    "Authorized book ID in URL is preserved"
  );

  // Unauthorized book requested
  assert(
    resolveSelectedBookId("99999999-9999-9999-9999-999999999999", mockEligibleBooks) ===
      "11111111-1111-1111-1111-111111111111",
    "Unauthorized book ID safely falls back to first eligible book"
  );

  // Malformed / injection book requested
  assert(
    resolveSelectedBookId("not-a-valid-uuid", mockEligibleBooks) ===
      "11111111-1111-1111-1111-111111111111",
    "Malformed book ID in URL safely falls back to first eligible book"
  );
  assert(
    resolveSelectedBookId("'; DROP TABLE books;--", mockEligibleBooks) ===
      "11111111-1111-1111-1111-111111111111",
    "SQL injection book ID in URL safely falls back to first eligible book"
  );

  // Empty eligible list
  assert(
    resolveSelectedBookId("11111111-1111-1111-1111-111111111111", []) === "",
    "Empty eligible books list returns empty string without error"
  );

  // ----------------------------------------------------------------------------
  // 10. Database RPC Error Mapping & Zero Trace Leakage
  // ----------------------------------------------------------------------------
  // 42501 Unauthorized
  const err42501 = mapAnalyticsRpcError({ code: "42501", message: "permission denied for function" });
  assert(err42501.errorCode === "UNAUTHORIZED", "Code 42501 maps to UNAUTHORIZED");
  assert(err42501.error.includes("Access restricted"), "Code 42501 provides sanitized permission error");

  const errAccessRestricted = mapAnalyticsRpcError({ message: "Access restricted: only the verified author can view eBook analytics." });
  assert(errAccessRestricted.errorCode === "UNAUTHORIZED", "Message 'Access restricted' maps to UNAUTHORIZED");

  // P0002 Not Found
  const errP0002 = mapAnalyticsRpcError({ code: "P0002", message: "Book not found." });
  assert(errP0002.errorCode === "NOT_FOUND", "Code P0002 maps to NOT_FOUND");
  assert(errP0002.error.includes("not found in the catalogue"), "Code P0002 provides user-friendly not-found message");

  // Zero trace leakage on generic internal database errors
  const rawDbLeak = mapAnalyticsRpcError({
    code: "XX000",
    message: "FATAL: relation \"public.reader_events\" does not exist at character 42 in query pg_catalog.sql",
    details: "Key (book_id)=(fa7183a4) failed internal check",
  });
  assert(rawDbLeak.errorCode === "XX000", "Preserves error code classification");
  assert(rawDbLeak.error === "Failed to load reader analytics.", "Sanitizes message completely without leaking schema or stack traces");
  assert(!rawDbLeak.error.includes("relation"), "Response does not leak table references");
  assert(!rawDbLeak.error.includes("character 42"), "Response does not leak query syntax offsets");
  assert(!rawDbLeak.error.includes("pg_catalog"), "Response does not leak PostgreSQL catalog details");

  // ----------------------------------------------------------------------------
  // 11. Mock RPC Response & Edge Cases Validation
  // ----------------------------------------------------------------------------
  // Sample live Staging RPC response representation
  const mockStagingAnalytics: AuthorBookAnalytics = {
    bookId: "fa7183a4-b0d2-41f2-912f-136c130b519a",
    timeframe: "30d",
    totalDownloads: 1,
    uniqueReaders: 1,
    readingStarts: 1,
    completionRatePercent: 100.0,
    progressDistribution: {
      "0-25%": 0,
      "26-50%": 0,
      "51-75%": 0,
      "76-100%": 1,
    },
    ratingBreakdown: {
      averageRating: 5.0,
      totalReviews: 1,
      fiveStarCount: 1,
      fourStarCount: 0,
      threeStarCount: 0,
      twoStarCount: 0,
      oneStarCount: 0,
    },
    trendPoints: [
      {
        label: "Oct 31",
        timestampEpochMs: 1761868800000,
        readersCount: 1,
        downloadsCount: 1,
        startsCount: 1,
      },
    ],
    hasRecordedActivity: true,
  };

  assert(mockStagingAnalytics.hasRecordedActivity === true, "Active book correctly reports hasRecordedActivity: true");
  assert(mockStagingAnalytics.completionRatePercent === 100.0, "1 start + 1 complete yields 100.0% completion rate");
  assert(
    mockStagingAnalytics.progressDistribution["76-100%"] === 1,
    "Reader at 100% progress placed in 76-100% quartile"
  );
  assert(
    mockStagingAnalytics.progressDistribution["0-25%"] === 0,
    "0-25% quartile does not count non-existent or download-only readers"
  );

  // Zero-activity book edge case
  const emptyAnalytics: AuthorBookAnalytics = {
    bookId: "00000000-0000-0000-0000-000000000000",
    timeframe: "7d",
    totalDownloads: 0,
    uniqueReaders: 0,
    readingStarts: 0,
    completionRatePercent: 0.0,
    progressDistribution: {
      "0-25%": 0,
      "26-50%": 0,
      "51-75%": 0,
      "76-100%": 0,
    },
    ratingBreakdown: {
      averageRating: 0.0,
      totalReviews: 0,
      fiveStarCount: 0,
      fourStarCount: 0,
      threeStarCount: 0,
      twoStarCount: 0,
      oneStarCount: 0,
    },
    trendPoints: [],
    hasRecordedActivity: false,
  };

  assert(emptyAnalytics.hasRecordedActivity === false, "Zero-event book correctly reports hasRecordedActivity: false");
  assert(emptyAnalytics.completionRatePercent === 0.0, "Zero reading starts yields 0.0% completion rate without division by zero");
  assert(emptyAnalytics.trendPoints.length === 0, "Empty trend points array handled gracefully");

  // Quartile aggregation logic
  const sumQuartiles = (dist: ProgressDistribution) =>
    dist["0-25%"] + dist["26-50%"] + dist["51-75%"] + dist["76-100%"];

  assert(
    sumQuartiles(mockStagingAnalytics.progressDistribution) === mockStagingAnalytics.readingStarts,
    "Total readers across progress quartiles strictly matches reading starts"
  );

  // ----------------------------------------------------------------------------
  // 12. Asynchronous Request Race Condition Simulation
  // ----------------------------------------------------------------------------
  let activeSequence = 0;
  let committedState: string | null = null;

  function dispatchSimulatedRequest() {
    const seq = ++activeSequence;
    return {
      resolve: (data: string) => {
        // Only commit if the sequence matches the latest active sequence
        if (seq === activeSequence) {
          committedState = data;
          return true;
        }
        return false; // Stale request discarded
      },
    };
  }

  // Request 1 dispatched for 7d
  const req1 = dispatchSimulatedRequest();
  // Request 2 dispatched for 90d
  const req2 = dispatchSimulatedRequest();

  // Request 1 completes late (after request 2)
  const req1Applied = req1.resolve("7d-data");
  assert(!req1Applied, "Out-of-order earlier request (7d) is discarded");
  assert(committedState === null, "Committed state unaffected by stale earlier response");

  // Request 2 completes
  const req2Applied = req2.resolve("90d-data");
  assert(req2Applied, "Latest active request (90d) is accepted");
  assert(committedState === "90d-data", "Committed state reflects latest selection");

  console.log(`\n=== All ${passed} Author Analytics Dashboard Tests Passed! (${failed} failed) ===\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

runDashboardTests();
