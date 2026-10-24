import assert from "node:assert";
import {
  resolveSupabaseConfig,
  PRODUCTION_SUPABASE_URL_FALLBACK,
  PRODUCTION_SUPABASE_ANON_KEY_FALLBACK,
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
} from "../supabase/config";

function runSupabaseConfigTests() {
  console.log("=== Running Supabase Environment & Preview Configuration Tests ===");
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
  // 1. Production Deployment Behavior (Production Integrity)
  // --------------------------------------------------------------------------
  test("Production: Returns configured production URL and publishable key", () => {
    const config = resolveSupabaseConfig({
      VERCEL_ENV: "production",
      NEXT_PUBLIC_SUPABASE_URL: "https://custom-prod.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_custom_prod_key",
    });
    assert.strictEqual(config.url, "https://custom-prod.supabase.co");
    assert.strictEqual(config.anonKey, "sb_custom_prod_key");
  });

  test("Production: Falls back to NEXT_PUBLIC_SUPABASE_ANON_KEY if publishable key is missing", () => {
    const config = resolveSupabaseConfig({
      VERCEL_ENV: "production",
      NEXT_PUBLIC_SUPABASE_URL: "https://custom-prod.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_anon_key_alias",
    });
    assert.strictEqual(config.url, "https://custom-prod.supabase.co");
    assert.strictEqual(config.anonKey, "sb_anon_key_alias");
  });

  test("Production: Falls back to default production URL and key when variables are empty", () => {
    const config = resolveSupabaseConfig({
      VERCEL_ENV: "production",
    });
    assert.strictEqual(config.url, PRODUCTION_SUPABASE_URL_FALLBACK);
    assert.strictEqual(config.anonKey, PRODUCTION_SUPABASE_ANON_KEY_FALLBACK);
  });

  test("Production: Strictly ignores preview-specific variables when present (VERCEL_ENV='production')", () => {
    const config = resolveSupabaseConfig({
      VERCEL_ENV: "production",
      NEXT_PUBLIC_SUPABASE_URL: "https://prod.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_prod_key",
      NEXT_PUBLIC_SUPABASE_URL_PREVIEW: "https://staging.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW: "sb_staging_key",
    });
    assert.strictEqual(config.url, "https://prod.supabase.co");
    assert.strictEqual(config.anonKey, "sb_prod_key");
  });

  test("Production: Strictly ignores preview variables when NEXT_PUBLIC_VERCEL_ENV='production'", () => {
    const config = resolveSupabaseConfig({
      NEXT_PUBLIC_VERCEL_ENV: "production",
      NEXT_PUBLIC_SUPABASE_URL: "https://prod-client.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_prod_client_key",
      NEXT_PUBLIC_SUPABASE_URL_PREVIEW: "https://staging.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW: "sb_staging_key",
    });
    assert.strictEqual(config.url, "https://prod-client.supabase.co");
    assert.strictEqual(config.anonKey, "sb_prod_client_key");
  });

  // --------------------------------------------------------------------------
  // 2. Local Development Behavior (Unset or Development VERCEL_ENV)
  // --------------------------------------------------------------------------
  test("Local Dev: Uses standard env variables when VERCEL_ENV is undefined", () => {
    const config = resolveSupabaseConfig({
      NEXT_PUBLIC_SUPABASE_URL: "https://local-project.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_local_key",
    });
    assert.strictEqual(config.url, "https://local-project.supabase.co");
    assert.strictEqual(config.anonKey, "sb_local_key");
  });

  test("Local Dev: Falls back to production defaults when env is completely empty", () => {
    const config = resolveSupabaseConfig({});
    assert.strictEqual(config.url, PRODUCTION_SUPABASE_URL_FALLBACK);
    assert.strictEqual(config.anonKey, PRODUCTION_SUPABASE_ANON_KEY_FALLBACK);
  });

  test("Local Dev: Strictly ignores preview variables when VERCEL_ENV is 'development'", () => {
    const config = resolveSupabaseConfig({
      VERCEL_ENV: "development",
      NEXT_PUBLIC_SUPABASE_URL: "https://dev-project.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_dev_key",
      NEXT_PUBLIC_SUPABASE_URL_PREVIEW: "https://staging.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW: "sb_staging_key",
    });
    assert.strictEqual(config.url, "https://dev-project.supabase.co");
    assert.strictEqual(config.anonKey, "sb_dev_key");
  });

  test("Local Dev: Strictly ignores preview variables when NEXT_PUBLIC_VERCEL_ENV is 'development'", () => {
    const config = resolveSupabaseConfig({
      NEXT_PUBLIC_VERCEL_ENV: "development",
      NEXT_PUBLIC_SUPABASE_URL: "https://dev-client.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_dev_client_key",
      NEXT_PUBLIC_SUPABASE_URL_PREVIEW: "https://staging.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW: "sb_staging_key",
    });
    assert.strictEqual(config.url, "https://dev-client.supabase.co");
    assert.strictEqual(config.anonKey, "sb_dev_client_key");
  });

  // --------------------------------------------------------------------------
  // 3. Vercel Preview Deployment Behavior (VERCEL_ENV === 'preview')
  // --------------------------------------------------------------------------
  test("Preview (Server): Successfully uses preview-specific staging URL and key when both are provided", () => {
    const config = resolveSupabaseConfig({
      VERCEL_ENV: "preview",
      NEXT_PUBLIC_SUPABASE_URL_PREVIEW: "https://staging-project.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW: "sb_staging_publishable_key",
      NEXT_PUBLIC_SUPABASE_URL: "https://prod.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_prod_key",
    });
    assert.strictEqual(config.url, "https://staging-project.supabase.co");
    assert.strictEqual(config.anonKey, "sb_staging_publishable_key");
  });

  test("Preview (Browser): Respects NEXT_PUBLIC_VERCEL_ENV === 'preview' in client bundles", () => {
    const config = resolveSupabaseConfig({
      NEXT_PUBLIC_VERCEL_ENV: "preview",
      NEXT_PUBLIC_SUPABASE_URL_PREVIEW: "https://staging-client.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW: "sb_staging_client_key",
      NEXT_PUBLIC_SUPABASE_URL: "https://prod.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_prod_key",
    });
    assert.strictEqual(config.url, "https://staging-client.supabase.co");
    assert.strictEqual(config.anonKey, "sb_staging_client_key");
  });

  test("Preview: Fails clearly with error when NEXT_PUBLIC_SUPABASE_URL_PREVIEW is missing (no silent fallback)", () => {
    assert.throws(
      () => {
        resolveSupabaseConfig({
          VERCEL_ENV: "preview",
          NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW: "sb_staging_key",
          NEXT_PUBLIC_SUPABASE_URL: "https://prod.supabase.co",
        });
      },
      (err: Error) => {
        assert(err.message.includes("NEXT_PUBLIC_SUPABASE_URL_PREVIEW"));
        assert(err.message.includes("Vercel Preview deployment detected"));
        assert(err.message.includes("prevent Preview deployments from silently connecting to Production"));
        return true;
      }
    );
  });

  test("Preview: Fails clearly with error when NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW is missing (no silent fallback)", () => {
    assert.throws(
      () => {
        resolveSupabaseConfig({
          VERCEL_ENV: "preview",
          NEXT_PUBLIC_SUPABASE_URL_PREVIEW: "https://staging.supabase.co",
          NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_prod_key",
        });
      },
      (err: Error) => {
        assert(err.message.includes("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW"));
        assert(err.message.includes("Vercel Preview deployment detected"));
        return true;
      }
    );
  });

  test("Preview: Fails clearly with error naming both missing variables when neither is provided", () => {
    assert.throws(
      () => {
        resolveSupabaseConfig({
          VERCEL_ENV: "preview",
          NEXT_PUBLIC_SUPABASE_URL: "https://prod.supabase.co",
          NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_prod_key",
        });
      },
      (err: Error) => {
        assert(err.message.includes("NEXT_PUBLIC_SUPABASE_URL_PREVIEW"));
        assert(err.message.includes("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW"));
        return true;
      }
    );
  });

  test("Preview: Rejects empty or whitespace-only preview values", () => {
    assert.throws(
      () => {
        resolveSupabaseConfig({
          VERCEL_ENV: "preview",
          NEXT_PUBLIC_SUPABASE_URL_PREVIEW: "   ",
          NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW: "  ",
        });
      },
      (err: Error) => {
        assert(err.message.includes("NEXT_PUBLIC_SUPABASE_URL_PREVIEW"));
        assert(err.message.includes("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW"));
        return true;
      }
    );
  });

  // --------------------------------------------------------------------------
  // 4. Parity Between Browser and Server Deployments
  // --------------------------------------------------------------------------
  test("Parity: Server and Browser resolve identical Staging config in Preview", () => {
    const serverConfig = resolveSupabaseConfig({
      VERCEL_ENV: "preview",
      NEXT_PUBLIC_SUPABASE_URL_PREVIEW: "https://staging.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW: "sb_staging_key",
    });
    const browserConfig = resolveSupabaseConfig({
      NEXT_PUBLIC_VERCEL_ENV: "preview",
      NEXT_PUBLIC_SUPABASE_URL_PREVIEW: "https://staging.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW: "sb_staging_key",
    });
    assert.strictEqual(serverConfig.url, browserConfig.url);
    assert.strictEqual(serverConfig.anonKey, browserConfig.anonKey);
    assert.strictEqual(serverConfig.url, "https://staging.supabase.co");
  });

  test("Parity: Server and Browser resolve identical Production config in Production", () => {
    const serverConfig = resolveSupabaseConfig({
      VERCEL_ENV: "production",
      NEXT_PUBLIC_SUPABASE_URL: "https://prod.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_prod_key",
      // Even if preview variables exist in environment:
      NEXT_PUBLIC_SUPABASE_URL_PREVIEW: "https://staging.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW: "sb_staging_key",
    });
    const browserConfig = resolveSupabaseConfig({
      NEXT_PUBLIC_VERCEL_ENV: "production",
      NEXT_PUBLIC_SUPABASE_URL: "https://prod.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_prod_key",
      NEXT_PUBLIC_SUPABASE_URL_PREVIEW: "https://staging.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW: "sb_staging_key",
    });
    assert.strictEqual(serverConfig.url, browserConfig.url);
    assert.strictEqual(serverConfig.anonKey, browserConfig.anonKey);
    assert.strictEqual(serverConfig.url, "https://prod.supabase.co");
  });

  // --------------------------------------------------------------------------
  // 5. Exported Constants Validation
  // --------------------------------------------------------------------------
  test("Exported SUPABASE_URL is a valid URL string", () => {
    assert(typeof SUPABASE_URL === "string" && SUPABASE_URL.startsWith("https://"));
  });

  test("Exported SUPABASE_ANON_KEY is a non-empty string", () => {
    assert(typeof SUPABASE_ANON_KEY === "string" && SUPABASE_ANON_KEY.length > 10);
  });

  console.log(`\n=== Supabase Config Test Results: ${passed} passed, ${failed} failed ===\n`);
  if (failed > 0) {
    process.exit(1);
  }
}

runSupabaseConfigTests();
