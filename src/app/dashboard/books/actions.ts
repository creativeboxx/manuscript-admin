"use server";

import { revalidatePath } from "next/cache";
import { getAdminAuth } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { validateEpub } from "@/lib/validation/epub";
import { validateCoverImage } from "@/lib/validation/cover";
import {
  STORAGE_BUCKETS,
  buildBookStoragePath,
  createSignedAssetUrl,
  removeStorageAsset,
} from "@/lib/utils/storage";
import type {
  Book,
  BookWithGenre,
  BookFilterParams,
  BooksListResponse,
  BookStatusCounts,
  BookActionResponse,
  BookDetailResponse,
  BookFieldErrors,
  PublicationStatus,
} from "@/lib/types/book";

/**
 * Server-side verification of administrator authorization.
 */
async function verifyServerAdmin() {
  const auth = await getAdminAuth();
  if (!auth.isAdmin || !auth.user) {
    return {
      authorized: false,
      error: "Unauthorized: Administrator privileges required to manage books.",
    };
  }
  return { authorized: true, user: auth.user };
}

/**
 * Fetch total and status-specific book counts from Supabase.
 */
export async function getBookCountsAction(): Promise<{
  success: boolean;
  counts?: BookStatusCounts;
  error?: string;
}> {
  const authCheck = await verifyServerAdmin();
  if (!authCheck.authorized) {
    return { success: false, error: authCheck.error };
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("books")
      .select("publication_status");

    if (error) {
      console.error("[getBookCountsAction] Error fetching counts:", error.message);
      return { success: false, error: "Failed to retrieve book counts." };
    }

    const counts: BookStatusCounts = {
      total: data?.length ?? 0,
      published: 0,
      draft: 0,
      unpublished: 0,
    };

    if (data) {
      for (const row of data) {
        if (row.publication_status === "published") counts.published++;
        else if (row.publication_status === "draft") counts.draft++;
        else if (row.publication_status === "unpublished") counts.unpublished++;
      }
    }

    return { success: true, counts };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unexpected error";
    console.error("[getBookCountsAction] Exception:", msg);
    return { success: false, error: "An unexpected error occurred." };
  }
}

/**
 * Fetch real book records with optional filtering, search, sorting, and pagination.
 */
