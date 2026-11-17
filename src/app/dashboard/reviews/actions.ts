"use server";

import { createClient } from "@/lib/supabase/server";
import { getAdminAuth } from "@/lib/auth/admin";
import type {
  Review,
  ReviewFilterParams,
  ReviewsListResponse,
  ReviewsSummaryStats,
} from "@/lib/types/review";

/**
 * Server-side helper ensuring only verified administrators can invoke review actions.
 */
async function verifyServerAdmin() {
  const auth = await getAdminAuth();
  if (!auth.isAdmin || !auth.user) {
    return {
      authorized: false,
      error: "Unauthorized: Administrator privileges required to inspect reviews.",
    };
  }
  return { authorized: true, user: auth.user };
}

/**
 * Fetches reviews with book information, filtering, and summary statistics.
 * Strictly read-only to support admin inspection and moderation.
 */
export async function getReviewsAction(
  params: ReviewFilterParams = {}
): Promise<ReviewsListResponse> {
  const authCheck = await verifyServerAdmin();
  if (!authCheck.authorized) {
    return { success: false, error: authCheck.error };
  }

  try {
    const supabase = await createClient();

    let query = supabase
      .from("reviews")
      .select(
        "id, book_id, user_id, rating, review_text, created_at, updated_at, book:books(id, title, author_name, cover_path, publication_status)",
        { count: "exact" }
      )
      .order("created_at", { ascending: false });

    if (params.rating && params.rating !== "all") {
      query = query.eq("rating", params.rating);
    }

    const { data, count, error } = await query;

    if (error) {
      // Graceful error handling if table is not yet provisioned
      if (error.code === "42P01" || error.message.includes("does not exist")) {
        return {
          success: false,
          error: "Table public.reviews is not yet provisioned in this environment. Please execute the Production Reviews and Ratings migration.",
        };
      }
      console.error("[getReviewsAction] Database query failed:", error.message);
      return { success: false, error: error.message };
    }

    type RawReviewRow = {
      id: string;
      book_id: string;
      user_id: string;
      rating: number;
      review_text: string | null;
      created_at: string;
      updated_at: string;
      book?: {
        id: string;
        title: string;
        author_name: string;
        cover_path: string | null;
        publication_status: string;
      } | {
        id: string;
        title: string;
        author_name: string;
        cover_path: string | null;
        publication_status: string;
      }[] | null;
    };

    let allReviews: Review[] = ((data as unknown as RawReviewRow[]) || []).map((row) => ({
      id: row.id,
      book_id: row.book_id,
      user_id: row.user_id,
      rating: row.rating,
      review_text: row.review_text,
      created_at: row.created_at,
      updated_at: row.updated_at,
      book: Array.isArray(row.book) ? row.book[0] || null : row.book || null,
    }));

    // Client-side search filtering across book title, author, and review text
    const searchQuery = (params.search || "").trim().toLowerCase();
    if (searchQuery) {
      allReviews = allReviews.filter((r) => {
        const titleMatch = r.book?.title.toLowerCase().includes(searchQuery);
        const authorMatch = r.book?.author_name.toLowerCase().includes(searchQuery);
        const textMatch = r.review_text?.toLowerCase().includes(searchQuery);
        return titleMatch || authorMatch || textMatch;
      });
    }

    // Compute dynamic aggregate summary stats
    const total = allReviews.length;
    const avg = total > 0 ? allReviews.reduce((sum, r) => sum + r.rating, 0) / total : 0;
    const stats: ReviewsSummaryStats = {
      total_reviews: total,
      average_rating: Math.round(avg * 10) / 10,
      five_star_count: allReviews.filter((r) => r.rating === 5).length,
      four_star_count: allReviews.filter((r) => r.rating === 4).length,
      three_star_count: allReviews.filter((r) => r.rating === 3).length,
      two_star_count: allReviews.filter((r) => r.rating === 2).length,
      one_star_count: allReviews.filter((r) => r.rating === 1).length,
    };

    return {
      success: true,
      data: allReviews,
      stats,
      totalCount: count ?? total,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unexpected review retrieval error";
    console.error("[getReviewsAction] Exception:", msg);
    return { success: false, error: msg };
  }
}
