import type { AnalyticsTimeframe } from "@/lib/types/analytics";

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const VALID_TIMEFRAMES: ReadonlySet<AnalyticsTimeframe> = new Set([
  "7d",
  "30d",
  "90d",
  "all",
]);

/**
 * Validates that a string is a valid, clean UUID identifier.
 * Strictly rejects non-UUIDs, empty values, and SQL injection strings (e.g. "'; DROP TABLE books;--").
 */
export function isValidBookId(bookId: string | null | undefined): boolean {
  if (!bookId || typeof bookId !== "string") return false;
  const clean = bookId.trim();
  return UUID_REGEX.test(clean);
}

/**
 * Validates and sanitizes timeframe parameters.
 * Only '7d', '30d', '90d', and 'all' are allowed.
 * Falls back safely to '30d' for any invalid, unknown, or injection strings.
 */
export function resolveAnalyticsTimeframe(
  timeframe: string | null | undefined
): AnalyticsTimeframe {
  if (timeframe && VALID_TIMEFRAMES.has(timeframe as AnalyticsTimeframe)) {
    return timeframe as AnalyticsTimeframe;
  }
  return "30d";
}

/**
 * Resolves the active book ID based on URL query parameter and the user's eligible books list.
 * If the requested ID is unauthorized or not in the user's books, safely falls back
 * to the first eligible book (or empty string).
 */
export function resolveSelectedBookId(
  requestedBookId: string | null | undefined,
  eligibleBooks: { id: string }[]
): string {
  if (requestedBookId && isValidBookId(requestedBookId)) {
    const cleanId = requestedBookId.trim();
    const isEligible = eligibleBooks.some((b) => b.id === cleanId);
    if (isEligible) {
      return cleanId;
    }
  }
  return eligibleBooks[0]?.id || "";
}

export interface RpcErrorLike {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
}

/**
 * Maps database RPC errors to safe user-facing error envelopes.
 * Guarantees zero leakage of PostgreSQL internal stack traces, table names, or error details.
 */
export function mapAnalyticsRpcError(rpcError: RpcErrorLike): {
  error: string;
  errorCode: string;
} {
  const code = (rpcError.code || "").trim();
  const message = (rpcError.message || "").toLowerCase();

  // 42501: Insufficient privilege / unauthorized author access
  if (
    code === "42501" ||
    message.includes("access restricted") ||
    message.includes("permission denied")
  ) {
    return {
      error: "Access restricted: you do not have permission to view analytics for this eBook.",
      errorCode: "UNAUTHORIZED",
    };
  }

  // P0002: Not found / missing book record
  if (code === "P0002" || message.includes("book not found")) {
    return {
      error: "The requested eBook was not found in the catalogue.",
      errorCode: "NOT_FOUND",
    };
  }

  // Catch-all: Safe generic error preventing any raw database internal trace leakage
  return {
    error: "Failed to load reader analytics.",
    errorCode: code || "DB_ERROR",
  };
}

