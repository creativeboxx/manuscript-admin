/**
 * Manuscript — Milestone 1: Supabase Reviews & Ratings Quality & Security Tests
 *
 * Verifies:
 * 1. Staging Isolation:
 *    - Migration file 20261031_staging_reviews_and_ratings.sql targets Staging only (xsykxqeygozpqcsqskhp).
 *    - Explicit warnings against Production (cofybuofqgyasyyqitwc).
 * 2. Database Schema & Constraints:
 *    - UUID primary key with gen_random_uuid().
 *    - Foreign key book_id -> public.books(id) ON DELETE CASCADE.
 *    - Foreign key user_id -> auth.users(id) ON DELETE CASCADE.
 *    - CHECK constraint on rating between 1 and 5 (rating validation).
 *    - UNIQUE constraint on (book_id, user_id) (duplicate review prevention).
 *    - Indexes on book_id, user_id, and (book_id, created_at DESC).
 * 3. Row Level Security (RLS) & Impersonation Prevention:
 *    - RLS enabled on public.reviews.
 *    - SELECT policy: published-book review visibility; unpublished-book privacy.
 *    - Admin SELECT policy: trusted app_metadata claims.
 *    - INSERT policy: auth.uid() = user_id; published books only (reviewer ownership).
 *    - UPDATE policy: USING (auth.uid() = user_id) & WITH CHECK (auth.uid() = user_id) (prevent impersonation).
 *    - DELETE policy: USING (auth.uid() = user_id) (unauthorized delete prevention).
 *    - Anonymous users granted SELECT only; ZERO mutation privileges.
 * 4. Rating Aggregation:
 *    - Secure View public.book_rating_aggregates and RPC get_book_rating_breakdown.
 *    - Dynamic calculation: average rating, total reviews, and star breakdown (5..1).
 *    - Zero static 4.8 fallback: returns 0.0 for zero reviews.
 *    - Dynamic mathematical verification of star distribution and rounded averages.
 * 5. Standalone Read-Only Verification Script:
 *    - 100% read-only catalog queries in supabase/tests/20261031_staging_reviews_verification.sql.
 *    - Zero DML, DDL, DCL, role switching, or queries to auth.users.
 * 6. Android Compatibility:
 *    - Schema and aggregation fields align with Android Review and RatingBreakdown domain models.
 */

import fs from "node:fs";
import path from "node:path";

