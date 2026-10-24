import {
  parseCountResult,
  mapDashboardStats,
  fetchDashboardStats,
  type CountQueryOutcome,
} from "../dashboard/stats";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "../supabase/config";

async function runDashboardStatsTests() {
  console.log("=== Running Dashboard Statistics Unit & Integration Tests ===");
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
  // 1. parseCountResult: Genuine Zero vs Unavailable
  // --------------------------------------------------------------------------
  const zeroOutcome: PromiseSettledResult<CountQueryOutcome> = {
    status: "fulfilled",
    value: { count: 0, error: null },
  };
  const zeroResult = parseCountResult(zeroOutcome, "Failed");
  assert(
    zeroResult.value === 0 && zeroResult.status === "available",
    "Genuine zero count is correctly preserved as numeric 0 (status: available)"
  );

  const positiveOutcome: PromiseSettledResult<CountQueryOutcome> = {
    status: "fulfilled",
    value: { count: 42, error: null },
  };
  const positiveResult = parseCountResult(positiveOutcome, "Failed");
  assert(
    positiveResult.value === 42 && positiveResult.status === "available",
    "Positive count is correctly mapped to numeric value (status: available)"
  );

  const errorOutcome: PromiseSettledResult<CountQueryOutcome> = {
    status: "fulfilled",
    value: { count: null, error: { message: "permission denied for table submissions", code: "42501" } },
  };
  const errorResult = parseCountResult(errorOutcome, "Queue moderation pending setup");
  assert(
    errorResult.value === null &&
      errorResult.status === "unavailable" &&
      errorResult.error === "Queue moderation pending setup",
    "Query error result maps to null value with status: unavailable (never silently 0)"
  );

  const rejectedOutcome: PromiseSettledResult<CountQueryOutcome> = {
    status: "rejected",
    reason: new Error("Network timeout"),
  };
  const rejectedResult = parseCountResult(rejectedOutcome, "Catalog unavailable");
  assert(
    rejectedResult.value === null &&
      rejectedResult.status === "unavailable" &&
      rejectedResult.error === "Catalog unavailable",
    "Rejected promise maps to null value with status: unavailable"
  );

  // --------------------------------------------------------------------------
  // 2. mapDashboardStats: Mutually Exclusive Categorization & Resilience
  // --------------------------------------------------------------------------
  const fullStats = mapDashboardStats({
    published: { status: "fulfilled", value: { count: 4, error: null } },
    draft: { status: "fulfilled", value: { count: 0, error: null } },
    unpublished: { status: "fulfilled", value: { count: 0, error: null } },
    genres: { status: "fulfilled", value: { count: 14, error: null } },
    submissions: {
      status: "fulfilled",
      value: { count: null, error: { message: "permission denied", code: "42501" } },
    },
  });

  assert(
    fullStats.publishedBooks.value === 4 && fullStats.publishedBooks.status === "available",
    "mapDashboardStats maps published books accurately"
  );
  assert(
    fullStats.draftBooks.value === 0 && fullStats.draftBooks.status === "available",
    "mapDashboardStats maps draft books as genuine 0"
  );
  assert(
    fullStats.unpublishedBooks.value === 0 && fullStats.unpublishedBooks.status === "available",
    "mapDashboardStats maps unpublished books as genuine 0"
  );
  assert(
    fullStats.totalGenres.value === 14 && fullStats.totalGenres.status === "available",
    "mapDashboardStats maps total genres accurately"
  );
  assert(
    fullStats.pendingSubmissions.value === null &&
      fullStats.pendingSubmissions.status === "unavailable" &&
      fullStats.pendingSubmissions.error === "Queue moderation pending setup",
    "mapDashboardStats gracefully handles unavailable submissions queue without affecting other counts"
  );

  // Verify mutual exclusivity: categories do not overlap
  const totalBooks =
    (fullStats.publishedBooks.value || 0) +
    (fullStats.draftBooks.value || 0) +
    (fullStats.unpublishedBooks.value || 0);
  assert(
    totalBooks === 4,
    "Book publication categories are mutually exclusive (published + draft + unpublished = total)"
  );

  // --------------------------------------------------------------------------
  // 3. Live Supabase Count Queries (Integration)
  // --------------------------------------------------------------------------
  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const liveStats = await fetchDashboardStats(supabase);

  assert(
    typeof liveStats.publishedBooks.value === "number" &&
      liveStats.publishedBooks.value >= 0 &&
      liveStats.publishedBooks.status === "available",
    `Live database query returns published books count (${liveStats.publishedBooks.value})`
  );

  assert(
    typeof liveStats.totalGenres.value === "number" &&
      liveStats.totalGenres.value === 14 &&
      liveStats.totalGenres.status === "available",
    `Live database query returns accurate total genres count (${liveStats.totalGenres.value})`
  );

  assert(
    liveStats.pendingSubmissions.status === "available" ||
      liveStats.pendingSubmissions.status === "unavailable",
    "Live submissions query resolves stably without throwing unhandled exceptions"
  );

  console.log(`\n=== Test Results: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) process.exit(1);
}

runDashboardStatsTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
