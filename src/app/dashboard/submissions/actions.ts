"use server";

import { createClient } from "@/lib/supabase/server";
import { getAdminAuth } from "@/lib/auth/admin";
import type {
  SubmissionFilterParams,
  SubmissionsListResponse,
} from "@/lib/types/submission";
import { executeGetSubmissionsCore } from "@/lib/submissions/query";

/**
 * Server-side verification of administrator authorization.
 */
async function verifyServerAdmin() {
  const auth = await getAdminAuth();
  if (!auth.isAdmin || !auth.user) {
    return {
      authorized: false,
      error:
        "Unauthorized: Administrator privileges required to access author submissions.",
    };
  }
  return { authorized: true, user: auth.user };
}

/**
 * Fetches author submission records with filtering, searching, deterministic sorting, and pagination.
 *
 * Security & Data Integrity:
 * - Requires server-side verified admin authorization.
 * - Uses authenticated Supabase client adhering to Row Level Security (RLS).
 * - Never uses service-role credentials.
 * - Selects exclusively the verified columns in `public.submissions`.
 * - Distinguishes permissions/schema failures from genuine empty queues.
 */
export async function getSubmissionsAction(
  params: SubmissionFilterParams = {}
): Promise<SubmissionsListResponse> {
  const authCheck = await verifyServerAdmin();
  if (!authCheck.authorized) {
    return { success: false, error: authCheck.error };
  }

  try {
    const supabase = await createClient();
    return await executeGetSubmissionsCore(supabase, params);
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : "Unexpected submissions error";
    console.error("[getSubmissionsAction] Exception:", msg);
    return {
      success: false,
      error: `An unexpected error occurred while loading submissions: ${msg}`,
    };
  }
}
