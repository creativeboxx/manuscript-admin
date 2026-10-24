"use server";

import { getAdminAuth } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import {
  fetchDashboardStats,
  DashboardStatsResponse,
  DashboardStats,
} from "@/lib/dashboard/stats";

export type {
  DashboardStatItem,
  DashboardStats,
  DashboardStatsResponse,
} from "@/lib/dashboard/stats";

/**
 * Server action to retrieve live dashboard statistics.
 * Strictly requires trusted administrator authorization before returning data.
 */
export async function getDashboardStatsAction(): Promise<DashboardStatsResponse> {
  const auth = await getAdminAuth();
  if (!auth.isAdmin || !auth.user) {
    const emptyStats: DashboardStats = {
      publishedBooks: { value: null, status: "unavailable", error: "Unauthorized" },
      draftBooks: { value: null, status: "unavailable", error: "Unauthorized" },
      unpublishedBooks: { value: null, status: "unavailable", error: "Unauthorized" },
      totalGenres: { value: null, status: "unavailable", error: "Unauthorized" },
      pendingSubmissions: {
        value: null,
        status: "unavailable",
        error: "Unauthorized",
      },
    };
    return {
      success: false,
      error: "Unauthorized: Administrator privileges required to access dashboard statistics.",
      data: emptyStats,
    };
  }

  try {
    const supabase = await createClient();
    const stats = await fetchDashboardStats(supabase);
    return {
      success: true,
      data: stats,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unexpected error";
    console.error("[getDashboardStatsAction] Unexpected exception:", msg);
    return {
      success: false,
      error: "An unexpected error occurred while loading dashboard statistics.",
      data: {
        publishedBooks: { value: null, status: "unavailable", error: "Failed to load" },
        draftBooks: { value: null, status: "unavailable", error: "Failed to load" },
        unpublishedBooks: { value: null, status: "unavailable", error: "Failed to load" },
        totalGenres: { value: null, status: "unavailable", error: "Failed to load" },
        pendingSubmissions: {
          value: null,
          status: "unavailable",
          error: "Failed to load",
        },
      },
    };
  }
}
