"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getAdminAuth } from "@/lib/auth/admin";
import type {
  Submission,
  SubmissionFilterParams,
  SubmissionsListResponse,
  ReviewSubmissionParams,
  SubmissionActionResponse,
} from "@/lib/types/submission";
import { executeGetSubmissionsCore } from "@/lib/submissions/query";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

/**
 * Server action to approve or reject an author manuscript submission.
 *
 * Security & Integrity Guarantees:
 * - Requires server-side verified admin authorization via trusted app_metadata claims.
 * - Extracts `reviewed_by` directly from the authenticated server session user (never client-supplied).
 * - Validates submission UUID, decision enum ('approved' | 'rejected'), and notes length.
 * - Mandates non-empty review_notes when rejecting (minimum 5 chars, max 1000 chars).
 * - Prevents conflicting or duplicate review actions if the submission is already resolved.
 * - Revalidates `/dashboard/submissions` and `/dashboard` upon success.
 */
export async function reviewSubmissionAction(
  params: ReviewSubmissionParams
): Promise<SubmissionActionResponse> {
  const authCheck = await verifyServerAdmin();
  if (!authCheck.authorized || !authCheck.user) {
    return {
      success: false,
      error: authCheck.error || "Unauthorized: Administrator privileges required.",
    };
  }

  const adminUserId = authCheck.user.id;
  const submissionId = (params.submissionId || "").trim();
  const decision = params.decision;
  const rawNotes = (params.reviewNotes || "").trim();

  // 1. Validate submissionId
  if (!submissionId || !UUID_REGEX.test(submissionId)) {
    return {
      success: false,
      error: "Invalid submission identifier format.",
      fieldErrors: { submissionId: "Valid UUID is required." },
    };
  }

  // 2. Validate decision
  if (decision !== "approved" && decision !== "rejected") {
    return {
      success: false,
      error: "Invalid review decision. Allowed values are 'approved' or 'rejected'.",
      fieldErrors: { decision: "Must be 'approved' or 'rejected'." },
    };
  }

  // 3. Validate reviewNotes based on decision
  if (decision === "rejected") {
    if (!rawNotes || rawNotes.length < 5) {
      return {
        success: false,
        error:
          "A meaningful rejection reason (at least 5 characters) is required when rejecting a submission.",
        fieldErrors: {
          reviewNotes: "Rejection reason is required (minimum 5 characters).",
        },
      };
    }
    if (rawNotes.length > 1000) {
      return {
        success: false,
        error: "Rejection reason cannot exceed 1000 characters.",
        fieldErrors: { reviewNotes: "Maximum 1000 characters allowed." },
      };
    }
  } else {
    // Approved
    if (rawNotes.length > 1000) {
      return {
        success: false,
        error: "Editorial notes cannot exceed 1000 characters.",
        fieldErrors: { reviewNotes: "Maximum 1000 characters allowed." },
      };
    }
  }

  const reviewNotes = rawNotes || null;

  try {
    const supabase = await createClient();

    // 4. Check existing submission status to prevent duplicate or conflicting review actions
    const { data: existing, error: fetchError } = await supabase
      .from("submissions")
      .select("id, review_status, title, author_name")
      .eq("id", submissionId)
      .single();

    if (fetchError || !existing) {
      console.error("[reviewSubmissionAction] Fetch failed:", fetchError?.message);
      return {
        success: false,
        error: "Submission not found or inaccessible.",
      };
    }

    if (existing.review_status === decision) {
      return {
        success: false,
        error: `This submission has already been ${decision}. No duplicate update applied.`,
      };
    }

    if (existing.review_status !== "pending") {
      return {
        success: false,
        error: `Submission has already been resolved as "${existing.review_status}". Modifying resolved submissions is restricted.`,
      };
    }

    // 5. Execute moderation update
    const reviewedAt = new Date().toISOString();
    const { data: updated, error: updateError } = await supabase
      .from("submissions")
      .update({
        review_status: decision,
        review_notes: reviewNotes,
        reviewed_by: adminUserId,
        reviewed_at: reviewedAt,
      })
      .eq("id", submissionId)
      .select(
        "id, user_id, title, author_name, description, original_filename, private_epub_path, private_cover_path, review_status, review_notes, reviewed_by, reviewed_at, created_at"
      )
      .single();

    if (updateError) {
      console.error("[reviewSubmissionAction] Update failed:", updateError.message);
      if (updateError.code === "42501") {
        return {
          success: false,
          error:
            "Permission denied: Administrator update policy or privileges are not configured in Supabase.",
        };
      }
      return {
        success: false,
        error: `Database update failed: ${updateError.message}`,
      };
    }

    // 6. Revalidate cache
    revalidatePath("/dashboard/submissions");
    revalidatePath("/dashboard");

    return {
      success: true,
      data: updated as Submission,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unexpected review error";
    console.error("[reviewSubmissionAction] Exception:", msg);
    return {
      success: false,
      error: `An unexpected error occurred while reviewing submission: ${msg}`,
    };
  }
}
