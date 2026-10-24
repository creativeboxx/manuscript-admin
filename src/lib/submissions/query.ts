import type { SupabaseClient } from "@supabase/supabase-js";
import {
  type Submission,
  type SubmissionFilterParams,
  type SubmissionsListResponse,
  type SubmissionStatusCounts,
  isValidSubmissionStatus,
} from "@/lib/types/submission";

/**
 * Sanitizes a search query for PostgREST ILIKE queries:
 * - Caps maximum input length to 100 characters to prevent excessive query cost
 * - Strips characters with special meaning in PostgREST filter syntax: `,`, `(`, `)`, `"`, `\`, `%`
 * - Collapses consecutive whitespace and trims
 */
export function sanitizeSubmissionSearch(raw: string = ""): string {
  if (!raw) return "";
  return raw
    .slice(0, 100)
    .replace(/[,()"\\%]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Bounding and normalization helper for pagination parameters.
 * - Enforces minimum page number of 1
 * - Bounds pageSize between 1 and 50 (default 10)
 * - Computes zero-indexed Postgres `from` and `to` offsets
 */
export function boundPagination(
  rawPage?: number,
  rawPageSize?: number
): { page: number; pageSize: number; from: number; to: number } {
  const parsedPage = Number(rawPage);
  const page = isNaN(parsedPage) ? 1 : Math.max(1, Math.floor(parsedPage));

  const parsedPageSize = Number(rawPageSize);
  const pageSize =
    isNaN(parsedPageSize) || rawPageSize === undefined
      ? 10
      : Math.min(50, Math.max(1, Math.floor(parsedPageSize)));

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  return { page, pageSize, from, to };
}

/**
 * Aggregates review_status row results into structured counts.
 * Supported production statuses: pending, approved, rejected.
 */
export function parseSubmissionStatusCounts(
  rows?: Array<{ review_status: string }> | null
): SubmissionStatusCounts {
  const counts: SubmissionStatusCounts = {
    total: rows?.length ?? 0,
    pending: 0,
    approved: 0,
    rejected: 0,
  };

  if (!rows || !Array.isArray(rows)) {
    return counts;
  }

  for (const row of rows) {
    if (isValidSubmissionStatus(row.review_status)) {
      counts[row.review_status]++;
    }
  }

  return counts;
}

/**
 * Formats an ISO submission timestamp into a human-readable string.
 * Example: `Oct 24, 2026, 3:30 PM`
 */
export function formatSubmissionDate(dateString?: string | null): string {
  if (!dateString) return "—";

  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return "—";

    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(date);
  } catch {
    return "—";
  }
}

/**
 * Core query executor for submissions.
 *
 * Query guarantees:
 * 1. Selects exclusively the 13 verified columns in `public.submissions`:
 *    id, user_id, title, author_name, description, original_filename,
 *    private_epub_path, private_cover_path, review_status, review_notes,
 *    reviewed_by, reviewed_at, created_at.
 * 2. Enforces deterministic order (created_at desc, id asc by default).
 * 3. Enforces bounded pagination ranges.
 * 4. Filters out PostgREST delimiter characters from searches.
 * 5. Accurately maps Postgres errors (42501 for RLS permissions, 42P01 for missing table),
 *    ensuring permissions failures are never masked as empty queues.
 */
export async function executeGetSubmissionsCore(
  supabase: SupabaseClient,
  params: SubmissionFilterParams = {}
): Promise<SubmissionsListResponse> {
  // 1. Fetch review_status counts across all submissions for filter tabs
  const { data: statusRows, error: countsErr } = await supabase
    .from("submissions")
    .select("review_status");

  if (countsErr) {
    if (countsErr.code === "42501") {
      return {
        success: false,
        error:
          "Permission denied for submissions table. Administrator RLS policies and table grants must be applied in Supabase to access the moderation queue.",
      };
    }
    if (countsErr.code === "42P01") {
      return {
        success: false,
        error: "The submissions table was not found in the database schema.",
      };
    }
    return {
      success: false,
      error: `Database query error: ${countsErr.message}`,
    };
  }

  const counts = parseSubmissionStatusCounts(statusRows);

  // 2. Build filtered and paginated submissions query
  // Select ONLY verified 13 columns in public.submissions
  let query = supabase
    .from("submissions")
    .select(
      "id, user_id, title, author_name, description, original_filename, private_epub_path, private_cover_path, review_status, review_notes, reviewed_by, reviewed_at, created_at",
      { count: "exact" }
    );

  // Filter by review_status
  if (params.status && params.status !== "all") {
    if (isValidSubmissionStatus(params.status)) {
      query = query.eq("review_status", params.status);
    } else {
      return {
        success: false,
        error: `Invalid status filter "${params.status}". Allowed values: all, pending, approved, rejected.`,
      };
    }
  }

  // Bounded and sanitized search by title or author
  const search = sanitizeSubmissionSearch(params.search);
  if (search) {
    query = query.or(`title.ilike.%${search}%,author_name.ilike.%${search}%`);
  }

  // Deterministic sorting (newest first by default, with id tie-breaker)
  switch (params.sortBy) {
    case "oldest":
      query = query
        .order("created_at", { ascending: true })
        .order("id", { ascending: true });
      break;
    case "title_asc":
      query = query
        .order("title", { ascending: true })
        .order("id", { ascending: true });
      break;
    case "title_desc":
      query = query
        .order("title", { ascending: false })
        .order("id", { ascending: true });
      break;
    case "author_asc":
      query = query
        .order("author_name", { ascending: true })
        .order("id", { ascending: true });
      break;
    case "newest":
    default:
      query = query
        .order("created_at", { ascending: false })
        .order("id", { ascending: true });
      break;
  }

  // Normalized and bounded pagination
  const { page, pageSize, from, to } = boundPagination(
    params.page,
    params.pageSize
  );
  query = query.range(from, to);

  const { data, count, error } = await query;

  if (error) {
    if (error.code === "42501") {
      return {
        success: false,
        error:
          "Permission denied for submissions table. Administrator RLS policies and table grants must be applied in Supabase to access the moderation queue.",
      };
    }
    if (error.code === "42P01") {
      return {
        success: false,
        error: "The submissions table was not found in the database schema.",
      };
    }
    return {
      success: false,
      error: `Failed to load submissions: ${error.message}`,
    };
  }

  return {
    success: true,
    data: (data as Submission[]) ?? [],
    totalCount: count ?? 0,
    counts,
    page,
    pageSize,
  };
}
