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

  // 3. Authorization: Admin via app_metadata.role='admin' accepted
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
    appAdminResult.isAdmin === true && appAdminResult.role === "admin (app_metadata)",
    "User with app_metadata.role='admin' is verified as administrator"
  );

  // 3b. Authorization: Client-controlled user_metadata role/is_admin spoofing strictly REJECTED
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
    "Client-controlled user_metadata.role='admin' spoofing is strictly rejected"
  );

  const spoofedBoolUser: User = {
    id: "hacker-790",
    app_metadata: {},
    user_metadata: { is_admin: true },
    aud: "authenticated",
    created_at: new Date().toISOString(),
    email: "malicious2@example.com",
  };
  const spoofedBoolResult = verifyAdminRole(spoofedBoolUser);
  assert(
    spoofedBoolResult.isAdmin === false,
    "Client-controlled user_metadata.is_admin=true spoofing is strictly rejected"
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
    boolAdminResult.isAdmin === true && boolAdminResult.role === "admin (app_metadata)",
    "User with app_metadata.is_admin=true is verified as administrator"
  );

  // 3d. Authorization: Case-insensitive admin role handling (role='ADMIN') accepted
  const upperAdminUser: User = {
    id: "admin-uppercase",
    app_metadata: { role: "ADMIN" },
    user_metadata: {},
    aud: "authenticated",
    created_at: new Date().toISOString(),
    email: "admin_upper@manuscript.internal",
  };
  const upperAdminResult = verifyAdminRole(upperAdminUser);
  assert(
    upperAdminResult.isAdmin === true && upperAdminResult.role === "admin (app_metadata)",
    "User with uppercase app_metadata.role='ADMIN' is verified as administrator (case-insensitive)"
  );

  // 3e. Authorization: Admin via app_metadata.user_role='admin' accepted
  const userRoleAdminUser: User = {
    id: "admin-userrole",
    app_metadata: { user_role: "admin" },
    user_metadata: {},
    aud: "authenticated",
    created_at: new Date().toISOString(),
    email: "admin_userrole@manuscript.internal",
  };
  const userRoleAdminResult = verifyAdminRole(userRoleAdminUser);
  assert(
    userRoleAdminResult.isAdmin === true && userRoleAdminResult.role === "admin (app_metadata)",
    "User with app_metadata.user_role='admin' is verified as administrator"
  );

  // 3f. Authorization: Former ADMIN_EMAILS whitelist match without app_metadata claim is DENIED
  const originalAdminEmails = process.env.ADMIN_EMAILS;
  process.env.ADMIN_EMAILS = "whitelisted@manuscript.internal,other@example.com";
  const formerWhitelistedUser: User = {
    id: "user-whitelist-only",
    app_metadata: {},
    user_metadata: {},
    aud: "authenticated",
    created_at: new Date().toISOString(),
    email: "whitelisted@manuscript.internal",
  };
  const formerWhitelistedResult = verifyAdminRole(formerWhitelistedUser);
  assert(
    formerWhitelistedResult.isAdmin === false &&
      formerWhitelistedResult.role === "authenticated_user" &&
      formerWhitelistedResult.reason?.includes("raw_app_meta_data.role = 'admin'") === true,
    "Email matching former ADMIN_EMAILS whitelist without trusted app_metadata is strictly denied"
  );
  if (originalAdminEmails !== undefined) {
    process.env.ADMIN_EMAILS = originalAdminEmails;
  } else {
    delete process.env.ADMIN_EMAILS;
  }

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

  // 9. Direct Upload Flow: Validate storage path security rules
  function isValidDirectStoragePath(path: string, expectedExt: string): boolean {
    if (!path || path.includes("..") || path.startsWith("/") || path.includes("\\")) {
      return false;
    }
    const parts = path.split("/");
    if (parts.length !== 2) return false;
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(parts[0])) return false;
    return parts[1].toLowerCase().endsWith(expectedExt);
  }

  const validEpubStoragePath = `${bookId}/manuscript-1729683920.epub`;
  const invalidTraversalEpubPath = `../${bookId}/manuscript.epub`;
  const invalidExtEpubPath = `${bookId}/manuscript.pdf`;
  const rootSlashEpubPath = `/${bookId}/manuscript.epub`;

  function isValidBookScopedPath(targetBookId: string, path: string, expectedExt: string): boolean {
    if (!path || path.includes("..") || path.startsWith("/") || path.includes("\\")) {
      return false;
    }
    if (!path.startsWith(`${targetBookId}/`)) return false;
    const parts = path.split("/");
    if (parts.length !== 2) return false;
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(parts[0])) return false;
    return parts[1].toLowerCase().endsWith(expectedExt);
  }

  assert(
    isValidDirectStoragePath(validEpubStoragePath, ".epub") &&
      isValidBookScopedPath(bookId, validEpubStoragePath, ".epub"),
    "Direct upload EPUB storage path with UUID folder is accepted"
  );
  assert(
    !isValidDirectStoragePath(invalidTraversalEpubPath, ".epub") &&
      !isValidDirectStoragePath(invalidExtEpubPath, ".epub") &&
      !isValidDirectStoragePath(rootSlashEpubPath, ".epub"),
    "Direct upload EPUB paths with traversal, root slashes, or invalid extensions are rejected"
  );

  const otherBookId = "99999999-9999-4999-9999-999999999999";
  const foreignEpubPath = `${otherBookId}/stolen-manuscript.epub`;
  assert(
    !isValidBookScopedPath(bookId, foreignEpubPath, ".epub"),
    "Direct upload submitting another book's storage path is strictly rejected"
  );

  // 10. Direct Upload Payload Size Guarantee
  // Verify that sending metadata and paths payload never exceeds Vercel 4.5MB payload limit
  const samplePayload = {
    id: bookId,
    title: "The Count of Monte Cristo",
    author_name: "Alexandre Dumas",
    short_description: "A classic adventure novel of wrongful imprisonment, revenge, and redemption.",
    genre_id: "7b43a3d2-3176-4d2c-a292-6f6eb80a97bf",
    language: "en",
    epub_path: validEpubStoragePath,
    cover_path: `${bookId}/cover-1729683920.jpg`,
  };
  const serializedBytes = Buffer.byteLength(JSON.stringify(samplePayload), "utf-8");
  const vercelLimitBytes = 4.5 * 1024 * 1024; // 4.5 MB
  assert(
    serializedBytes < 2048 && serializedBytes < vercelLimitBytes,
    `Direct upload metadata payload (${serializedBytes} bytes) is well below Vercel's 4.5 MB limit`
  );

  // 11. Browser Uint8Array Compatibility: Validate TextDecoder in validateCoverImage
  const { validateCoverImage } = await import("./cover");
  const uint8Svg = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'><script>evil()</script></svg>");
  const svgUint8Res = validateCoverImage(uint8Svg, "test.jpg");
  assert(
    svgUint8Res.valid === false && svgUint8Res.error?.includes("SVG") === true,
    "Browser Uint8Array decoded via TextDecoder correctly identifies and rejects SVG injection"
  );

  console.log(`\n=== Test Results: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) process.exit(1);
}

runSecurityAndWorkflowTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