export async function getBooksAction(
  params: BookFilterParams = {}
): Promise<BooksListResponse> {
  const authCheck = await verifyServerAdmin();
  if (!authCheck.authorized) {
    return { success: false, error: authCheck.error };
  }

  try {
    const supabase = await createClient();

    // 1. Fetch counts first or in parallel
    const { data: statusRows, error: countsErr } = await supabase
      .from("books")
      .select("publication_status");

    const counts: BookStatusCounts = {
      total: statusRows?.length ?? 0,
      published: 0,
      draft: 0,
      unpublished: 0,
    };

    if (!countsErr && statusRows) {
      for (const row of statusRows) {
        if (row.publication_status === "published") counts.published++;
        else if (row.publication_status === "draft") counts.draft++;
        else if (row.publication_status === "unpublished") counts.unpublished++;
      }
    }

    // 2. Build filtered catalogue query
    let query = supabase
      .from("books")
      .select(
        "id, title, author_name, short_description, cover_path, epub_path, language, genre_id, publication_status, created_at, updated_at, published_at, genre:genres(id, name, slug)",
        { count: "exact" }
      );

    // Filter by genre
    if (params.genreId && params.genreId !== "all") {
      if (params.genreId === "unassigned") {
        query = query.is("genre_id", null);
      } else {
        query = query.eq("genre_id", params.genreId);
      }
    }

    // Filter by publication status
    if (params.status && params.status !== "all") {
      query = query.eq("publication_status", params.status);
    }

    // Search by title or author
    const search = (params.search || "").replace(/[,()"\\%]/g, " ").trim();
    if (search) {
      query = query.or(
        `title.ilike.%${search}%,author_name.ilike.%${search}%`
      );
    }

    // Sorting
    switch (params.sortBy) {
      case "recently_created":
        query = query.order("created_at", { ascending: false });
        break;
      case "title_asc":
        query = query.order("title", { ascending: true });
        break;
      case "title_desc":
        query = query.order("title", { ascending: false });
        break;
      case "recently_updated":
      default:
        query = query.order("updated_at", { ascending: false });
        break;
    }

    // Pagination
    const page = Math.max(1, params.page || 1);
    const pageSize = Math.min(50, Math.max(1, params.pageSize || 10));
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    query = query.range(from, to);

    const { data, count, error } = await query;

    if (error) {
      console.error("[getBooksAction] Supabase query error:", error.message);
      return {
        success: false,
        error: "Failed to load books catalogue from database.",
      };
    }

    type RawBookJoin = {
      id: string;
      title: string;
      author_name: string;
      short_description: string | null;
      cover_path: string | null;
      epub_path: string | null;
      language: string | null;
      genre_id: string | null;
      publication_status: "draft" | "published" | "unpublished";
      created_at: string;
      updated_at: string;
      published_at: string | null;
      genre:
        | { id: string; name: string; slug: string }
        | { id: string; name: string; slug: string }[]
        | null;
    };

    const formattedBooks: BookWithGenre[] = ((data as unknown as RawBookJoin[]) || []).map(
      (item) => ({
        id: item.id,
        title: item.title,
        author_name: item.author_name,
        short_description: item.short_description,
        cover_path: item.cover_path,
        epub_path: item.epub_path,
        language: item.language,
        genre_id: item.genre_id,
        publication_status: item.publication_status,
        created_at: item.created_at,
        updated_at: item.updated_at,
        published_at: item.published_at,
        genre: Array.isArray(item.genre) ? item.genre[0] ?? null : item.genre ?? null,
      })
    );

    return {
      success: true,
      data: formattedBooks,
      totalCount: count ?? 0,
      counts,
      page,
      pageSize,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error("[getBooksAction] Unexpected error:", msg);
    return {
      success: false,
      error: "An unexpected error occurred while querying the catalogue.",
    };
  }
}

/**
 * Fetch a single book record by ID with genre and short-lived signed URLs.
 */
export async function getBookByIdAction(bookId: string): Promise<BookDetailResponse> {
  const authCheck = await verifyServerAdmin();
  if (!authCheck.authorized) {
    return { success: false, error: authCheck.error };
  }

  const cleanId = (bookId || "").trim();
  if (!cleanId) {
    return { success: false, error: "Book identifier is required." };
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("books")
      .select(
        "id, title, author_name, short_description, cover_path, epub_path, language, genre_id, publication_status, created_at, updated_at, published_at, genre:genres(id, name, slug)"
      )
      .eq("id", cleanId)
      .single();

    if (error || !data) {
      console.error("[getBookByIdAction] Query error:", error?.message);
      return { success: false, error: "Book not found." };
    }

    type RawBookWithGenre = Book & {
      genre:
        | { id: string; name: string; slug: string }
        | { id: string; name: string; slug: string }[]
        | null;
    };
    const row = data as unknown as RawBookWithGenre;

    const bookWithGenre: BookWithGenre = {
      id: row.id,
      title: row.title,
      author_name: row.author_name,
      short_description: row.short_description,
      cover_path: row.cover_path,
      epub_path: row.epub_path,
      language: row.language,
      genre_id: row.genre_id,
      publication_status: row.publication_status,
      created_at: row.created_at,
      updated_at: row.updated_at,
      published_at: row.published_at,
      genre: Array.isArray(row.genre) ? row.genre[0] ?? null : row.genre ?? null,
    };

    let signedCoverUrl: string | null = null;
    if (bookWithGenre.cover_path) {
      const { url } = await createSignedAssetUrl(
        supabase,
        STORAGE_BUCKETS.BOOK_COVERS,
        bookWithGenre.cover_path,
        600 // 10 minutes
      );
      signedCoverUrl = url;
    }

    return {
      success: true,
      data: bookWithGenre,
      signedCoverUrl,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error("[getBookByIdAction] Exception:", msg);
    return { success: false, error: "Failed to retrieve book record." };
  }
}

/**
 * Creates a new book in the catalogue:
 * 1. Validates metadata & assets (EPUB & Cover)
 * 2. Uploads EPUB to private bucket `published-epubs`
 * 3. Uploads Cover to private bucket `book-covers`
 * 4. Inserts row into `public.books` as 'draft'
 * 5. Cleans up orphaned uploads if database insert fails
 */
export async function createBookAction(formData: FormData): Promise<BookActionResponse> {
  const authCheck = await verifyServerAdmin();
  if (!authCheck.authorized) {
    return { success: false, error: authCheck.error };
  }

  const fieldErrors: BookFieldErrors = {};

  // Extract metadata
  const title = (formData.get("title") as string || "").trim();
  const author_name = (formData.get("author_name") as string || "").trim();
  const short_description = (formData.get("short_description") as string || "").trim() || null;
  const genre_id = (formData.get("genre_id") as string || "").trim() || null;
  const language = (formData.get("language") as string || "").trim() || "en";

  // Validate metadata fields
  if (!title) {
    fieldErrors.title = "Book title is required.";
  } else if (title.length > 255) {
    fieldErrors.title = "Book title cannot exceed 255 characters.";
  }

  if (!author_name) {
    fieldErrors.author_name = "Author name is required.";
  } else if (author_name.length > 255) {
    fieldErrors.author_name = "Author name cannot exceed 255 characters.";
  }

  if (short_description && short_description.length > 2000) {
    fieldErrors.short_description = "Synopsis / description cannot exceed 2000 characters.";
  }

  if (!language) {
    fieldErrors.language = "Language code is required (e.g. en).";
  } else if (language.length > 10) {
    fieldErrors.language = "Language code must be 10 characters or fewer.";
  }

  // Extract files
  const epubFile = formData.get("epub") as File | null;
  const coverFile = formData.get("cover") as File | null;

  if (!epubFile || epubFile.size === 0) {
    fieldErrors.epub = "An EPUB manuscript file is required.";
  }

  // If initial metadata errors, bail out before processing files
  if (Object.keys(fieldErrors).length > 0) {
    return { success: false, fieldErrors };
  }

  // Read and validate EPUB
  let epubBuffer: Buffer;
  try {
    const arrayBuffer = await epubFile!.arrayBuffer();
    epubBuffer = Buffer.from(arrayBuffer);
  } catch {
    return {
      success: false,
      fieldErrors: { epub: "Failed to read EPUB file from upload stream." },
    };
  }

  const epubValidation = await validateEpub(epubBuffer, epubFile!.name);
  if (!epubValidation.valid) {
    return {
      success: false,
      fieldErrors: { epub: epubValidation.error || "Invalid EPUB file." },
    };
  }

  // Read and validate Cover (if provided)
  let coverBuffer: Buffer | null = null;
  let coverFormatMime = "image/jpeg";
  if (coverFile && coverFile.size > 0) {
    try {
      const arrayBuffer = await coverFile.arrayBuffer();
      coverBuffer = Buffer.from(arrayBuffer);
    } catch {
      return {
        success: false,
        fieldErrors: { cover: "Failed to read cover image file from upload stream." },
      };
    }

    const coverValidation = validateCoverImage(coverBuffer, coverFile.name);
    if (!coverValidation.valid) {
      return {
        success: false,
        fieldErrors: { cover: coverValidation.error || "Invalid cover image file." },
      };
    }
    if (coverValidation.mimeType) {
      coverFormatMime = coverValidation.mimeType;
    }
  }

  const supabase = await createClient();
  const bookId = crypto.randomUUID();

  // Storage paths
  const epubStoragePath = buildBookStoragePath(bookId, "epub", epubFile!.name);
  let coverStoragePath: string | null = null;
  if (coverBuffer && coverFile) {
    coverStoragePath = buildBookStoragePath(bookId, "cover", coverFile.name);
  }

  // Upload tracking for rollback
  let uploadedEpubPath: string | null = null;
  let uploadedCoverPath: string | null = null;

  try {
    // 1. Upload EPUB to published-epubs
    const { error: epubUploadError } = await supabase.storage
      .from(STORAGE_BUCKETS.PUBLISHED_EPUBS)
      .upload(epubStoragePath, epubBuffer, {
        contentType: "application/epub+zip",
        upsert: false,
      });

    if (epubUploadError) {
      console.error("[createBookAction] EPUB upload failed:", epubUploadError.message);
      return {
        success: false,
        error: `EPUB Storage Upload Failed: ${epubUploadError.message}. Verify Supabase Storage RLS policies for bucket "${STORAGE_BUCKETS.PUBLISHED_EPUBS}".`,
      };
    }
    uploadedEpubPath = epubStoragePath;

    // 2. Upload Cover to book-covers (if provided)
    if (coverBuffer && coverStoragePath) {
      const { error: coverUploadError } = await supabase.storage
        .from(STORAGE_BUCKETS.BOOK_COVERS)
        .upload(coverStoragePath, coverBuffer, {
          contentType: coverFormatMime,
          upsert: false,
        });

      if (coverUploadError) {
        console.error("[createBookAction] Cover upload failed:", coverUploadError.message);
        // Cleanup already uploaded EPUB
        await removeStorageAsset(supabase, STORAGE_BUCKETS.PUBLISHED_EPUBS, uploadedEpubPath);
        return {
          success: false,
          error: `Cover Image Upload Failed: ${coverUploadError.message}. Verify Supabase Storage RLS policies for bucket "${STORAGE_BUCKETS.BOOK_COVERS}".`,
        };
      }
      uploadedCoverPath = coverStoragePath;
    }

    // 3. Insert record into public.books
    const { data: inserted, error: insertError } = await supabase
      .from("books")
      .insert({
        id: bookId,
        title,
        author_name,
        short_description,
        genre_id,
        language: language.toLowerCase(),
        epub_path: epubStoragePath,
        cover_path: coverStoragePath,
        publication_status: "draft",
        published_at: null,
      })
      .select(
        "id, title, author_name, short_description, cover_path, epub_path, language, genre_id, publication_status, created_at, updated_at, published_at, genre:genres(id, name, slug)"
      )
      .single();

    if (insertError) {
      console.error("[createBookAction] Database insert failed:", insertError.message);

      // Rollback newly uploaded storage files
      if (uploadedEpubPath) {
        await removeStorageAsset(supabase, STORAGE_BUCKETS.PUBLISHED_EPUBS, uploadedEpubPath);
      }
      if (uploadedCoverPath) {
        await removeStorageAsset(supabase, STORAGE_BUCKETS.BOOK_COVERS, uploadedCoverPath);
      }

      if (insertError.code === "42501") {
        return {
          success: false,
          error: "Permission denied: Database RLS rejected book record creation.",
        };
      }
      return {
        success: false,
        error: `Database insertion failed: ${insertError.message}. Uploaded assets have been safely cleaned up.`,
      };
    }

    type RawJoined = Book & {
      genre:
        | { id: string; name: string; slug: string }
        | { id: string; name: string; slug: string }[]
        | null;
    };
    const row = inserted as unknown as RawJoined;

    const formattedBook: BookWithGenre = {
      id: row.id,
      title: row.title,
      author_name: row.author_name,
      short_description: row.short_description,
      cover_path: row.cover_path,
      epub_path: row.epub_path,
      language: row.language,
      genre_id: row.genre_id,
      publication_status: row.publication_status,
      created_at: row.created_at,
      updated_at: row.updated_at,
      published_at: row.published_at,
      genre: Array.isArray(row.genre) ? row.genre[0] ?? null : row.genre ?? null,
    };

    revalidatePath("/dashboard/books");
    revalidatePath("/dashboard");

    return {
      success: true,
      data: formattedBook,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error("[createBookAction] Unexpected exception:", msg);

    // Emergency cleanup
    if (uploadedEpubPath) {
      await removeStorageAsset(supabase, STORAGE_BUCKETS.PUBLISHED_EPUBS, uploadedEpubPath);
    }
    if (uploadedCoverPath) {
      await removeStorageAsset(supabase, STORAGE_BUCKETS.BOOK_COVERS, uploadedCoverPath);
    }

    return {
      success: false,
      error: `An unexpected error occurred during book creation: ${msg}. Cleaned up pending assets.`,
    };
  }
}

/**
 * Updates textual metadata of an existing book.
 * Preserves existing asset paths and publication state.
 */
export async function updateBookMetadataAction(
  bookId: string,
  values: {
    title: string;
    author_name: string;
    short_description?: string | null;
    genre_id?: string | null;
    language?: string;
  }
): Promise<BookActionResponse> {
  const authCheck = await verifyServerAdmin();
  if (!authCheck.authorized) {
    return { success: false, error: authCheck.error };
  }

  const cleanId = (bookId || "").trim();
  if (!cleanId) {
    return { success: false, error: "Missing book identifier." };
  }

  const title = (values.title || "").trim();
  const author_name = (values.author_name || "").trim();
  const short_description = (values.short_description || "").trim() || null;
  const genre_id = (values.genre_id || "").trim() || null;
  const language = (values.language || "en").trim().toLowerCase();

  const fieldErrors: BookFieldErrors = {};

  if (!title) {
    fieldErrors.title = "Book title is required.";
  } else if (title.length > 255) {
    fieldErrors.title = "Book title cannot exceed 255 characters.";
  }

  if (!author_name) {
    fieldErrors.author_name = "Author name is required.";
  } else if (author_name.length > 255) {
    fieldErrors.author_name = "Author name cannot exceed 255 characters.";
  }

  if (short_description && short_description.length > 2000) {
    fieldErrors.short_description = "Synopsis / description cannot exceed 2000 characters.";
  }

  if (!language) {
    fieldErrors.language = "Language code is required.";
  } else if (language.length > 10) {
    fieldErrors.language = "Language code must be 10 characters or fewer.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { success: false, fieldErrors };
  }

  try {
    const supabase = await createClient();
    const { data: updated, error: updateError } = await supabase
      .from("books")
      .update({
        title,
        author_name,
        short_description,
        genre_id,
        language,
        updated_at: new Date().toISOString(),
      })
      .eq("id", cleanId)
      .select(
        "id, title, author_name, short_description, cover_path, epub_path, language, genre_id, publication_status, created_at, updated_at, published_at, genre:genres(id, name, slug)"
      )
      .single();

    if (updateError || !updated) {
      console.error("[updateBookMetadataAction] Update error:", updateError?.message);
      return {
        success: false,
        error: updateError?.message || "Failed to update book metadata in database.",
      };
    }

    type RawJoined = Book & {
      genre:
        | { id: string; name: string; slug: string }
        | { id: string; name: string; slug: string }[]
        | null;
    };
    const row = updated as unknown as RawJoined;

    const formattedBook: BookWithGenre = {
      id: row.id,
      title: row.title,
      author_name: row.author_name,
      short_description: row.short_description,
      cover_path: row.cover_path,
      epub_path: row.epub_path,
      language: row.language,
      genre_id: row.genre_id,
      publication_status: row.publication_status,
      created_at: row.created_at,
      updated_at: row.updated_at,
      published_at: row.published_at,
      genre: Array.isArray(row.genre) ? row.genre[0] ?? null : row.genre ?? null,
    };

    revalidatePath("/dashboard/books");
    revalidatePath(`/dashboard/books/${cleanId}`);

    return { success: true, data: formattedBook };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error("[updateBookMetadataAction] Exception:", msg);
    return { success: false, error: "Failed to update book record." };
  }
}

/**
 * Replaces the cover image of an existing book.
 * - Uploads new asset first
 * - Updates database path
 * - Safely removes previous cover asset after database update succeeds
 */
export async function replaceBookCoverAction(
  bookId: string,
  formData: FormData
): Promise<BookActionResponse> {
  const authCheck = await verifyServerAdmin();
  if (!authCheck.authorized) {
    return { success: false, error: authCheck.error };
  }

  const cleanId = (bookId || "").trim();
  if (!cleanId) return { success: false, error: "Missing book identifier." };

  const coverFile = formData.get("cover") as File | null;
  if (!coverFile || coverFile.size === 0) {
    return { success: false, fieldErrors: { cover: "Please select a replacement cover image." } };
  }

  let coverBuffer: Buffer;
  try {
    const arrayBuffer = await coverFile.arrayBuffer();
    coverBuffer = Buffer.from(arrayBuffer);
  } catch {
    return { success: false, fieldErrors: { cover: "Failed to read cover image file." } };
  }

  const validation = validateCoverImage(coverBuffer, coverFile.name);
  if (!validation.valid) {
    return { success: false, fieldErrors: { cover: validation.error || "Invalid cover image." } };
  }

  const supabase = await createClient();

  // 1. Fetch current book to get old cover path
  const { data: currentBook, error: fetchErr } = await supabase
    .from("books")
    .select("id, cover_path")
    .eq("id", cleanId)
    .single();

  if (fetchErr || !currentBook) {
    return { success: false, error: "Book not found." };
  }

  const oldCoverPath = currentBook.cover_path;
  const newCoverPath = buildBookStoragePath(cleanId, "cover", coverFile.name);

  // 2. Upload new cover asset FIRST
  const { error: uploadError } = await supabase.storage
    .from(STORAGE_BUCKETS.BOOK_COVERS)
    .upload(newCoverPath, coverBuffer, {
      contentType: validation.mimeType || "image/jpeg",
      upsert: true,
    });

  if (uploadError) {
    console.error("[replaceBookCoverAction] Cover upload failed:", uploadError.message);
    return { success: false, error: `Failed to upload new cover: ${uploadError.message}` };
  }

  // 3. Update database record
  const { data: updated, error: updateError } = await supabase
    .from("books")
    .update({
      cover_path: newCoverPath,
      updated_at: new Date().toISOString(),
    })
    .eq("id", cleanId)
    .select(
      "id, title, author_name, short_description, cover_path, epub_path, language, genre_id, publication_status, created_at, updated_at, published_at, genre:genres(id, name, slug)"
    )
    .single();

  if (updateError || !updated) {
    // DB update failed, delete the newly uploaded file to avoid orphan
    await removeStorageAsset(supabase, STORAGE_BUCKETS.BOOK_COVERS, newCoverPath);
    return { success: false, error: "Failed to update book record with new cover path." };
  }

  // 4. Safely delete old asset only AFTER database update succeeded
  if (oldCoverPath && oldCoverPath !== newCoverPath) {
    await removeStorageAsset(supabase, STORAGE_BUCKETS.BOOK_COVERS, oldCoverPath);
  }

  // Generate new signed URL for immediate preview
  const { url: signedCoverUrl } = await createSignedAssetUrl(
    supabase,
    STORAGE_BUCKETS.BOOK_COVERS,
    newCoverPath,
    600
  );

  revalidatePath("/dashboard/books");
  revalidatePath(`/dashboard/books/${cleanId}`);

  return {
    success: true,
    data: updated as unknown as BookWithGenre,
    signedCoverUrl,
  };
}

/**
 * Replaces the EPUB manuscript of an existing book.
 * - Uploads new asset first
 * - Updates database path
 * - Safely removes previous EPUB asset after database update succeeds
 */
export async function replaceBookEpubAction(
  bookId: string,
  formData: FormData
): Promise<BookActionResponse> {
  const authCheck = await verifyServerAdmin();
  if (!authCheck.authorized) {
    return { success: false, error: authCheck.error };
  }

  const cleanId = (bookId || "").trim();
  if (!cleanId) return { success: false, error: "Missing book identifier." };

  const epubFile = formData.get("epub") as File | null;
  if (!epubFile || epubFile.size === 0) {
    return { success: false, fieldErrors: { epub: "Please select a replacement EPUB file." } };
  }

  let epubBuffer: Buffer;
  try {
    const arrayBuffer = await epubFile.arrayBuffer();
    epubBuffer = Buffer.from(arrayBuffer);
  } catch {
    return { success: false, fieldErrors: { epub: "Failed to read EPUB file stream." } };
  }

  const validation = await validateEpub(epubBuffer, epubFile.name);
  if (!validation.valid) {
    return { success: false, fieldErrors: { epub: validation.error || "Invalid EPUB file." } };
  }

  const supabase = await createClient();

  // 1. Fetch current book to get old epub path
  const { data: currentBook, error: fetchErr } = await supabase
    .from("books")
    .select("id, epub_path")
    .eq("id", cleanId)
    .single();

  if (fetchErr || !currentBook) {
    return { success: false, error: "Book not found." };
  }

  const oldEpubPath = currentBook.epub_path;
  const newEpubPath = buildBookStoragePath(cleanId, "epub", epubFile.name);

  // 2. Upload new EPUB asset FIRST
  const { error: uploadError } = await supabase.storage
    .from(STORAGE_BUCKETS.PUBLISHED_EPUBS)
    .upload(newEpubPath, epubBuffer, {
      contentType: "application/epub+zip",
      upsert: true,
    });

  if (uploadError) {
    console.error("[replaceBookEpubAction] EPUB upload failed:", uploadError.message);
    return { success: false, error: `Failed to upload new EPUB: ${uploadError.message}` };
  }

  // 3. Update database record
  const { data: updated, error: updateError } = await supabase
    .from("books")
    .update({
      epub_path: newEpubPath,
      updated_at: new Date().toISOString(),
    })
    .eq("id", cleanId)
    .select(
      "id, title, author_name, short_description, cover_path, epub_path, language, genre_id, publication_status, created_at, updated_at, published_at, genre:genres(id, name, slug)"
    )
    .single();

  if (updateError || !updated) {
    // DB update failed, delete the newly uploaded file to avoid orphan
    await removeStorageAsset(supabase, STORAGE_BUCKETS.PUBLISHED_EPUBS, newEpubPath);
    return { success: false, error: "Failed to update book record with new EPUB path." };
  }

  // 4. Safely delete old asset only AFTER database update succeeded
  if (oldEpubPath && oldEpubPath !== newEpubPath) {
    await removeStorageAsset(supabase, STORAGE_BUCKETS.PUBLISHED_EPUBS, oldEpubPath);
  }

  revalidatePath("/dashboard/books");
  revalidatePath(`/dashboard/books/${cleanId}`);

  return {
    success: true,
    data: updated as unknown as BookWithGenre,
  };
}

/**
 * Changes the publication status of a book (draft | published | unpublished).
 * Enforces business rules:
 * - Publishing strictly requires a non-empty epub_path
 * - Sets published_at when transitioning to 'published'
 * - Preserves historical published_at timestamp when unpublishing
 * - Clears published_at when reverting to 'draft'
 */
export async function updatePublicationStatusAction(
  bookId: string,
  newStatus: PublicationStatus
): Promise<BookActionResponse> {
  const authCheck = await verifyServerAdmin();
  if (!authCheck.authorized) {
    return { success: false, error: authCheck.error };
  }

  const cleanId = (bookId || "").trim();
  if (!cleanId) return { success: false, error: "Missing book identifier." };

  if (!["draft", "published", "unpublished"].includes(newStatus)) {
    return { success: false, error: `Invalid publication status "${newStatus}".` };
  }

  try {
    const supabase = await createClient();

    // 1. Fetch current book record to verify constraints
    const { data: book, error: fetchErr } = await supabase
      .from("books")
      .select("id, title, epub_path, publication_status, published_at")
      .eq("id", cleanId)
      .single();

    if (fetchErr || !book) {
      return { success: false, error: "Book not found." };
    }

    // 2. Validate publishing requirements
    if (newStatus === "published") {
      if (!book.epub_path || book.epub_path.trim() === "") {
        return {
          success: false,
          error: "Cannot publish book: A valid EPUB manuscript must be uploaded before publishing.",
        };
      }
    }

    // 3. Determine published_at value
    let targetPublishedAt = book.published_at;
    const nowIso = new Date().toISOString();

    if (newStatus === "published") {
      // Set to now if publishing for the first time or re-publishing
      targetPublishedAt = targetPublishedAt || nowIso;
    } else if (newStatus === "draft") {
      // Reverting to draft clears publication timestamp
      targetPublishedAt = null;
    }
    // If 'unpublished', preserve targetPublishedAt for historical audit

    // 4. Update status
    const { data: updated, error: updateError } = await supabase
      .from("books")
      .update({
        publication_status: newStatus,
        published_at: targetPublishedAt,
        updated_at: nowIso,
      })
      .eq("id", cleanId)
      .select(
        "id, title, author_name, short_description, cover_path, epub_path, language, genre_id, publication_status, created_at, updated_at, published_at, genre:genres(id, name, slug)"
      )
      .single();

    if (updateError || !updated) {
      console.error("[updatePublicationStatusAction] Status update failed:", updateError?.message);
      return { success: false, error: "Failed to update publication status in database." };
    }

    type RawJoined = Book & {
      genre:
        | { id: string; name: string; slug: string }
        | { id: string; name: string; slug: string }[]
        | null;
    };
    const row = updated as unknown as RawJoined;

    const formattedBook: BookWithGenre = {
      id: row.id,
      title: row.title,
      author_name: row.author_name,
      short_description: row.short_description,
      cover_path: row.cover_path,
      epub_path: row.epub_path,
      language: row.language,
      genre_id: row.genre_id,
      publication_status: row.publication_status,
      created_at: row.created_at,
      updated_at: row.updated_at,
      published_at: row.published_at,
      genre: Array.isArray(row.genre) ? row.genre[0] ?? null : row.genre ?? null,
    };

    revalidatePath("/dashboard/books");
    revalidatePath(`/dashboard/books/${cleanId}`);
    revalidatePath("/dashboard");

    return { success: true, data: formattedBook };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error("[updatePublicationStatusAction] Exception:", msg);
    return { success: false, error: "Unexpected error updating publication status." };
  }
}

/**
 * Generates a short-lived signed URL for downloading the private EPUB manuscript.
 * Restricted strictly to verified administrators.
 */
export async function getSignedEpubDownloadUrlAction(
  bookId: string
): Promise<{ success: boolean; url?: string; error?: string }> {
  const authCheck = await verifyServerAdmin();
  if (!authCheck.authorized) {
    return { success: false, error: authCheck.error };
  }

  const cleanId = (bookId || "").trim();
  if (!cleanId) return { success: false, error: "Missing book identifier." };

  try {
    const supabase = await createClient();
    const { data: book, error: fetchErr } = await supabase
      .from("books")
      .select("id, epub_path, title")
      .eq("id", cleanId)
      .single();

    if (fetchErr || !book || !book.epub_path) {
      return { success: false, error: "EPUB manuscript asset not found for this book." };
    }

    const { url, error } = await createSignedAssetUrl(
      supabase,
      STORAGE_BUCKETS.PUBLISHED_EPUBS,
      book.epub_path,
      120 // 2 minutes short-lived URL
    );

    if (error || !url) {
      return { success: false, error: error || "Failed to generate signed download link." };
    }

    return { success: true, url };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    return { success: false, error: msg };
  }
}

/**
 * Generates a short-lived signed URL for previewing the private cover image.
 */
export async function getSignedCoverUrlAction(
  coverPath: string
): Promise<{ success: boolean; url?: string; error?: string }> {
  const authCheck = await verifyServerAdmin();
  if (!authCheck.authorized) {
    return { success: false, error: authCheck.error };
  }

  if (!coverPath) return { success: false, error: "No cover path provided." };

  try {
    const supabase = await createClient();
    const { url, error } = await createSignedAssetUrl(
      supabase,
      STORAGE_BUCKETS.BOOK_COVERS,
      coverPath,
      600 // 10 minutes
    );

    if (error || !url) {
      return { success: false, error: error || "Failed to generate signed cover link." };
    }

    return { success: true, url };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    return { success: false, error: msg };
  }
}
