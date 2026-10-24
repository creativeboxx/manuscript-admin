import type { SupabaseClient } from "@supabase/supabase-js";

export interface DashboardStatItem {
  value: number | null;
  status: "available" | "unavailable";
  error?: string;
}

export interface DashboardStats {
  publishedBooks: DashboardStatItem;
  draftBooks: DashboardStatItem;
  unpublishedBooks: DashboardStatItem;
  totalGenres: DashboardStatItem;
  pendingSubmissions: DashboardStatItem;
}

export interface DashboardStatsResponse {
  success: boolean;
  data: DashboardStats;
  error?: string;
}

export type CountQueryOutcome = {
  count: number | null;
  error: { message: string; code?: string } | null;
};

/**
 * Safely parses a settled database count query result.
 * Distinguishes genuine zero counts (value: 0, status: 'available')
 * from query failures or unavailable resources (value: null, status: 'unavailable').
 */
export function parseCountResult(
  result: PromiseSettledResult<CountQueryOutcome>,
  unavailableFallbackText = "Unable to load"
): DashboardStatItem {
  if (result.status === "rejected") {
    return {
      value: null,
      status: "unavailable",
      error: unavailableFallbackText,
    };
  }

  const { count, error } = result.value;
  if (error || typeof count !== "number") {
    return {
      value: null,
      status: "unavailable",
      error: unavailableFallbackText,
    };
  }

  return {
    value: count,
    status: "available",
  };
}

/**
 * Maps settled query outcomes into mutually exclusive dashboard statistic items.
 */
export function mapDashboardStats(outcomes: {
  published: PromiseSettledResult<CountQueryOutcome>;
  draft: PromiseSettledResult<CountQueryOutcome>;
  unpublished: PromiseSettledResult<CountQueryOutcome>;
  genres: PromiseSettledResult<CountQueryOutcome>;
  submissions: PromiseSettledResult<CountQueryOutcome>;
}): DashboardStats {
  return {
    publishedBooks: parseCountResult(outcomes.published, "Catalog unavailable"),
    draftBooks: parseCountResult(outcomes.draft, "Drafts unavailable"),
    unpublishedBooks: parseCountResult(outcomes.unpublished, "Archive unavailable"),
    totalGenres: parseCountResult(outcomes.genres, "Genres unavailable"),
    pendingSubmissions: parseCountResult(
      outcomes.submissions,
      "Queue moderation pending setup"
    ),
  };
}

/**
 * Query pending submissions with graceful fallback for status values.
 * Inspects both 'under_review' (workflow chip in UI) and 'pending' without fetching rows.
 */
async function fetchSubmissionsCount(
  supabase: SupabaseClient
): Promise<CountQueryOutcome> {
  try {
    const res = await supabase
      .from("submissions")
      .select("*", { count: "exact", head: true })
      .or("review_status.eq.under_review,review_status.eq.pending");

    if (res.error) {
      // If error is code 42704 (undefined object/enum) or 22P02 (invalid enum input), fallback to "under_review"
      if (res.error.code === "42704" || res.error.code === "22P02") {
        const fallbackRes = await supabase
          .from("submissions")
          .select("*", { count: "exact", head: true })
          .eq("review_status", "under_review");

        return {
          count: typeof fallbackRes.count === "number" ? fallbackRes.count : null,
          error: fallbackRes.error,
        };
      }
      return { count: null, error: res.error };
    }

    return {
      count: typeof res.count === "number" ? res.count : null,
      error: null,
    };
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Unexpected submissions query error";
    return { count: null, error: { message } };
  }
}

/**
 * Concurrently executes database count queries across books, genres, and submissions.
 * Uses HTTP HEAD with Prefer: count=exact to avoid fetching row payloads into memory.
 */
export async function fetchDashboardStats(
  supabase: SupabaseClient
): Promise<DashboardStats> {
  const [published, draft, unpublished, genres, submissions] =
    await Promise.allSettled([
      // 1. Published Books count
      supabase
        .from("books")
        .select("*", { count: "exact", head: true })
        .eq("publication_status", "published"),

      // 2. Draft Books count
      supabase
        .from("books")
        .select("*", { count: "exact", head: true })
        .eq("publication_status", "draft"),

      // 3. Unpublished Books count
      supabase
        .from("books")
        .select("*", { count: "exact", head: true })
        .eq("publication_status", "unpublished"),

      // 4. Total Genres count
      supabase
        .from("genres")
        .select("*", { count: "exact", head: true }),

      // 5. Pending Submissions count
      fetchSubmissionsCount(supabase),
    ]);

  return mapDashboardStats({
    published,
    draft,
    unpublished,
    genres,
    submissions,
  });
}
