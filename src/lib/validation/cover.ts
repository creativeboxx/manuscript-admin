/**
 * Cover image validation helper.
 * Enforces allowed image formats (JPEG, PNG, WebP) by validating magic bytes.
 * Never trusts file extensions or browser-provided MIME types alone.
 */

export const MAX_COVER_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB limit
export const ALLOWED_COVER_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];

export interface CoverValidationResult {
  valid: boolean;
  error?: string;
  format?: "jpeg" | "png" | "webp";
  mimeType?: string;
}

/**
 * Validates cover image buffer using magic bytes and size constraints.
 */
export function validateCoverImage(
  buffer: Buffer | Uint8Array,
  fileName: string
): CoverValidationResult {
  if (!buffer || buffer.length === 0) {
    return { valid: false, error: "Cover image file is empty." };
  }

  if (buffer.length > MAX_COVER_SIZE_BYTES) {
    const sizeMb = (buffer.length / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      error: `Cover image size (${sizeMb} MB) exceeds maximum allowed limit of 10 MB.`,
    };
  }

  // Check file extension
  const lowerName = fileName.toLowerCase();
  const hasValidExt = ALLOWED_COVER_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  if (!hasValidExt) {
    return {
      valid: false,
      error: "Invalid cover image extension. Allowed formats: .jpg, .jpeg, .png, .webp.",
    };
  }

  // Detect format via Magic Bytes (file signatures)
  // 1. JPEG: FF D8 FF
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return { valid: true, format: "jpeg", mimeType: "image/jpeg" };
  }

  // 2. PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { valid: true, format: "png", mimeType: "image/png" };
  }

  // 3. WebP: RIFF (4 bytes) + file size (4 bytes) + WEBP (4 bytes)
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 && // R
    buffer[1] === 0x49 && // I
    buffer[2] === 0x46 && // F
    buffer[3] === 0x46 && // F
    buffer[8] === 0x57 && // W
    buffer[9] === 0x45 && // E
    buffer[10] === 0x42 && // B
    buffer[11] === 0x50 // P
  ) {
    return { valid: true, format: "webp", mimeType: "image/webp" };
  }

  // Check if someone uploaded a PDF as a cover
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x25 && // %
    buffer[1] === 0x50 && // P
    buffer[2] === 0x44 && // D
    buffer[3] === 0x46 // F
  ) {
    return {
      valid: false,
      error: "PDF files cannot be used as cover images. Please provide a JPEG, PNG, or WebP image.",
    };
  }

  // Check if someone uploaded an SVG (rejected for security due to XSS vectors)
  const decoder = new TextDecoder("utf-8");
  const headerSlice = decoder.decode(buffer.subarray(0, 100)).toLowerCase();
  if (headerSlice.includes("<svg") || headerSlice.includes("<?xml")) {
    return {
      valid: false,
      error: "SVG images are not permitted for book covers for security reasons. Please use JPEG, PNG, or WebP.",
    };
  }

  return {
    valid: false,
    error: "File content does not match a supported image format (JPEG, PNG, or WebP).",
  };
}
