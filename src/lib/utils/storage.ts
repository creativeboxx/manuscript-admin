import { SupabaseClient } from "@supabase/supabase-js";

export const STORAGE_BUCKETS = {
  PUBLISHED_EPUBS: "published-epubs",
  BOOK_COVERS: "book-covers",
  SUBMISSION_EPUBS: "submission-epubs",
} as const;

export type StorageBucketName =
  (typeof STORAGE_BUCKETS)[keyof typeof STORAGE_BUCKETS];

/**
 * Sanitizes a filename to prevent path traversal, null-byte injection, and filesystem issues.
 * Retains standard alphanumeric characters, dashes, underscores, and file extensions.
 */
export function sanitizeStorageFileName(rawName: string): string {
  if (!rawName) return "file";

  // Strip path traversal attempts and directory separators
  const baseName = rawName
    .replace(/^.*[\\/]/, "") // strip leading directories
    .replace(/\0/g, "") // strip null bytes
    .trim();

  // Split extension
  const lastDot = baseName.lastIndexOf(".");
  let namePart = lastDot > 0 ? baseName.substring(0, lastDot) : baseName;
  const extPart = lastDot > 0 ? baseName.substring(lastDot).toLowerCase() : "";

  // Replace disallowed characters with a hyphen
  namePart = namePart
    .replace(/[^a-zA-Z0-9_\-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  if (!namePart) namePart = "asset";

  // Limit filename length to 80 chars
  const truncatedName = namePart.slice(0, 80);

  return `${truncatedName}${extPart}`;
}

/**
 * Generates an isolated, predictable storage path for a book asset.
 * Example: `a1b2c3d4-e5f6-7890-abcd-ef1234567890/cover-1729683920.webp`
 */
export function buildBookStoragePath(
  bookId: string,
  assetType: "epub" | "cover",
  originalFileName: string
): string {
  const sanitized = sanitizeStorageFileName(originalFileName);
  const ext = sanitized.includes(".")
    ? sanitized.slice(sanitized.lastIndexOf("."))
    : assetType === "epub"
    ? ".epub"
    : ".jpg";

  const timestamp = Date.now();
  const baseWithoutExt = sanitized.includes(".")
    ? sanitized.slice(0, sanitized.lastIndexOf("."))
    : sanitized;

  return `${bookId}/${baseWithoutExt}-${timestamp}${ext}`;
}

/**
 * Validates that a storage path is safely scoped to a specific book UUID.
 * Ensures the path starts with `${bookId}/`, contains no directory traversal,
 * no leading slashes, no backslashes, no null bytes, and has a simple two-part structure (folder/file).
 */
export function isScopedBookStoragePath(bookId: string, path: string): boolean {
  if (!bookId || !path) return false;

  const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const cleanBookId = bookId.trim();
  if (!UUID_REGEX.test(cleanBookId)) return false;

  const normalized = path.trim();
  if (
    normalized.includes("..") ||
    normalized.startsWith("/") ||
    normalized.includes("\\") ||
    normalized.includes("\0")
  ) {
    return false;
  }

  const expectedPrefix = `${cleanBookId}/`;
  if (!normalized.startsWith(expectedPrefix)) {
    return false;
  }

  const parts = normalized.split("/");
  if (parts.length !== 2 || !parts[1]) {
    return false;
  }

  return true;
}

/**
 * Validates that a storage path is safely scoped to an expected owner UUID (e.g. author user_id or submission UUID)
 * in `submission-epubs`.
 *
 * In production Supabase storage, author uploads are placed into a root folder corresponding to their
 * authenticated user UUID: `<user_id>/...`.
 *
 * Security rules:
 * - Rejects directory traversal (`..`, parent navigation).
 * - Rejects URL-encoded traversal patterns (`%2e%2e`, `%2f`, `%5c`, `%00`).
 * - Rejects root-relative leading slashes, backslashes, and null bytes.
 * - Requires the path to start with `<expectedOwnerId>/`.
 * - Validates every subpath segment against directory traversal and placeholders.
 * - Rejects paths belonging to any foreign UUID scope.
 */
export function isScopedSubmissionStoragePath(
  expectedOwnerId: string,
  path: string
): boolean {
  if (!expectedOwnerId || !path) return false;

  const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const cleanOwnerId = expectedOwnerId.trim();
  if (!UUID_REGEX.test(cleanOwnerId)) return false;

  const normalized = path.trim();

  // 1. Raw traversal and injection checks
  if (
    normalized.includes("..") ||
    normalized.startsWith("/") ||
    normalized.includes("\\") ||
    normalized.includes("\0")
  ) {
    return false;
  }

  // 2. URL-encoded traversal pattern checks
  const lower = normalized.toLowerCase();
  if (
    lower.includes("%2e%2e") ||
    lower.includes("%2f") ||
    lower.includes("%5c") ||
    lower.includes("%00")
  ) {
    return false;
  }

  // 3. Decode URI to catch double-encoded traversal attempts
  try {
    const decoded = decodeURIComponent(normalized);
    if (
      decoded.includes("..") ||
      decoded.startsWith("/") ||
      decoded.includes("\\") ||
      decoded.includes("\0")
    ) {
      return false;
    }
  } catch {
    // Malformed URI encoding is rejected
    return false;
  }

  // 4. Prefix scoping check: must start with `<expectedOwnerId>/`
  const expectedPrefix = `${cleanOwnerId}/`;
  if (!normalized.startsWith(expectedPrefix)) {
    return false;
  }

  // 5. Structure validation: at least 2 segments (<ownerId>/<filename> or <ownerId>/<subfolder>/<filename>)
  const parts = normalized.split("/");
  if (parts.length < 2) {
    return false;
  }

  for (let i = 1; i < parts.length; i++) {
    const segment = parts[i].trim();
    if (
      !segment ||
      segment === "." ||
      segment === ".." ||
      segment === ".emptyFolderPlaceholder"
    ) {
      return false;
    }
  }

  return true;
}

/**
 * Builds a predictable, isolated storage path for an author submission manuscript.
 * Example: `<authorUserId>/<filename>.epub`
 *
 * NOTE: In production, the actual storage path must be read directly from
 * `submission.private_epub_path` or `submission.private_cover_path`.
 * Do not synthesize paths when a verified database record is available.
 */
export function buildSubmissionStoragePath(
  ownerId: string,
  originalFileName: string
): string {
  const cleanId = (ownerId || "").trim();
  const sanitized = sanitizeStorageFileName(originalFileName);
  return `${cleanId}/${sanitized}`;
}

/**
 * Generates a short-lived signed URL for an asset in a private bucket.
 * Default expiration is 5 minutes (300 seconds).
 */
export async function createSignedAssetUrl(
  supabase: SupabaseClient,
  bucket: StorageBucketName,
  path: string,
  expiresInSeconds: number = 300
): Promise<{ url: string | null; error: string | null }> {
  if (!path) return { url: null, error: "Asset path is empty." };

  try {
    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrl(path, expiresInSeconds);

    if (error) {
      console.error(`[createSignedAssetUrl] Error signing ${bucket}/${path}:`, error.message);
      return { url: null, error: error.message };
    }

    return { url: data.signedUrl, error: null };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to sign URL";
    console.error(`[createSignedAssetUrl] Exception for ${bucket}/${path}:`, msg);
    return { url: null, error: msg };
  }
}

/**
 * Safely removes an asset from private Storage.
 * Supabase Storage removal is idempotent: deleting an already-absent or nonexistent
 * file succeeds without error, ensuring retries remain safe after partial failures.
 */
export async function removeStorageAsset(
  supabase: SupabaseClient,
  bucket: StorageBucketName,
  path: string
): Promise<{ success: boolean; error?: string }> {
  if (!path) return { success: true };

  try {
    const { error } = await supabase.storage.from(bucket).remove([path]);
    if (error) {
      console.error(`[removeStorageAsset] Cleanup failed for ${bucket}/${path}:`, error.message);
      return { success: false, error: error.message };
    }
    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unexpected deletion error";
    console.error(`[removeStorageAsset] Exception for ${bucket}/${path}:`, msg);
    return { success: false, error: msg };
  }
}
