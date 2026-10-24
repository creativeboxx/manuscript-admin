/* eslint-disable @typescript-eslint/no-unused-vars */
import { isScopedBookStoragePath } from "../utils/storage";
import {
  resolveBookStorageAssets,
  executeBookDeletionCore,
  type BookDeletionTarget,
} from "../books/deletion";
import { STORAGE_BUCKETS } from "../utils/storage";
import type { SupabaseClient } from "@supabase/supabase-js";

async function runBookDeletionTests() {
  console.log("=== Running Book Deletion Unit & Security Tests ===");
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

  const validBookId = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";
  const foreignBookId = "99999999-9999-9999-9999-999999999999";

  // --------------------------------------------------------------------------
  // 1. Path Scoping & Traversal Security (isScopedBookStoragePath)
  // --------------------------------------------------------------------------
  const validEpubPath = `${validBookId}/manuscript-1729683920.epub`;
  const validCoverPath = `${validBookId}/cover-1729683920.jpg`;

  assert(
    isScopedBookStoragePath(validBookId, validEpubPath),
    "Valid scoped EPUB path within book UUID folder is accepted"
  );
  assert(
    isScopedBookStoragePath(validBookId, validCoverPath),
    "Valid scoped cover path within book UUID folder is accepted"
  );

  // Path traversal attempts
  assert(
    !isScopedBookStoragePath(validBookId, `../${validBookId}/manuscript.epub`),
    "Path traversal with parent directory (..) is strictly rejected"
  );
  assert(
    !isScopedBookStoragePath(validBookId, `/${validBookId}/manuscript.epub`),
    "Leading slash root path is strictly rejected"
  );
  assert(
    !isScopedBookStoragePath(validBookId, `${validBookId}\\manuscript.epub`),
    "Backslash path traversal attempt is strictly rejected"
  );
  assert(
    !isScopedBookStoragePath(validBookId, `${validBookId}/sub/folder/file.epub`),
    "Nested multi-level subfolder path is rejected (strict two-part folder/file)"
  );

  // Cross-book isolation: attempting to delete another book's file
  assert(
    !isScopedBookStoragePath(validBookId, `${foreignBookId}/manuscript.epub`),
    "Foreign book UUID path is strictly rejected from target book scope"
  );

  // Invalid book UUIDs
  assert(
    !isScopedBookStoragePath("not-a-uuid", "not-a-uuid/file.epub"),
    "Non-UUID book identifier is rejected"
  );
  assert(
    !isScopedBookStoragePath("../", "../file.epub"),
    "Directory traversal in book identifier itself is strictly rejected"
  );
  assert(
    !isScopedBookStoragePath("", validEpubPath),
    "Empty book identifier is rejected"
  );
  assert(
    !isScopedBookStoragePath(validBookId, ""),
    "Empty storage path is rejected"
  );

  // --------------------------------------------------------------------------
  // 2. resolveBookStorageAssets: Asset Resolution & Security Validation
  // --------------------------------------------------------------------------
  const dummySupabase = {
    storage: {
      from: (_bucket: string) => ({
        list: async (_folder: string) => ({ data: [], error: null }),
      }),
    },
  } as unknown as SupabaseClient;

  // Resolves legitimate assets
  const legitBook: BookDeletionTarget = {
    id: validBookId,
    title: "The Odyssey",
    epub_path: `${validBookId}/homer-odyssey.epub`,
    cover_path: `${validBookId}/odyssey-cover.jpg`,
  };
  const legitPlan = await resolveBookStorageAssets(dummySupabase, legitBook);
  assert(
    legitPlan.success &&
      legitPlan.assets?.length === 2 &&
      legitPlan.assets.some(
        (a) => a.bucket === STORAGE_BUCKETS.PUBLISHED_EPUBS && a.path === legitBook.epub_path
      ) &&
      legitPlan.assets.some(
        (a) => a.bucket === STORAGE_BUCKETS.BOOK_COVERS && a.path === legitBook.cover_path
      ),
    "resolveBookStorageAssets resolves both EPUB and cover assets into respective buckets"
  );

  // Handles book with no cover
  const noCoverBook: BookDeletionTarget = {
    id: validBookId,
    title: "Coverless Book",
    epub_path: `${validBookId}/book.epub`,
    cover_path: null,
  };
  const noCoverPlan = await resolveBookStorageAssets(dummySupabase, noCoverBook);
  assert(
    noCoverPlan.success &&
      noCoverPlan.assets?.length === 1 &&
      noCoverPlan.assets[0].bucket === STORAGE_BUCKETS.PUBLISHED_EPUBS,
    "Book with null cover resolves only EPUB asset without errors"
  );

  // Rejects out-of-scope or traversal paths stored in database
  const poisonedBook: BookDeletionTarget = {
    id: validBookId,
    title: "Poisoned Paths",
    epub_path: `../system/passwd`,
    cover_path: `${foreignBookId}/stolen-cover.jpg`,
  };
  const poisonedPlan = await resolveBookStorageAssets(dummySupabase, poisonedBook);
  assert(
    !poisonedPlan.success && poisonedPlan.error?.includes("Security violation") === true,
    "Malicious or out-of-scope storage paths in database are rejected with security violation"
  );

  // Ensures unrelated storage objects in other folders are never included
  const clientWithResiduals = {
    storage: {
      from: (bucket: string) => ({
        list: async (folder: string) => {
          if (folder === validBookId) {
            return {
              data: [
                { name: "extra-draft.epub" },
                { name: ".emptyFolderPlaceholder" }, // placeholder ignored
              ],
              error: null,
            };
          }
          return { data: [{ name: "unrelated.epub" }], error: null };
        },
      }),
    },
  } as unknown as SupabaseClient;

  const residualPlan = await resolveBookStorageAssets(clientWithResiduals, noCoverBook);
  assert(
    residualPlan.success &&
      residualPlan.assets?.some((a) => a.path === `${validBookId}/extra-draft.epub`) === true &&
      !residualPlan.assets?.some((a) => a.path.includes("unrelated")),
    "Residual folder listing adds book-scoped assets while strictly excluding unrelated objects"
  );

  // --------------------------------------------------------------------------
  // 3. executeBookDeletionCore: Deletion Scenarios & Failure Handling
  // --------------------------------------------------------------------------

  // Test: Missing or already-deleted book
  const missingBookClient = {
    from: (_table: string) => ({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: null, error: { message: "Row not found", code: "PGRST116" } }),
        }),
      }),
    }),
  } as unknown as SupabaseClient;

  const missingRes = await executeBookDeletionCore(missingBookClient, validBookId);
  assert(
    !missingRes.success &&
      missingRes.error?.includes("not found or already deleted") === true,
    "Missing or already-deleted book returns clear, actionable error"
  );

  // Test: Invalid book identifier format
  const invalidIdRes = await executeBookDeletionCore(dummySupabase, "not-a-uuid");
  assert(
    !invalidIdRes.success && invalidIdRes.error?.includes("Invalid book identifier") === true,
    "Invalid book identifier format is rejected immediately"
  );

  // Test: Initial storage cleanup failure aborts before database deletion without partialCleanup flag
  let dbDeleteCalledOnStorageFailure = false;
  const storageFailClient = {
    from: (_table: string) => ({
      select: () => ({
        eq: () => ({
          single: async () => ({
            data: {
              id: validBookId,
              title: "Test Book",
              epub_path: `${validBookId}/book.epub`,
              cover_path: null,
            },
            error: null,
          }),
        }),
      }),
      delete: () => {
        dbDeleteCalledOnStorageFailure = true;
        return {
          eq: async () => ({ error: null }),
        };
      },
    }),
    storage: {
      from: (_bucket: string) => ({
        list: async () => ({ data: [], error: null }),
        remove: async () => ({ data: null, error: { message: "Storage S3 service 503 unavailable" } }),
      }),
    },
  } as unknown as SupabaseClient;

  const storageFailRes = await executeBookDeletionCore(storageFailClient, validBookId);
  assert(
    !storageFailRes.success &&
      storageFailRes.partialCleanup === false &&
      storageFailRes.error?.includes("Failed to remove storage asset") === true &&
      storageFailRes.recoveryRecommendation?.includes("retry") === true &&
      !dbDeleteCalledOnStorageFailure,
    "Initial storage cleanup failure immediately aborts without database delete (partialCleanup: false)"
  );

  // Test: Partial storage cleanup returns partialCleanup: true, detailed count, and retry advice
  let partialDbDeleteCalled = false;
  const partialStorageFailClient = {
    from: (_table: string) => ({
      select: () => ({
        eq: () => ({
          single: async () => ({
            data: {
              id: validBookId,
              title: "Multi Asset Book",
              epub_path: `${validBookId}/manuscript.epub`,
              cover_path: `${validBookId}/cover.jpg`,
            },
            error: null,
          }),
        }),
      }),
      delete: () => {
        partialDbDeleteCalled = true;
        return {
          eq: async () => ({ error: null }),
        };
      },
    }),
    storage: {
      from: (bucket: string) => ({
        list: async () => ({ data: [], error: null }),
        remove: async (paths: string[]) => {
          if (bucket === STORAGE_BUCKETS.PUBLISHED_EPUBS) {
            // First asset succeeds
            return { data: paths, error: null };
          }
          // Second asset (cover) fails
          return { data: null, error: { message: "Storage S3 500 bucket lock error" } };
        },
      }),
    },
  } as unknown as SupabaseClient;

  const partialRes = await executeBookDeletionCore(partialStorageFailClient, validBookId);
  assert(
    !partialRes.success &&
      partialRes.partialCleanup === true &&
      partialRes.error?.includes("Partial cleanup occurred") === true &&
      partialRes.error?.includes("1 of 2") === true &&
      partialRes.recoveryRecommendation?.includes("safe to retry") === true &&
      !partialDbDeleteCalled,
    "Partial storage cleanup returns structured partialCleanup: true with asset count and retry advice"
  );

  // Test: Retrying deletion after partial failure is safe and idempotent when objects no longer exist
  let retryDbDeleteCalled = false;
  const retryStorageClient = {
    from: (_table: string) => ({
      select: () => ({
        eq: () => ({
          single: async () => ({
            data: {
              id: validBookId,
              title: "Multi Asset Book",
              epub_path: `${validBookId}/manuscript.epub`,
              cover_path: `${validBookId}/cover.jpg`,
            },
            error: null,
          }),
        }),
      }),
      delete: () => {
        retryDbDeleteCalled = true;
        return {
          eq: async () => ({ error: null }),
        };
      },
    }),
    storage: {
      from: (_bucket: string) => ({
        list: async () => ({ data: [], error: null }),
        remove: async (paths: string[]) => {
          // Idempotent: even if files are already gone, Supabase Storage returns { data: [], error: null }
          return { data: paths, error: null };
        },
      }),
    },
  } as unknown as SupabaseClient;

  const retryRes = await executeBookDeletionCore(retryStorageClient, validBookId);
  assert(
    retryRes.success === true &&
      retryRes.deletedBookId === validBookId &&
      retryDbDeleteCalled,
    "Retrying deletion after partial failure succeeds idempotently when storage objects are already absent"
  );

  // Test: Foreign key rejection on database delete (code 23503) after storage assets are purged
  const fkErrorClient = {
    from: (_table: string) => ({
      select: () => ({
        eq: () => ({
          single: async () => ({
            data: {
              id: validBookId,
              title: "Referenced Book",
              epub_path: `${validBookId}/book.epub`,
              cover_path: null,
            },
            error: null,
          }),
        }),
      }),
      delete: () => ({
        eq: async () => ({
          error: {
            message: "update or delete on table \"books\" violates foreign key constraint",
            code: "23503",
          },
        }),
      }),
    }),
    storage: {
      from: (_bucket: string) => ({
        list: async () => ({ data: [], error: null }),
        remove: async () => ({ data: [], error: null }),
      }),
    },
  } as unknown as SupabaseClient;

  const fkRes = await executeBookDeletionCore(fkErrorClient, validBookId);
  assert(
    !fkRes.success &&
      fkRes.partialCleanup === true &&
      fkRes.error?.includes("foreign key constraint") === true &&
      fkRes.error?.includes("still exists in the catalogue, but its storage assets may already have been removed") === true &&
      fkRes.recoveryRecommendation?.includes("dependent") === true,
    "Database foreign-key constraint violation (code 23503) returns distinct recovery and partialCleanup status"
  );

  // Test: RLS Permission Denied on database delete (code 42501) after storage assets are purged
  const permErrorClient = {
    from: (_table: string) => ({
      select: () => ({
        eq: () => ({
          single: async () => ({
            data: {
              id: validBookId,
              title: "Protected Book",
              epub_path: `${validBookId}/book.epub`,
              cover_path: null,
            },
            error: null,
          }),
        }),
      }),
      delete: () => ({
        eq: async () => ({
          error: {
            message: "permission denied for table books",
            code: "42501",
          },
        }),
      }),
    }),
    storage: {
      from: (_bucket: string) => ({
        list: async () => ({ data: [], error: null }),
        remove: async () => ({ data: [], error: null }),
      }),
    },
  } as unknown as SupabaseClient;

  const permRes = await executeBookDeletionCore(permErrorClient, validBookId);
  assert(
    !permRes.success &&
      permRes.partialCleanup === true &&
      permRes.error?.includes("Permission denied") === true &&
      permRes.error?.includes("still exists in the catalogue, but its storage assets may already have been removed") === true &&
      permRes.recoveryRecommendation?.includes("administrator") === true,
    "Database RLS permission denied error (code 42501) returns distinct recovery and partialCleanup status"
  );

  // Test: Generic database failure after storage assets purged returns distinct recovery message
  const dbCrashClient = {
    from: (_table: string) => ({
      select: () => ({
        eq: () => ({
          single: async () => ({
            data: {
              id: validBookId,
              title: "Book With Storage",
              epub_path: `${validBookId}/book.epub`,
              cover_path: `${validBookId}/cover.jpg`,
            },
            error: null,
          }),
        }),
      }),
      delete: () => ({
        eq: async () => ({
          error: {
            message: "Connection terminated unexpectedly",
            code: "08006",
          },
        }),
      }),
    }),
    storage: {
      from: (_bucket: string) => ({
        list: async () => ({ data: [], error: null }),
        remove: async () => ({ data: [], error: null }),
      }),
    },
  } as unknown as SupabaseClient;

  const dbCrashRes = await executeBookDeletionCore(dbCrashClient, validBookId);
  assert(
    !dbCrashRes.success &&
      dbCrashRes.partialCleanup === true &&
      dbCrashRes.error?.includes("Database deletion failed: Connection terminated unexpectedly") === true &&
      dbCrashRes.error?.includes("The book record still exists in the catalogue, but its storage assets may already have been removed. Please retry deletion.") === true &&
      dbCrashRes.recoveryRecommendation?.includes("idempotent and safe to retry") === true,
    "Generic database failure after storage purge returns distinct recovery message recommending retry"
  );

  // Test: Successful deletion workflow
  const deletedStoragePaths: string[] = [];
  let dbDeleteConfirmedId: string | null = null;

  const successClient = {
    from: (_table: string) => ({
      select: () => ({
        eq: () => ({
          single: async () => ({
            data: {
              id: validBookId,
              title: "Complete Book",
              epub_path: `${validBookId}/manuscript.epub`,
              cover_path: `${validBookId}/cover.jpg`,
            },
            error: null,
          }),
        }),
      }),
      delete: () => ({
        eq: async (_col: string, id: string) => {
          dbDeleteConfirmedId = id;
          return { error: null };
        },
      }),
    }),
    storage: {
      from: (_bucket: string) => ({
        list: async () => ({ data: [], error: null }),
        remove: async (paths: string[]) => {
          deletedStoragePaths.push(...paths);
          return { data: paths, error: null };
        },
      }),
    },
  } as unknown as SupabaseClient;

  const successRes = await executeBookDeletionCore(successClient, validBookId);
  assert(
    successRes.success === true &&
      successRes.deletedBookId === validBookId &&
      dbDeleteConfirmedId === validBookId &&
      deletedStoragePaths.includes(`${validBookId}/manuscript.epub`) &&
      deletedStoragePaths.includes(`${validBookId}/cover.jpg`),
    "Successful deletion cleans up all scoped assets, deletes database record, and returns deletedBookId"
  );

  // Test: Ensure unrelated objects are never passed to remove()
  assert(
    deletedStoragePaths.every((p) => p.startsWith(`${validBookId}/`)),
    "Ensures that only objects scoped to target book UUID are deleted (no broad/unrelated deletes)"
  );

  console.log(`\n=== Book Deletion Test Results: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) process.exit(1);
}

runBookDeletionTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
