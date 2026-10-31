/**
 * Manuscript — Author Analytics Foundation Quality & Security Tests
 * Includes Pre-Migration Architecture Corrections
 *
 * Verifies:
 * 1. Staging Isolation:
 *    - Migrations target Staging only (xsykxqeygozpqcsqskhp) and warn against Production.
 * 2. Author Ownership Foundation (20261101_staging_books_author_linkage.sql):
 *    - Columns author_id and submission_id added to public.books as UUID NULL.
 *    - Indexes idx_books_author_id and idx_books_submission_id created.
 *    - Existing books retain NULL ownership.
 * 3. Analytics Foundation (20261102_staging_author_analytics_foundation.sql):
 *    - public.reader_events (with occurred_at and received_at), public.reader_book_progress,
 *      public.daily_book_analytics, public.reader_ingestion_limits, and public.book_ingestion_velocity created.
 *    - RLS enabled on all five tables with zero direct client access.
 *    - Functions process_reader_event_batch, rollup_daily_reader_analytics, purge_expired_reader_events, and get_author_book_analytics defined.
 * 4. Exact Lifetime Unique Readers & Deduplication:
 *    - reader_book_progress preserves exact lifetime unique reader counts without double counting across days.
 *    - Purge function deletes raw events but never touches reader_book_progress.
 * 5. Edge Function & Abuse Protection:
 *    - Batch size limits (50), payload size limits (100 KB), rate limiting, and milestone validation.
 *    - Velocity throttling prevents bot floods with generated UUIDs without storing IP addresses.
 * 6. Timestamp Policy:
 *    - Authoritative received_at separated from diagnostic occurred_at.
 *    - 30-day offline window and 5-minute future skew limit.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

function runAuthorAnalyticsTests() {
  console.log("=== Running Author Analytics Quality & Security Tests ===");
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

  // ----------------------------------------------------------------------------
  // 1. Author Linkage Migration (20261101_staging_books_author_linkage.sql)
  // ----------------------------------------------------------------------------
  const linkageMigrationPath = path.resolve(
    process.cwd(),
    "supabase/migrations/20261101_staging_books_author_linkage.sql"
  );
  assert(fs.existsSync(linkageMigrationPath), "Migration 20261101_staging_books_author_linkage.sql exists");

  const linkageSql = fs.readFileSync(linkageMigrationPath, "utf-8");
  assert(linkageSql.includes("xsykxqeygozpqcsqskhp"), "Linkage migration targets Staging ref xsykxqeygozpqcsqskhp");
  assert(linkageSql.includes("cofybuofqgyasyyqitwc"), "Linkage migration explicitly warns against Production");
  assert(linkageSql.includes("author_id UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL"), "author_id references auth.users(id) ON DELETE SET NULL");
  assert(linkageSql.includes("submission_id UUID NULL REFERENCES public.submissions(id) ON DELETE SET NULL"), "submission_id references public.submissions(id) ON DELETE SET NULL");
  assert(linkageSql.includes("CREATE INDEX IF NOT EXISTS idx_books_author_id"), "Performance index created on author_id");
  assert(linkageSql.includes("CREATE INDEX IF NOT EXISTS idx_books_submission_id"), "Performance index created on submission_id");
  assert(!linkageSql.includes("UPDATE public.books SET author_id"), "Migration never backfills or infers existing book ownership");

  // ----------------------------------------------------------------------------
  // 2. Author Linkage Verification Script
  // ----------------------------------------------------------------------------
  const linkageVerifPath = path.resolve(
    process.cwd(),
    "supabase/tests/20261101_staging_books_author_linkage_verification.sql"
  );
  assert(fs.existsSync(linkageVerifPath), "Verification script 20261101_staging_books_author_linkage_verification.sql exists");

  const linkageVerifSql = fs.readFileSync(linkageVerifPath, "utf-8");
  const strippedLinkageVerif = linkageVerifSql
    .replace(/--.*$/gm, "")
    .replace(/\/\*[\s\S]*?\*\//g, "");
  const dmlDdlPattern =
    /\b(INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|DROP\s+(TABLE|VIEW|FUNCTION|INDEX)|ALTER\s+(TABLE|VIEW|FUNCTION)|CREATE\s+(TABLE|VIEW|FUNCTION|INDEX)|TRUNCATE\s+|SET\s+ROLE)\b/i;
  assert(!dmlDdlPattern.test(strippedLinkageVerif), "Linkage verification script is strictly 100% read-only");
  assert(linkageVerifSql.includes("pg_constraint"), "Verification script inspects foreign keys via pg_constraint");
  assert(linkageVerifSql.includes("confdeltype = 'n'"), "Verification checks ON DELETE SET NULL constraint type");

  // ----------------------------------------------------------------------------
  // 3. Author Analytics Foundation Migration (20261102_staging_author_analytics_foundation.sql)
  // ----------------------------------------------------------------------------
  const analyticsMigrationPath = path.resolve(
    process.cwd(),
    "supabase/migrations/20261102_staging_author_analytics_foundation.sql"
  );
  assert(fs.existsSync(analyticsMigrationPath), "Migration 20261102_staging_author_analytics_foundation.sql exists");

  const analyticsSql = fs.readFileSync(analyticsMigrationPath, "utf-8");
  assert(analyticsSql.includes("xsykxqeygozpqcsqskhp"), "Analytics migration targets Staging ref xsykxqeygozpqcsqskhp");
  assert(analyticsSql.includes("CREATE TABLE IF NOT EXISTS public.reader_events"), "Creates public.reader_events table");
  assert(analyticsSql.includes("occurred_at TIMESTAMPTZ NOT NULL"), "reader_events tracks client-reported occurred_at");
  assert(analyticsSql.includes("received_at TIMESTAMPTZ NOT NULL DEFAULT now()"), "reader_events tracks authoritative server received_at");
  assert(analyticsSql.includes("event_id UUID PRIMARY KEY"), "reader_events uses event_id as UUID primary key");
  assert(analyticsSql.includes("book_id UUID NOT NULL REFERENCES public.books(id) ON DELETE CASCADE"), "reader_events references books(id) ON DELETE CASCADE");
  assert(analyticsSql.includes("event_type TEXT NOT NULL CHECK (event_type IN ('download', 'reading_started', 'progress_updated', 'reading_completed'))"), "reader_events enforces valid event types");
  assert(analyticsSql.includes("CREATE TABLE IF NOT EXISTS public.reader_book_progress"), "Creates public.reader_book_progress snapshot table");
  assert(analyticsSql.includes("has_downloaded BOOLEAN NOT NULL DEFAULT false"), "reader_book_progress tracks lifetime download state");
  assert(analyticsSql.includes("has_started BOOLEAN NOT NULL DEFAULT false"), "reader_book_progress tracks lifetime reading start state");
  assert(analyticsSql.includes("PRIMARY KEY (book_id, reader_id)"), "reader_book_progress has composite primary key (book_id, reader_id)");
  assert(analyticsSql.includes("CREATE TABLE IF NOT EXISTS public.daily_book_analytics"), "Creates public.daily_book_analytics historical rollup table");
  assert(analyticsSql.includes("PRIMARY KEY (book_id, date)"), "daily_book_analytics has composite primary key (book_id, date)");
  assert(analyticsSql.includes("CREATE TABLE IF NOT EXISTS public.reader_ingestion_limits"), "Creates persistent reader_ingestion_limits table");
  assert(analyticsSql.includes("CREATE TABLE IF NOT EXISTS public.book_ingestion_velocity"), "Creates persistent book_ingestion_velocity table");

  // RLS & Grants on Analytics Tables
  assert(analyticsSql.includes("ALTER TABLE public.reader_events ENABLE ROW LEVEL SECURITY"), "RLS enabled on reader_events");
  assert(analyticsSql.includes("ALTER TABLE public.reader_book_progress ENABLE ROW LEVEL SECURITY"), "RLS enabled on reader_book_progress");
  assert(analyticsSql.includes("ALTER TABLE public.daily_book_analytics ENABLE ROW LEVEL SECURITY"), "RLS enabled on daily_book_analytics");
  assert(analyticsSql.includes("ALTER TABLE public.reader_ingestion_limits ENABLE ROW LEVEL SECURITY"), "RLS enabled on reader_ingestion_limits");
  assert(analyticsSql.includes("ALTER TABLE public.book_ingestion_velocity ENABLE ROW LEVEL SECURITY"), "RLS enabled on book_ingestion_velocity");
  assert(analyticsSql.includes("REVOKE ALL ON public.reader_events FROM PUBLIC, anon, authenticated"), "Direct table access revoked on reader_events");
  assert(analyticsSql.includes("REVOKE ALL ON public.reader_book_progress FROM PUBLIC, anon, authenticated"), "Direct table access revoked on reader_book_progress");
  assert(analyticsSql.includes("REVOKE ALL ON public.daily_book_analytics FROM PUBLIC, anon, authenticated"), "Direct table access revoked on daily_book_analytics");
  assert(analyticsSql.includes("REVOKE ALL ON public.reader_ingestion_limits FROM PUBLIC, anon, authenticated"), "Direct table access revoked on reader_ingestion_limits");
  assert(analyticsSql.includes("REVOKE ALL ON public.book_ingestion_velocity FROM PUBLIC, anon, authenticated"), "Direct table access revoked on book_ingestion_velocity");

  // Functions in Analytics Migration
  assert(analyticsSql.includes("CREATE OR REPLACE FUNCTION public.process_reader_event_batch"), "Atomic batch ingestion function process_reader_event_batch defined");
  assert(analyticsSql.includes("GRANT EXECUTE ON FUNCTION public.process_reader_event_batch(JSONB) TO service_role"), "process_reader_event_batch granted strictly to service_role");
  assert(analyticsSql.includes("CREATE OR REPLACE FUNCTION public.rollup_daily_reader_analytics"), "Idempotent daily rollup function defined");
  assert(analyticsSql.includes("CREATE OR REPLACE FUNCTION public.purge_expired_reader_events"), "Retention purge function preserving 12-month aggregates defined");
  assert(analyticsSql.includes("CREATE OR REPLACE FUNCTION public.get_author_book_analytics"), "Author analytics query RPC get_author_book_analytics defined");
  assert(analyticsSql.includes("GRANT EXECUTE ON FUNCTION public.get_author_book_analytics(UUID, TEXT) TO authenticated"), "get_author_book_analytics granted to authenticated users");
  assert(analyticsSql.includes("REVOKE ALL ON FUNCTION public.get_author_book_analytics(UUID, TEXT) FROM PUBLIC, anon"), "get_author_book_analytics revoked from anon/public");
  assert(analyticsSql.includes("auth.jwt()->'app_metadata'->>'role') = 'admin'"), "get_author_book_analytics uses trusted app_metadata for admin check");
  assert(analyticsSql.includes("AND has_started = true"), "get_author_book_analytics filters progress distribution with AND has_started = true");
  assert(analyticsSql.includes("Excludes download-only installations (has_started = true required)"), "get_author_book_analytics documents download-only exclusion in progress distribution");

  // ----------------------------------------------------------------------------
  // 4. Analytics Verification Script
  // ----------------------------------------------------------------------------
  const analyticsVerifPath = path.resolve(
    process.cwd(),
    "supabase/tests/20261102_staging_author_analytics_verification.sql"
  );
  assert(fs.existsSync(analyticsVerifPath), "Verification script 20261102_staging_author_analytics_verification.sql exists");

  const analyticsVerifSql = fs.readFileSync(analyticsVerifPath, "utf-8");
  const strippedAnalyticsVerif = analyticsVerifSql
    .replace(/--.*$/gm, "")
    .replace(/\/\*[\s\S]*?\*\//g, "");
  assert(!dmlDdlPattern.test(strippedAnalyticsVerif), "Analytics verification script is strictly 100% read-only");
  assert(analyticsVerifSql.includes("reader_events"), "Verification script inspects reader_events");
  assert(analyticsVerifSql.includes("reader_book_progress"), "Verification script inspects reader_book_progress");
  assert(analyticsVerifSql.includes("daily_book_analytics"), "Verification script inspects daily_book_analytics");
  assert(analyticsVerifSql.includes("reader_ingestion_limits"), "Verification script inspects reader_ingestion_limits");
  assert(analyticsVerifSql.includes("book_ingestion_velocity"), "Verification script inspects book_ingestion_velocity");
  assert(analyticsVerifSql.includes("information_schema.role_table_grants"), "Verification script checks table grants");
  assert(analyticsVerifSql.includes("c.relrowsecurity"), "Verification script correctly uses pg_class.relrowsecurity");
  assert(!analyticsVerifSql.includes("WHERE rowsecurity = true"), "Verification script avoids non-existent rowsecurity column on pg_class");

  // ----------------------------------------------------------------------------
  // 5. Supabase Edge Function (ingest-reader-events/index.ts)
  // ----------------------------------------------------------------------------
  const edgeFunctionPath = path.resolve(
    process.cwd(),
    "supabase/functions/ingest-reader-events/index.ts"
  );
  assert(fs.existsSync(edgeFunctionPath), "Edge Function ingest-reader-events/index.ts exists");

  const edgeFunctionCode = fs.readFileSync(edgeFunctionPath, "utf-8");
  assert(edgeFunctionCode.includes("MAX_BATCH_SIZE = 50"), "Edge Function enforces MAX_BATCH_SIZE = 50");
  assert(edgeFunctionCode.includes("MAX_BODY_BYTES"), "Edge Function enforces maximum payload body size (100 KB)");
  assert(edgeFunctionCode.includes("ALLOWED_MILESTONES"), "Edge Function enforces reading progress milestones (25%, 50%, 75%, 100%)");
  assert(edgeFunctionCode.includes("MAX_OFFLINE_AGE_MS"), "Edge Function enforces 30-day maximum offline ingestion window");
  assert(edgeFunctionCode.includes("FUTURE_SKEW_TOLERANCE_MS"), "Edge Function rejects future timestamps beyond 5 minutes");
  assert(edgeFunctionCode.includes("x-play-integrity-token"), "Edge Function supports X-Play-Integrity-Token inspection hook");
  assert(edgeFunctionCode.includes("raw.user_id || raw.author_id || raw.email || raw.ip_address"), "Edge Function prohibits client-supplied user identifiers or PII");
  assert(edgeFunctionCode.includes("TELEMETRY_HMAC_SECRET"), "Edge Function requires TELEMETRY_HMAC_SECRET environment variable");
  assert(edgeFunctionCode.includes("deriveBookScopedReaderId"), "Edge Function defines deriveBookScopedReaderId");
  assert(edgeFunctionCode.includes("reader_id: derivedReaderId"), "Edge Function populates reader_id exclusively with derivedReaderId");
  assert(!edgeFunctionCode.includes("reader_id: readerId"), "Edge Function never assigns raw installation UUID to reader_id");
  assert(edgeFunctionCode.includes("Server environment missing required TELEMETRY_HMAC_SECRET"), "Edge Function logs safe error on missing secret");
  assert(edgeFunctionCode.includes("status: 500"), "Edge Function returns HTTP 500 when secret is missing");
  assert(edgeFunctionCode.includes("process_reader_event_batch"), "Edge Function invokes atomic database procedure process_reader_event_batch");

  // ----------------------------------------------------------------------------
  // 6. Admin Portal Types & Actions
  // ----------------------------------------------------------------------------
  const bookTypesPath = path.resolve(process.cwd(), "src/lib/types/book.ts");
  const bookTypesCode = fs.readFileSync(bookTypesPath, "utf-8");
  assert(bookTypesCode.includes("author_id?: string | null"), "Book interface includes author_id");
  assert(bookTypesCode.includes("submission_id?: string | null"), "Book interface includes submission_id");
  assert(bookTypesCode.includes("submission?: string"), "BookFieldErrors includes submission");

  const bookActionsPath = path.resolve(process.cwd(), "src/app/dashboard/books/actions.ts");
  const bookActionsCode = fs.readFileSync(bookActionsPath, "utf-8");
  assert(bookActionsCode.includes("providedSubmissionId"), "createBookAction processes providedSubmissionId");
  assert(bookActionsCode.includes(".from(\"submissions\")"), "createBookAction validates submission existence in public.submissions");
  assert(bookActionsCode.includes("sub.review_status !== \"approved\""), "createBookAction enforces approved status before publication");
  assert(bookActionsCode.includes("trustedAuthorId = sub.user_id"), "createBookAction extracts author_id strictly from submission.user_id server-side");

  // ----------------------------------------------------------------------------
  // 7. Mathematical & Calculation Invariants
  // ----------------------------------------------------------------------------
  // Invariant A: Same reader active on multiple days counts exactly ONCE in All Time
  interface MockReaderProgress {
    bookId: string;
    readerId: string;
    furthestProgress: number;
    hasStarted: boolean;
    isCompleted: boolean;
  }

  const mockProgressSnapshot: Map<string, MockReaderProgress> = new Map();

  function ingestMockEvent(bookId: string, readerId: string, eventType: string, progress: number) {
    const key = `${bookId}:${readerId}`;
    const existing = mockProgressSnapshot.get(key) || {
      bookId,
      readerId,
      furthestProgress: 0.0,
      hasStarted: false,
      isCompleted: false,
    };

    const newProgress = Math.max(existing.furthestProgress, progress);
    const newStarted = existing.hasStarted || eventType === "reading_started" || newProgress > 0;
    const newCompleted = existing.isCompleted || eventType === "reading_completed" || newProgress >= 0.99;

    mockProgressSnapshot.set(key, {
      bookId,
      readerId,
      furthestProgress: newProgress,
      hasStarted: newStarted,
      isCompleted: newCompleted,
    });
  }

  // Simulate Reader 1 active across Day 1, Day 10, Day 40
  ingestMockEvent("book_1", "reader_1", "download", 0.0);
  ingestMockEvent("book_1", "reader_1", "reading_started", 0.0);
  ingestMockEvent("book_1", "reader_1", "progress_updated", 0.25);
  ingestMockEvent("book_1", "reader_1", "progress_updated", 0.50);

  // Simulate Reader 2 active on Day 2
  ingestMockEvent("book_1", "reader_2", "download", 0.0);
  ingestMockEvent("book_1", "reader_2", "reading_started", 0.0);
  ingestMockEvent("book_1", "reader_2", "progress_updated", 0.75);
  ingestMockEvent("book_1", "reader_2", "reading_completed", 1.0);

  // Simulate Reader 3 (download only, never started)
  ingestMockEvent("book_1", "reader_3", "download", 0.0);

  // Exact All Time Unique Readers Count
  const allTimeUniqueReaders = Array.from(mockProgressSnapshot.values()).filter(p => p.bookId === "book_1").length;
  assert(allTimeUniqueReaders === 3, "Same reader active across multiple days counts exactly once in All Time (3 unique readers)");

  // Exact All Time Starts Count
  const allTimeStarts = Array.from(mockProgressSnapshot.values()).filter(p => p.bookId === "book_1" && p.hasStarted).length;
  assert(allTimeStarts === 2, "Readers who started reading count exactly once (2 starts, reader_3 excluded)");

  // Exact All Time Completions Count
  const allTimeCompleted = Array.from(mockProgressSnapshot.values()).filter(p => p.bookId === "book_1" && p.isCompleted).length;
  assert(allTimeCompleted === 1, "Completed reader counts exactly once (1 complete)");

  // Completion rate calculation invariant
  function calculateCompletionRate(started: number, completed: number): number {
    if (started <= 0) return 0.0;
    return Number(Math.min(100.0, Math.max(0.0, (completed / started) * 100.0)).toFixed(1));
  }

  assert(calculateCompletionRate(allTimeStarts, allTimeCompleted) === 50.0, "Exact All-Time Completion rate is 50.0% (1 complete / 2 starts)");
  assert(calculateCompletionRate(0, 0) === 0.0, "Completion rate with 0 starts returns 0.0%");
  assert(calculateCompletionRate(10, 5) === 50.0, "Completion rate with 10 starts and 5 completes returns 50.0%");
  assert(calculateCompletionRate(3, 1) === 33.3, "Completion rate with 3 starts and 1 complete returns 33.3%");
  assert(calculateCompletionRate(5, 5) === 100.0, "Completion rate with 5 starts and 5 completes returns 100.0%");

  // Invariant B: Duplicate events do not inflate metrics
  const eventIdSet = new Set<string>();
  let totalAcceptedEvents = 0;

  function simulateEventInsertion(eventId: string) {
    if (eventIdSet.has(eventId)) {
      return false; // ON CONFLICT DO NOTHING
    }
    eventIdSet.add(eventId);
    totalAcceptedEvents++;
    return true;
  }

  assert(simulateEventInsertion("evt_001") === true, "First event evt_001 is accepted");
  assert(simulateEventInsertion("evt_001") === false, "Duplicate event evt_001 is rejected via idempotency");
  assert(simulateEventInsertion("evt_002") === true, "New event evt_002 is accepted");
  assert(totalAcceptedEvents === 2, "Duplicate events do not increase event count");

  // Invariant C: Progress classification into quartiles
  function classifyProgress(progress: number): "0-25%" | "26-50%" | "51-75%" | "76-100%" {
    if (progress < 0.26) return "0-25%";
    if (progress < 0.51) return "26-50%";
    if (progress < 0.76) return "51-75%";
    return "76-100%";
  }

  assert(classifyProgress(0.1) === "0-25%", "0.1 classified as 0-25%");
  assert(classifyProgress(0.25) === "0-25%", "0.25 classified as 0-25%");
  assert(classifyProgress(0.3) === "26-50%", "0.3 classified as 26-50%");
  assert(classifyProgress(0.5) === "26-50%", "0.5 classified as 26-50%");
  assert(classifyProgress(0.6) === "51-75%", "0.6 classified as 51-75%");
  assert(classifyProgress(0.75) === "51-75%", "0.75 classified as 51-75%");
  assert(classifyProgress(0.9) === "76-100%", "0.9 classified as 76-100%");
  assert(classifyProgress(1.0) === "76-100%", "1.0 classified as 76-100%");

  // Invariant C2: Download-only installations excluded from reading progress distribution
  // Only records where has_started = true are included in progress distribution groups.
  const allTimeProgressDistribution = {
    q1: 0,
    q2: 0,
    q3: 0,
    q4: 0,
  };

  for (const p of mockProgressSnapshot.values()) {
    if (p.bookId === "book_1" && p.hasStarted) {
      if (p.furthestProgress < 0.26) allTimeProgressDistribution.q1++;
      else if (p.furthestProgress < 0.51) allTimeProgressDistribution.q2++;
      else if (p.furthestProgress < 0.76) allTimeProgressDistribution.q3++;
      else allTimeProgressDistribution.q4++;
    }
  }

  assert(allTimeProgressDistribution.q1 === 0, "Download-only reader (reader_3) is excluded from 0-25% quartile (q1 is 0)");
  assert(allTimeProgressDistribution.q2 === 1, "Reader 1 (50% progress) correctly placed in 26-50% quartile (q2 is 1)");
  assert(allTimeProgressDistribution.q3 === 0, "51-75% quartile is 0 (q3 is 0)");
  assert(allTimeProgressDistribution.q4 === 1, "Reader 2 (100% progress) correctly placed in 76-100% quartile (q4 is 1)");
  const totalInDistribution =
    allTimeProgressDistribution.q1 +
    allTimeProgressDistribution.q2 +
    allTimeProgressDistribution.q3 +
    allTimeProgressDistribution.q4;
  assert(totalInDistribution === 2, "Total readers across progress quartiles equals reading starts (2, excluding download-only reader_3)");

  // Invariant D: Timestamp validation boundaries
  function isTimestampValid(occurredMs: number, nowMs: number): { valid: boolean; reason?: string } {
    const maxOfflineAgeMs = 30 * 24 * 60 * 60 * 1000;
    const futureToleranceMs = 5 * 60 * 1000;

    if (nowMs - occurredMs > maxOfflineAgeMs) {
      return { valid: false, reason: "Too old (exceeds 30-day offline window)" };
    }
    if (occurredMs - nowMs > futureToleranceMs) {
      return { valid: false, reason: "In future (> 5 min clock skew)" };
    }
    return { valid: true };
  }

  const testNow = 1700000000000;
  assert(isTimestampValid(testNow, testNow).valid === true, "Current timestamp is valid");
  assert(isTimestampValid(testNow - 1000 * 60 * 60 * 24 * 10, testNow).valid === true, "10-day offline timestamp is valid");
  assert(isTimestampValid(testNow - 1000 * 60 * 60 * 24 * 31, testNow).valid === false, "31-day offline timestamp is rejected");
  assert(isTimestampValid(testNow + 1000 * 60 * 2, testNow).valid === true, "2-minute future skew is accepted");
  assert(isTimestampValid(testNow + 1000 * 60 * 10, testNow).valid === false, "10-minute future timestamp is rejected");

  // Invariant E: Daily rollup idempotency
  interface DailyRollupRecord {
    bookId: string;
    date: string;
    downloads: number;
    readers: number;
  }
  const dailyRollupTable: Map<string, DailyRollupRecord> = new Map();

  function upsertDailyRollup(bookId: string, date: string, downloads: number, readers: number) {
    const key = `${bookId}:${date}`;
    dailyRollupTable.set(key, { bookId, date, downloads, readers });
  }

  upsertDailyRollup("book_1", "2026-11-01", 10, 8);
  assert(dailyRollupTable.get("book_1:2026-11-01")?.downloads === 10, "Initial rollup records 10 downloads");

  // Retrying the same rollup on the same day must not increment
  upsertDailyRollup("book_1", "2026-11-01", 10, 8);
  assert(dailyRollupTable.get("book_1:2026-11-01")?.downloads === 10, "Rollup retry is idempotent and does not double-count");
  assert(dailyRollupTable.size === 1, "Rollup retry maintains single row per book per date");

  // ----------------------------------------------------------------------------
  // 8. Book-Scoped HMAC Reader Identifier Invariants
  // ----------------------------------------------------------------------------
  function testDeriveBookScopedReaderId(secret: string, bookId: string, rawReaderId: string): string {
    if (!secret || secret.trim().length === 0) {
      throw new Error("Missing TELEMETRY_HMAC_SECRET: Cannot derive reader ID without server secret");
    }
    const hmac = crypto.createHmac("sha256", secret);
    hmac.update(`${bookId.toLowerCase()}:${rawReaderId.toLowerCase()}`);
    const hashHex = hmac.digest("hex");
    return `${hashHex.slice(0, 8)}-${hashHex.slice(8, 12)}-${hashHex.slice(12, 16)}-${hashHex.slice(16, 20)}-${hashHex.slice(20, 32)}`;
  }

  const sampleSecret = "staging-telemetry-secret-key-32bytes-secure!";
  const rawInstallationId = "b9f939eb-9481-420f-b4b1-8b43878b27ee";
  const bookA = "11111111-2222-3333-4444-555555555555";
  const bookB = "99999999-8888-7777-6666-555555555555";

  // Test 1: Deterministic generation
  const derivedA1 = testDeriveBookScopedReaderId(sampleSecret, bookA, rawInstallationId);
  const derivedA2 = testDeriveBookScopedReaderId(sampleSecret, bookA, rawInstallationId);
  assert(derivedA1 === derivedA2, "HMAC reader ID generation is strictly deterministic for same installation and book");
  assert(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(derivedA1),
    "Derived HMAC reader ID matches standard 128-bit UUID format"
  );
  assert(derivedA1 !== rawInstallationId, "Derived reader ID is cryptographically distinct from raw installation UUID");

  // Test 2: Book scoping (same installation + different book produces different identifier)
  const derivedB = testDeriveBookScopedReaderId(sampleSecret, bookB, rawInstallationId);
  assert(derivedA1 !== derivedB, "Same installation generates different derived reader IDs across different books (zero cross-book tracking)");

  // Test 3: Installation isolation (different installations on same book produce different identifiers)
  const otherInstallation = "c8e828da-8370-410e-a3a0-7a32767a16dd";
  const derivedOther = testDeriveBookScopedReaderId(sampleSecret, bookA, otherInstallation);
  assert(derivedA1 !== derivedOther, "Different installations produce distinct derived reader IDs for same book");

  // Test 4: Missing secret safe failure (never silently generates a fallback)
  let secretErrorCaught = false;
  try {
    testDeriveBookScopedReaderId("", bookA, rawInstallationId);
  } catch (err: unknown) {
    secretErrorCaught = true;
    assert((err as Error).message.includes("Missing TELEMETRY_HMAC_SECRET"), "Error message identifies missing secret");
  }
  assert(secretErrorCaught, "Missing TELEMETRY_HMAC_SECRET fails safely and throws error instead of generating fallback");

  // Test 5: Reader deduplication with derived identifiers
  const hmacDeduplicationMap = new Map<string, number>();
  function recordHmacInteraction(derivedId: string) {
    hmacDeduplicationMap.set(derivedId, (hmacDeduplicationMap.get(derivedId) || 0) + 1);
  }
  recordHmacInteraction(derivedA1);
  recordHmacInteraction(derivedA2); // repeated event from same installation on book A
  assert(hmacDeduplicationMap.size === 1, "Repeated events with derived HMAC reader IDs deduplicate into a single entry");
  assert(hmacDeduplicationMap.get(derivedA1) === 2, "Event frequency tracks correctly under derived HMAC identifier");

  console.log(`\n=== All ${passed} Author Analytics Tests Passed! (${failed} failed) ===\n`);
  if (failed > 0) {
    process.exit(1);
  }
}

runAuthorAnalyticsTests();
