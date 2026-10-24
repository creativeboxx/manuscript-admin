import { verifyAdminRole } from "../auth/admin";
import { sanitizeStorageFileName, buildBookStoragePath } from "../utils/storage";
import type { User } from "@supabase/supabase-js";

async function runSecurityAndWorkflowTests() {
  console.log("=== Running Security and Workflow Tests ===");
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

  // 1. Authorization: Unauthenticated user rejected
  const unauthResult = verifyAdminRole(null);
  assert(
    unauthResult.isAdmin === false && unauthResult.role === "unauthenticated",
    "Null session user is strictly unauthenticated and rejected"
  );

  // 2. Authorization: Standard authenticated non-admin rejected
  const regularUser: User = {
    id: "user-123",
    app_metadata: {},
    user_metadata: {},
    aud: "authenticated",
    created_at: new Date().toISOString(),
    email: "reader@example.com",
  };
  const regularUserResult = verifyAdminRole(regularUser);
  assert(
    regularUserResult.isAdmin === false,
    "Standard authenticated reader lacks administrative privileges"
  );

  // 3. Authorization: Admin via app_metadata accepted
  const appAdminUser: User = {
    id: "admin-456",
    app_metadata: { role: "admin" },
    user_metadata: {},
    aud: "authenticated",
    created_at: new Date().toISOString(),
    email: "editor@manuscript.internal",
  };
  const appAdminResult = verifyAdminRole(appAdminUser);
  assert(
    appAdminResult.isAdmin === true,
    "User with app_metadata.role='admin' is verified as administrator"
  );

  // 3b. Authorization: Client-controlled user_metadata.role='admin' spoofing strictly REJECTED
  const spoofedUser: User = {
    id: "hacker-789",
    app_metadata: {},
    user_metadata: { role: "admin" },
    aud: "authenticated",
    created_at: new Date().toISOString(),
    email: "malicious@example.com",
  };
  const spoofedResult = verifyAdminRole(spoofedUser);
  assert(
    spoofedResult.isAdmin === false,
    "Client-controlled user_metadata role spoofing is strictly rejected"
  );

  // 3c. Authorization: Admin via app_metadata.is_admin=true accepted
  const boolAdminUser: User = {
    id: "admin-789",
    app_metadata: { is_admin: true },
    user_metadata: {},
    aud: "authenticated",
    created_at: new Date().toISOString(),
    email: "admin2@manuscript.internal",
  };
  const boolAdminResult = verifyAdminRole(boolAdminUser);
  assert(
    boolAdminResult.isAdmin === true,
    "User with app_metadata.is_admin=true is verified as administrator"
  );

  // 4. Storage Filename Sanitization: Prevents path traversal
  const dangerousName = "../../../etc/passwd";
  const sanitized = sanitizeStorageFileName(dangerousName);
  assert(
    !sanitized.includes("/") && !sanitized.includes("..") && sanitized === "passwd",
    "Path traversal components (../ and slashes) are stripped from filenames"
  );

  // 5. Storage Filename Sanitization: Strips null bytes
  const nullByteName = "innocent\0malicious.epub";
  const sanitizedNull = sanitizeStorageFileName(nullByteName);
  assert(
    !sanitizedNull.includes("\0") && sanitizedNull === "innocentmalicious.epub",
    "Null bytes are stripped from storage filenames"
  );

  // 6. Predictable Storage Paths: Generates isolated book folder
  const bookId = "0a552277-3e11-4770-b850-84a7e9378129";
  const epubPath = buildBookStoragePath(bookId, "epub", "Moby Dick.epub");
  assert(
    epubPath.startsWith(`${bookId}/`) && epubPath.endsWith(".epub"),
    "EPUB storage path is scoped to book UUID directory with safe extension"
  );

  const coverPath = buildBookStoragePath(bookId, "cover", "cover-art.png");
  assert(
    coverPath.startsWith(`${bookId}/`) && coverPath.endsWith(".png"),
    "Cover storage path is scoped to book UUID directory with safe extension"
  );

  // 7. Security audit: Verify no service-role key or DB secrets in environment or code
  const fs = await import("fs");
  const envLocal = fs.existsSync(".env.local")
    ? fs.readFileSync(".env.local", "utf-8")
    : "";
  assert(
    !envLocal.includes("SERVICE_ROLE_KEY") &&
      !envLocal.includes("supabase_service_role") &&
      !envLocal.includes("secret"),
    "No service-role secret key or service token is configured in .env.local"
  );

  // 8. Security audit: Verify client-side supabase only exports anon key
  const clientConfig = fs.readFileSync("src/lib/supabase/config.ts", "utf-8");
  assert(
    !clientConfig.includes("service_role") &&
      clientConfig.includes("SUPABASE_ANON_KEY") &&
      clientConfig.includes("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
    "Client configuration only binds to publishable/anon keys"
  );

  console.log(`\n=== Test Results: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) process.exit(1);
}

runSecurityAndWorkflowTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
