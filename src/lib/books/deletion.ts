import type { SupabaseClient } from "@supabase/supabase-js";
import {
  STORAGE_BUCKETS,
  isScopedBookStoragePath,
  removeStorageAsset,
  type StorageBucketName,
} from "@/lib/utils/storage";
import type { DeleteBookResponse } from "@/lib/types/book";

export interface BookDeletionTarget {
  id: string;
  title: string;
  epub_path: string | null;
  cover_path: string | null;
}

export interface DeletionAssetPlan {
  bucket: StorageBucketName;
  path: string;
}

/**
 * Resolves all storage assets associated with a book record that must be cleaned up.
 * Validates that all paths are strictly scoped to the book UUID.
 * Rejects any paths attempting traversal or pointing to foreign directories.
 */
export async function resolveBookStorageAssets(
  supabase: SupabaseClient,
  book: BookDeletionTarget
): Promise<{
  success: boolean;
  assets?: DeletionAssetPlan[];
  error?: string;
}> {
  const assets: DeletionAssetPlan[] = [];

  // 1. EPUB manuscript asset
  if (book.epub_path) {
    if (!isScopedBookStoragePath(book.id, book.epub_path)) {
      return {
        success: false,
        error: `Security violation: EPUB storage path "${book.epub_path}" is not scoped to book ${book.id}. Deletion aborted.`,
      };
    }
    assets.push({
      bucket: STORAGE_BUCKETS.PUBLISHED_EPUBS,
      path: book.epub_path,
    });
  }

  // 2. Cover image asset
  if (book.cover_path) {
    if (!isScopedBookStoragePath(book.id, book.cover_path)) {
      return {
        success: false,
        error: `Security violation: Cover storage path "${book.cover_path}" is not scoped to book ${book.id}. Deletion aborted.`,
      };
    }
    assets.push({
      bucket: STORAGE_BUCKETS.BOOK_COVERS,
      path: book.cover_path,
    });
  }

  // 3. Inspect book directory for any residual / replaced assets in private buckets
  for (const bucket of [
    STORAGE_BUCKETS.PUBLISHED_EPUBS,
    STORAGE_BUCKETS.BOOK_COVERS,
  ]) {
    try {
      const { data: files } = await supabase.storage.from(bucket).list(book.id);
      if (Array.isArray(files)) {
        for (const file of files) {
          if (file.name && file.name !== ".emptyFolderPlaceholder") {
            const fullPath = `${book.id}/${file.name}`;
            if (
              isScopedBookStoragePath(book.id, fullPath) &&
              !assets.some((a) => a.bucket === bucket && a.path === fullPath)
            ) {
              assets.push({ bucket, path: fullPath });
            }
          }
        }
      }
    } catch (listErr) {
      console.warn(
        `[resolveBookStorageAssets] Notice listing ${bucket}/${book.id}:`,
        listErr
      );
    }
  }

  return { success: true, assets };
}

/**
 * Executes the safe deletion workflow:
 * 1. Validates book ID format.
 * 2. Fetches book record to ensure it exists and extracts database-backed asset paths.
 * 3. Resolves and validates all scoped storage assets.
 * 4. Cleans up storage assets in private buckets.
 *    If storage cleanup fails, ABORTS before touching the database record to prevent unmanaged orphaned assets.
 * 5. Deletes the database record, handling foreign-key constraints (23503) and RLS permissions (42501).
 */
export async function executeBookDeletionCore(
  supabase: SupabaseClient,
  bookId: string
): Promise<DeleteBookResponse> {
  const cleanId = (bookId || "").trim();
  const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (!cleanId || !UUID_REGEX.test(cleanId)) {
    return { success: false, error: "Invalid book identifier." };
  }

  // 1. Fetch book record from DB
  const { data: book, error: fetchError } = await supabase
    .from("books")
    .select("id, title, epub_path, cover_path")
    .eq("id", cleanId)
    .single();

  if (fetchError || !book) {
    return {
      success: false,
      error: "Book not found or already deleted from the catalogue.",
    };
  }

  // 2. Resolve & validate scoped assets
  const resolution = await resolveBookStorageAssets(supabase, book);
  if (!resolution.success || !resolution.assets) {
    return {
      success: false,
      error: resolution.error || "Failed to resolve storage assets for deletion.",
    };
  }

  // 3. Clean up storage assets in private buckets
  let deletedAssetCount = 0;
  for (const asset of resolution.assets) {
    const removeRes = await removeStorageAsset(
      supabase,
      asset.bucket,
      asset.path
    );
    if (!removeRes.success) {
      console.error(
        `[executeBookDeletionCore] Failed to remove storage asset ${asset.bucket}/${asset.path}:`,
        removeRes.error
      );
      const isPartial = deletedAssetCount > 0;
      return {
        success: false,
        partialCleanup: isPartial,
        recoveryRecommendation:
          "Storage asset deletion is safe to retry. Please retry deletion to clean up remaining assets and remove the catalogue record.",
        error: isPartial
          ? `Partial cleanup occurred: ${deletedAssetCount} of ${resolution.assets.length} storage asset(s) were removed, but removing "${asset.bucket}/${asset.path}" failed (${removeRes.error || "Storage service error"}). The book record was preserved in the catalogue. Please retry deletion to complete cleanup.`
          : `Failed to remove storage asset (${asset.bucket}/${asset.path}): ${
            removeRes.error || "Storage cleanup failed"
          }. Database record was NOT deleted. Please retry deletion.`,
      };
    }
    deletedAssetCount++;
  }

  // 4. Delete the database record
  const { error: dbDeleteError } = await supabase
    .from("books")
    .delete()
    .eq("id", cleanId);

  if (dbDeleteError) {
    console.error(
      "[executeBookDeletionCore] Database delete failed:",
      dbDeleteError
    );
    const hasAssets = resolution.assets.length > 0;
    const assetsNote = hasAssets
      ? "The book record still exists in the catalogue, but its storage assets may already have been removed. Please retry deletion."
      : "The book record still exists in the catalogue. Please retry deletion.";

    if (dbDeleteError.code === "23503") {
      return {
        success: false,
        partialCleanup: hasAssets,
        recoveryRecommendation:
          "Resolve any dependent database records referencing this book, then retry deletion.",
        error: `Cannot delete book: this record is referenced by other database records (foreign key constraint). ${assetsNote}`,
      };
    }
    if (dbDeleteError.code === "42501") {
      return {
        success: false,
        partialCleanup: hasAssets,
        recoveryRecommendation:
          "Verify your administrator permissions, then retry deletion.",
        error: `Permission denied: Administrator role required to delete book records in Row Level Security. ${assetsNote}`,
      };
    }
    return {
      success: false,
      partialCleanup: hasAssets,
      recoveryRecommendation:
        "Storage asset cleanup is idempotent and safe to retry. Please retry deletion to remove the remaining catalogue record once database access is restored.",
      error: `Database deletion failed: ${dbDeleteError.message}. ${assetsNote}`,
    };
  }

  return {
    success: true,
    deletedBookId: cleanId,
  };
}