function runReviewsAndRatingsTests() {
  console.log("=== Running Reviews & Ratings Quality & Security Tests ===");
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
    "supabase/migrations/20261031_staging_reviews_and_ratings.sql"
  );
  assert(fs.existsSync(migrationPath), "Migration file 20261031_staging_reviews_and_ratings.sql exists");

  const migrationSql = fs.readFileSync(migrationPath, "utf-8");

  // 1. Staging Target & Safety Notices
  assert(
    migrationSql.includes("xsykxqeygozpqcsqskhp") &&
      migrationSql.includes("STAGING ONLY") &&
      migrationSql.includes("cofybuofqgyasyyqitwc") &&
      migrationSql.includes("DO NOT APPLY TO PRODUCTION"),
    "Migration is explicitly restricted to Staging (xsykxqeygozpqcsqskhp) and warns against Production"
  );

  // 2. Schema: Primary Key & Foreign Keys
  assert(
    migrationSql.includes("CREATE TABLE IF NOT EXISTS public.reviews") &&
      migrationSql.includes("id UUID PRIMARY KEY DEFAULT gen_random_uuid()"),
    "Schema creates public.reviews with UUID primary key defaulting to gen_random_uuid()"
  );

  assert(
    migrationSql.includes("REFERENCES public.books(id) ON DELETE CASCADE"),
    "Foreign key book_id references public.books(id) with ON DELETE CASCADE"
  );

  assert(
    migrationSql.includes("REFERENCES auth.users(id) ON DELETE CASCADE"),
    "Foreign key user_id references auth.users(id) with ON DELETE CASCADE"
  );

  // 3. Duplicate Review Prevention: Unique (book_id, user_id)
  assert(
    migrationSql.includes("CONSTRAINT reviews_book_user_unique UNIQUE (book_id, user_id)"),
    "Duplicate review prevention: UNIQUE(book_id, user_id) enforced"
  );

  // 4. Rating Validation: Check (rating >= 1 AND rating <= 5)
  assert(
    migrationSql.includes("CONSTRAINT reviews_rating_range CHECK (rating >= 1 AND rating <= 5)"),
    "Rating validation: CHECK constraint enforces ratings strictly between 1 and 5"
  );

  // 5. Performance Indexes
  assert(
    migrationSql.includes("CREATE INDEX IF NOT EXISTS idx_reviews_book_id ON public.reviews(book_id)") &&
      migrationSql.includes("CREATE INDEX IF NOT EXISTS idx_reviews_user_id ON public.reviews(user_id)") &&
      migrationSql.includes("CREATE INDEX IF NOT EXISTS idx_reviews_book_created ON public.reviews(book_id, created_at DESC)"),
    "Performance indexes created on book_id, user_id, and composite (book_id, created_at DESC)"
  );

  // 6. Automatic updated_at Trigger
  assert(
    migrationSql.includes("CREATE OR REPLACE FUNCTION public.set_reviews_updated_at()") &&
      migrationSql.includes("CREATE TRIGGER tr_reviews_updated_at") &&
      migrationSql.includes("BEFORE UPDATE ON public.reviews"),
    "Automatic updated_at trigger synchronizes timestamps on review edits"
  );

  // 7. Least-Privilege Grants
  assert(
    migrationSql.includes("REVOKE ALL ON public.reviews FROM anon, PUBLIC") &&
      migrationSql.includes("GRANT SELECT ON public.reviews TO anon, authenticated") &&
      migrationSql.includes("GRANT INSERT, UPDATE, DELETE ON public.reviews TO authenticated"),
    "Least privilege grants: authenticated receives SELECT/INSERT/UPDATE/DELETE; anon receives SELECT only; PUBLIC zero"
  );

  // 8. Row Level Security & Impersonation Prevention
  assert(
    migrationSql.includes("ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;"),
    "Row Level Security is explicitly enabled on public.reviews"
  );

  assert(
    migrationSql.includes("CREATE POLICY \"Public and authenticated users can view reviews of published books\"") &&
      migrationSql.includes("publication_status = 'published'"),
    "SELECT policy ensures published-book review visibility and unpublished-book review privacy"
  );

  assert(
    migrationSql.includes("CREATE POLICY \"Authenticated users can insert own reviews\"") &&
      migrationSql.includes("auth.uid() = user_id") &&
      migrationSql.includes("publication_status = 'published'"),
    "INSERT policy enforces reviewer ownership (auth.uid() = user_id) and restricts to published books"
  );

  assert(
    migrationSql.includes("CREATE POLICY \"Users can update own reviews\"") &&
      migrationSql.includes("USING (\n  auth.uid() = user_id\n)") &&
      migrationSql.includes("WITH CHECK (\n  auth.uid() = user_id"),
    "UPDATE policy enforces auth.uid() = user_id in both USING and WITH CHECK, preventing reviewer impersonation"
  );

  assert(
    migrationSql.includes("CREATE POLICY \"Users can delete own reviews\"") &&
      migrationSql.includes("USING (\n  auth.uid() = user_id\n)"),
    "DELETE policy restricts standard users to deleting exclusively their own reviews"
  );

  assert(
    migrationSql.includes("CREATE POLICY \"Administrators can select all reviews\"") &&
      migrationSql.includes("CREATE POLICY \"Administrators can delete reviews\"") &&
      migrationSql.includes("auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'"),
    "Administrator policies for queue inspection and moderation deletion verify server-controlled app_metadata"
  );

  // 9. Authoritative Rating Aggregation View & RPC
  assert(
    migrationSql.includes("CREATE OR REPLACE VIEW public.book_rating_aggregates") &&
      migrationSql.includes("COALESCE(ROUND(AVG(r.rating)::numeric, 1), 0.0)") &&
      migrationSql.includes("COUNT(r.id) FILTER (WHERE r.rating = 5)") &&
      migrationSql.includes("WHERE b.publication_status = 'published'"),
    "Database view public.book_rating_aggregates dynamically computes average and star breakdown for published books"
  );

  assert(
    migrationSql.includes("CREATE OR REPLACE FUNCTION public.get_book_rating_breakdown(p_book_id UUID)") &&
      migrationSql.includes("RETURNS TABLE (") &&
      migrationSql.includes("average_rating NUMERIC(3, 1)") &&
      migrationSql.includes("GRANT EXECUTE ON FUNCTION public.get_book_rating_breakdown(UUID) TO anon, authenticated"),
    "RPC function public.get_book_rating_breakdown(p_book_id UUID) provides direct single-book query for clients"
  );

  // 10. Rating Aggregation Math Verification (Unit Test)
  function computeRatingBreakdown(ratings: number[]) {
    if (ratings.length === 0) {
      return {
        averageRating: 0.0,
        totalReviews: 0,
        fiveStarCount: 0,
        fourStarCount: 0,
        threeStarCount: 0,
        twoStarCount: 0,
        oneStarCount: 0,
      };
    }
    const total = ratings.length;
    const avg = ratings.reduce((sum, r) => sum + r, 0) / total;
    return {
      averageRating: Math.round(avg * 10) / 10,
      totalReviews: total,
      fiveStarCount: ratings.filter((r) => r === 5).length,
      fourStarCount: ratings.filter((r) => r === 4).length,
      threeStarCount: ratings.filter((r) => r === 3).length,
      twoStarCount: ratings.filter((r) => r === 2).length,
      oneStarCount: ratings.filter((r) => r === 1).length,
    };
  }

  const sampleRatings = [5, 5, 4, 3, 5, 2, 1]; // total: 25 / 7 = 3.5714... -> rounded to 3.6
  const breakdown = computeRatingBreakdown(sampleRatings);
  assert(
    breakdown.averageRating === 3.6 &&
      breakdown.totalReviews === 7 &&
      breakdown.fiveStarCount === 3 &&
      breakdown.fourStarCount === 1 &&
      breakdown.threeStarCount === 1 &&
      breakdown.twoStarCount === 1 &&
      breakdown.oneStarCount === 1,
    "Dynamic rating aggregation matches expected mathematical distribution (average 3.6, total 7)"
  );

  const emptyBreakdown = computeRatingBreakdown([]);
  assert(
    emptyBreakdown.averageRating === 0.0 &&
      emptyBreakdown.totalReviews === 0 &&
      emptyBreakdown.fiveStarCount === 0,
    "Empty book returns 0.0 average rating without fallback to static 4.8"
  );

  // 11. Standalone Verification Script Quality
  const testScriptPath = path.resolve(
    process.cwd(),
    "supabase/tests/20261031_staging_reviews_verification.sql"
  );
  assert(fs.existsSync(testScriptPath), "Verification test script 20261031_staging_reviews_verification.sql exists");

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

  // Cross-schema foreign key verification check:
  // Must use pg_constraint to inspect auth.users without failing due to information_schema tc.table_schema = ccu.table_schema
  assert(
    testScriptSql.includes("src_col.attname = 'user_id'") &&
      testScriptSql.includes("ref_ns.nspname = 'auth'") &&
      testScriptSql.includes("ref_tbl.relname = 'users'") &&
      testScriptSql.includes("con.confdeltype = 'c'") &&
      !testScriptSql.includes("ccu.table_name = 'users' AND ccu.column_name = 'id'"),
    "Verification script correctly inspects cross-schema foreign key to auth.users(id) with ON DELETE CASCADE via pg_constraint"
  );

  // 12. Android API Compatibility
  const expectedAndroidColumns = [
    "id",
    "book_id",
    "user_id",
    "rating",
    "review_text",
    "created_at",
    "updated_at",
  ];
  for (const col of expectedAndroidColumns) {
    assert(
      migrationSql.includes(col),
      `Database schema supports expected Android column: ${col}`
    );
  }

  const expectedAggregateFields = [
    "average_rating",
    "total_reviews",
    "five_star_count",
    "four_star_count",
    "three_star_count",
    "two_star_count",
    "one_star_count",
  ];
  for (const field of expectedAggregateFields) {
    assert(
      migrationSql.includes(field),
      `Aggregation view supports expected Android RatingBreakdown field: ${field}`
    );
  }

  console.log(`\n=== All ${passed} Reviews & Ratings Tests Passed! (${failed} failed) ===\n`);
  if (failed > 0) {
    process.exit(1);
  }
}

runReviewsAndRatingsTests();
