import assert from "node:assert";
import fs from "node:fs";
import {
  parseSupabaseProjectRef,
  KNOWN_STAGING_REF,
  KNOWN_PRODUCTION_REF,
} from "../../app/api/diagnostics/supabase-ref/route";

function runDiagnosticEndpointTests() {
  console.log("=== Running Supabase Diagnostic Endpoint Unit & Security Tests ===");
  let passed = 0;
  let failed = 0;

  function test(name: string, fn: () => void) {
    try {
      fn();
      console.log(`  ✓ PASS: ${name}`);
      passed++;
    } catch (err: unknown) {
      console.error(`  ✗ FAIL: ${name}`);
      console.error("   ", err);
      failed++;
    }
  }

  // --------------------------------------------------------------------------
  // 1. URL Subdomain Parsing Logic
  // --------------------------------------------------------------------------
  test("Parses production Supabase project ref correctly", () => {
    const ref = parseSupabaseProjectRef("https://cofybuofqgyasyyqitwc.supabase.co");
    assert.strictEqual(ref, "cofybuofqgyasyyqitwc");
    assert.strictEqual(ref, KNOWN_PRODUCTION_REF);
    assert.notStrictEqual(ref, KNOWN_STAGING_REF);
  });

  test("Parses staging Supabase project ref correctly", () => {
    const ref = parseSupabaseProjectRef("https://xsykxqeygozpqcsqskhp.supabase.co");
    assert.strictEqual(ref, "xsykxqeygozpqcsqskhp");
    assert.strictEqual(ref, KNOWN_STAGING_REF);
    assert.notStrictEqual(ref, KNOWN_PRODUCTION_REF);
  });

  test("Strips paths, query params, and ports from Supabase URL", () => {
    const ref = parseSupabaseProjectRef("https://xsykxqeygozpqcsqskhp.supabase.co/rest/v1/?apikey=test");
    assert.strictEqual(ref, "xsykxqeygozpqcsqskhp");
  });

  test("Gracefully handles invalid URL strings without throwing unhandled exceptions", () => {
    const ref = parseSupabaseProjectRef("invalid-malformed-url");
    assert.strictEqual(ref, "invalid-url");
  });

  // --------------------------------------------------------------------------
  // 2. Security & Privacy Audit
  // --------------------------------------------------------------------------
  test("Diagnostic route file contains no secrets or credential logging", () => {
    const routeContent = fs.readFileSync(
      "src/app/api/diagnostics/supabase-ref/route.ts",
      "utf-8"
    );

    // Verify it doesn't log or leak secret keys or tokens
    assert(!routeContent.includes("service_role"), "Must not reference service_role");
    assert(!routeContent.includes("SUPABASE_ANON_KEY"), "Must not leak or expose anon/publishable keys");
    assert(!routeContent.includes("cookieStore.getAll()"), "Must not return raw cookies");
    assert(routeContent.includes("no-store"), "Must enforce no-store caching headers");
    assert(routeContent.includes("getAdminAuth"), "Must enforce trusted getAdminAuth authorization");
    assert(routeContent.includes("status: 401"), "Must return 401 on unauthenticated");
    assert(routeContent.includes("status: 403"), "Must return 403 on non-admin");
  });

  // --------------------------------------------------------------------------
  // 3. Known References Integrity
  // --------------------------------------------------------------------------
  test("Known project reference constants match verified project IDs", () => {
    assert.strictEqual(KNOWN_STAGING_REF, "xsykxqeygozpqcsqskhp");
    assert.strictEqual(KNOWN_PRODUCTION_REF, "cofybuofqgyasyyqitwc");
    assert.notStrictEqual(KNOWN_STAGING_REF, KNOWN_PRODUCTION_REF);
  });

  console.log(`\n=== Diagnostic Endpoint Test Results: ${passed} passed, ${failed} failed ===\n`);
  if (failed > 0) {
    process.exit(1);
  }
}

runDiagnosticEndpointTests();
