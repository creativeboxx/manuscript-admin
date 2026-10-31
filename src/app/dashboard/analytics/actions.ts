"use server";

import { createClient } from "@/lib/supabase/server";
import { getAdminAuth } from "@/lib/auth/admin";
import {
  isValidBookId,
  resolveAnalyticsTimeframe,
  mapAnalyticsRpcError,
} from "@/lib/validation/analyticsValidation";
import type {
  AnalyticsTimeframe,
  AuthorBookAnalytics,
  AnalyticsDataResponse,
  AnalyticsBooksListResponse,
  AnalyticsBookOption,
} from "@/lib/types/analytics";

/**
 * Retrieves the published books accessible to the current authenticated user.
 * - Administrators can view analytics for all published books.
 * - Authors can view analytics strictly for published books where author_id = auth.uid().
 */
export async function getEligibleBooksForAnalyticsAction(): Promise<AnalyticsBooksListResponse> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return {
        success: false,
        books: [],
        isAdmin: false,
        error: "Authentication required to access analytics.",
      };
    }

    const auth = await getAdminAuth();
    const isAdmin = auth.isAdmin;

    let query = supabase
      .from("books")
      .select("id, title, author_name, cover_path, publication_status, author_id")
      .eq("publication_status", "published")
      .order("title", { ascending: true });

    // Authors see strictly their own published books
    if (!isAdmin) {
      query = query.eq("author_id", user.id);
    }

    const { data: books, error: booksError } = await query;

    if (booksError) {
      console.error("[getEligibleBooksForAnalyticsAction] Query failed:", booksError.message);
      return {
        success: false,
        books: [],
        isAdmin,
        error: "Failed to retrieve published catalogue books.",
      };
    }

    const mappedBooks: AnalyticsBookOption[] = (books || []).map((b) => ({
      id: b.id,
      title: b.title,
      author_name: b.author_name,
      cover_path: b.cover_path,
      publication_status: b.publication_status,
      author_id: b.author_id,
    }));

    return {
      success: true,
      books: mappedBooks,
      isAdmin,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unexpected retrieval error";
    console.error("[getEligibleBooksForAnalyticsAction] Exception:", msg);
    return {
      success: false,
      books: [],
      isAdmin: false,
      error: msg,
    };
  }
}

/**
 * Fetches real reader telemetry analytics for a specific published book via database RPC.
 * Database RPC public.get_author_book_analytics enforces:
 * - Publication status check (published only)
 * - Author ownership check (author_id = auth.uid() OR trusted admin claim)
 * - Zero exposure of raw reader/installation identifiers
 */
export async function getAuthorBookAnalyticsAction(
  bookId: string,
  timeframe: AnalyticsTimeframe = "30d"
): Promise<AnalyticsDataResponse> {
  if (!isValidBookId(bookId)) {
    return {
      success: false,
      error: "Invalid book identifier format.",
      errorCode: "INVALID_PARAM",
    };
  }

  const cleanBookId = bookId.trim();
  const selectedTimeframe = resolveAnalyticsTimeframe(timeframe);

  try {
    const supabase = await createClient();

    // Call database RPC directly using the session's authenticated client
    const { data: rawRpcData, error: rpcError } = await supabase.rpc(
      "get_author_book_analytics",
      {
        p_book_id: cleanBookId,
        p_timeframe: selectedTimeframe,
      }
    );

    if (rpcError) {
      console.error("[getAuthorBookAnalyticsAction] RPC execution error:", rpcError.message);
      const mapped = mapAnalyticsRpcError(rpcError);
      return {
        success: false,
        error: mapped.error,
        errorCode: mapped.errorCode,
      };
    }

    if (!rawRpcData || typeof rawRpcData !== "object") {
      return {
        success: false,
        error: "Empty or malformed analytics payload returned by the database.",
        errorCode: "MALFORMED_RESPONSE",
      };
    }

    // Cast and validate exact RPC shape
    const rpc = rawRpcData as Record<string, unknown>;

    const progress = (rpc.progressDistribution as Record<string, unknown>) || {};
    const ratings = (rpc.ratingBreakdown as Record<string, unknown>) || {};
    const trends = Array.isArray(rpc.trendPoints) ? rpc.trendPoints : [];

    const validatedAnalytics: AuthorBookAnalytics = {
      bookId: String(rpc.bookId || cleanBookId),
      timeframe: (rpc.timeframe as AnalyticsTimeframe) || selectedTimeframe,
      totalDownloads: Number(rpc.totalDownloads) || 0,
      uniqueReaders: Number(rpc.uniqueReaders) || 0,
      readingStarts: Number(rpc.readingStarts) || 0,
      completionRatePercent: Number(rpc.completionRatePercent) || 0,
      progressDistribution: {
        "0-25%": Number(progress["0-25%"]) || 0,
        "26-50%": Number(progress["26-50%"]) || 0,
        "51-75%": Number(progress["51-75%"]) || 0,
        "76-100%": Number(progress["76-100%"]) || 0,
      },
      ratingBreakdown: {
        averageRating: Number(ratings.averageRating) || 0,
        totalReviews: Number(ratings.totalReviews) || 0,
        fiveStarCount: Number(ratings.fiveStarCount) || 0,
        fourStarCount: Number(ratings.fourStarCount) || 0,
        threeStarCount: Number(ratings.threeStarCount) || 0,
        twoStarCount: Number(ratings.twoStarCount) || 0,
        oneStarCount: Number(ratings.oneStarCount) || 0,
      },
      trendPoints: trends.map((tp: unknown) => {
        const item = (tp as Record<string, unknown>) || {};
        return {
          label: String(item.label || ""),
          timestampEpochMs: Number(item.timestampEpochMs) || 0,
          readersCount: Number(item.readersCount) || 0,
          downloadsCount: Number(item.downloadsCount) || 0,
          startsCount: Number(item.startsCount) || 0,
        };
      }),
      hasRecordedActivity: Boolean(rpc.hasRecordedActivity),
    };

    return {
      success: true,
      data: validatedAnalytics,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unexpected analytics retrieval error";
    console.error("[getAuthorBookAnalyticsAction] Exception:", msg);
    return {
      success: false,
      error: msg,
      errorCode: "UNEXPECTED_ERROR",
    };
  }
}

