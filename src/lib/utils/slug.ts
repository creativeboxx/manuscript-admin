/**
 * Generates a clean, URL-friendly slug from an input string:
 * - Converts to lowercase
 * - Trims leading/trailing whitespace
 * - Normalizes accented/diacritic characters
 * - Replaces whitespace and non-alphanumeric characters with a single hyphen
 * - Collapses consecutive hyphens and trims boundary hyphens
 */
export function generateSlug(input: string): string {
  if (!input) return "";

  return input
    .toLowerCase()
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // Strip diacritics / accents
    .replace(/[^a-z0-9]+/g, "-") // Replace non-alphanumeric chars with hyphen
    .replace(/-+/g, "-") // Collapse consecutive hyphens
    .replace(/^-+|-+$/g, ""); // Trim hyphens from start/end
}

/**
 * Validates a slug format:
 * - Must not be empty
 * - Only lowercase alphanumeric characters and single hyphens
 * - Cannot start or end with a hyphen
 */
export function isValidSlug(slug: string): boolean {
  if (!slug || slug.trim() === "") return false;
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
}

/**
 * Formats an ISO date string into a human-readable date.
 * Gracefully handles invalid, null, or undefined values.
 */
export function formatGenreDate(dateString?: string | null): string {
  if (!dateString) return "—";

  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return "—";

    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(date);
  } catch {
    return "—";
  }
}
