/**
 * Manuscript Submissions Management Types & Interfaces
 * Phase 1 & 2: Production-Verified Foundation
 *
 * NOTE: The fields on `Submission` represent the exact 13 verified schema columns
 * of `public.submissions` confirmed in production.
 */

export type SubmissionReviewStatus = "pending" | "approved" | "rejected";

export const SUBMISSION_REVIEW_STATUSES: readonly SubmissionReviewStatus[] = [
  "pending",
  "approved",
  "rejected",
] as const;

/**
 * Runtime guard validating if an arbitrary string/value is a recognized SubmissionReviewStatus.
 */
export function isValidSubmissionStatus(
  status: unknown
): status is SubmissionReviewStatus {
  return (
    typeof status === "string" &&
    (SUBMISSION_REVIEW_STATUSES as readonly string[]).includes(status)
  );
}

/**
 * Core Submission database record matching the verified 13-column PostgreSQL schema
 * for `public.submissions`.
 */
export interface Submission {
  id: string;
  user_id: string;
  title: string | null;
  author_name: string | null;
  description: string | null;
  original_filename: string;
  private_epub_path: string;
  private_cover_path: string | null;
  review_status: SubmissionReviewStatus;
  review_notes: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

/**
 * Status counts for queue metrics and filter tabs.
 */
export interface SubmissionStatusCounts {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
}

export type SubmissionSortOption =
  | "newest"
  | "oldest"
  | "title_asc"
  | "title_desc"
  | "author_asc";

/**
 * Filter and pagination query parameters.
 */
export interface SubmissionFilterParams {
  search?: string;
  status?: SubmissionReviewStatus | "all";
  sortBy?: SubmissionSortOption;
  page?: number;
  pageSize?: number;
}

/**
 * Standard response envelope for paginated submissions list queries.
 */
export interface SubmissionsListResponse {
  success: boolean;
  data?: Submission[];
  totalCount?: number;
  counts?: SubmissionStatusCounts;
  page?: number;
  pageSize?: number;
  error?: string;
}

/**
 * Response envelope for submission detail inspections.
 */
export interface SubmissionDetailResponse {
  success: boolean;
  data?: Submission;
  signedEpubUrl?: string | null;
  signedCoverUrl?: string | null;
  error?: string;
}

/**
 * Review decision options for administrator moderation.
 */
export type SubmissionReviewDecision = "approved" | "rejected";

/**
 * Parameters for the administrator submission review action.
 */
export interface ReviewSubmissionParams {
  submissionId: string;
  decision: SubmissionReviewDecision;
  reviewNotes?: string | null;
}

/**
 * Generic response envelope for review actions (approve, reject, status transitions).
 */
export interface SubmissionActionResponse {
  success: boolean;
  data?: Submission;
  error?: string;
  fieldErrors?: Record<string, string>;
}
