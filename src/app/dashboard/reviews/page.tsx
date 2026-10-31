import { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/admin";
import { getReviewsAction } from "./actions";
import { ReviewsManager } from "@/components/reviews/ReviewsManager";
import type { ReviewsSummaryStats } from "@/lib/types/review";

export const metadata: Metadata = {
  title: "Reviews & Ratings · Manuscript Admin",
  description: "Inspect reader reviews and monitor rating aggregation metrics.",
};

export const dynamic = "force-dynamic";

export default async function ReviewsPage() {
  // Ensure the user is an authorized administrator
  await requireAdmin();

  // Load initial reviews and summary statistics from server action
  const initialResult = await getReviewsAction({ rating: "all" });

  const defaultStats: ReviewsSummaryStats = {
    total_reviews: 0,
    average_rating: 0,
    five_star_count: 0,
    four_star_count: 0,
    three_star_count: 0,
    two_star_count: 0,
    one_star_count: 0,
  };

  return (
    <ReviewsManager
      initialReviews={initialResult.success && initialResult.data ? initialResult.data : []}
      initialStats={initialResult.stats ?? defaultStats}
      initialTotalCount={initialResult.totalCount ?? 0}
      initialError={!initialResult.success ? initialResult.error ?? "Failed to load reviews" : null}
    />
  );
}

