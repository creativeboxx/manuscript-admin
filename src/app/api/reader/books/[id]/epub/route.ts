import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { STORAGE_BUCKETS, createSignedAssetUrl } from "@/lib/utils/storage";

export const dynamic = "force-dynamic";

/**
 * Secure Reader EPUB Delivery Endpoint.
 *
 * Rules:
 * - Only books with publication_status === 'published' are eligible.
 * - Anonymous or unverified requests cannot access draft or unpublished books.
 * - Generates an ephemeral (60-second) signed URL to the private `published-epubs` bucket.
 * - Prevents public or perpetual exposure of private storage assets.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: bookId } = await context.params;

    if (!bookId) {
      return NextResponse.json(
        { error: "Book identifier is required." },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    // 1. Query book and strictly require publication_status = 'published'
    const { data: book, error: dbError } = await supabase
      .from("books")
      .select("id, title, epub_path, publication_status")
      .eq("id", bookId)
      .eq("publication_status", "published")
      .single();

    if (dbError || !book) {
      return NextResponse.json(
        {
          error:
            "Book not found or is not currently published for reader access.",
        },
        { status: 404 }
      );
    }

    if (!book.epub_path) {
      return NextResponse.json(
        { error: "This publication does not have an EPUB manuscript file." },
        { status: 404 }
      );
    }

    // 2. Generate a 60-second short-lived signed URL from private published-epubs bucket
    const { url: signedUrl, error: signError } = await createSignedAssetUrl(
      supabase,
      STORAGE_BUCKETS.PUBLISHED_EPUBS,
      book.epub_path,
      60 // 60 seconds ephemeral access
    );

    if (signError || !signedUrl) {
      console.error(
        `[Reader API] Failed to sign URL for book ${bookId}:`,
        signError
      );
      return NextResponse.json(
        { error: "Failed to generate secure reader access token." },
        { status: 500 }
      );
    }

    // Check if client requested JSON payload or direct redirect
    const acceptHeader = request.headers.get("accept") || "";
    if (acceptHeader.includes("application/json")) {
      return NextResponse.json({
        success: true,
        bookId: book.id,
        title: book.title,
        downloadUrl: signedUrl,
        expiresInSeconds: 60,
      });
    }

    // Temporary redirect directly to the signed URL
    return NextResponse.redirect(signedUrl, { status: 307 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Internal server error";
    console.error("[Reader API] Exception:", msg);
    return NextResponse.json(
      { error: "An unexpected error occurred while processing reader delivery." },
      { status: 500 }
    );
  }
}
