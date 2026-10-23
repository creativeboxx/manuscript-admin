import JSZip from "jszip";

export const MAX_EPUB_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB limit, aligns with Supabase default max file limit

export interface EpubValidationResult {
  valid: boolean;
  error?: string;
  packagePath?: string;
  titleFromMetadata?: string;
  authorFromMetadata?: string;
  languageFromMetadata?: string;
}

/**
 * Validates that an uploaded file is a genuine, structural EPUB archive.
 * Rejects PDFs, corrupted zips, and archives lacking container.xml or root package document.
 * Never trusts file extensions or browser-provided MIME types alone.
 */
export async function validateEpub(
  buffer: Buffer | Uint8Array,
  fileName: string
): Promise<EpubValidationResult> {
  if (!buffer || buffer.length === 0) {
    return { valid: false, error: "EPUB file is empty." };
  }

  // 1. File size check
  if (buffer.length > MAX_EPUB_SIZE_BYTES) {
    const sizeMb = (buffer.length / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      error: `EPUB file size (${sizeMb} MB) exceeds maximum allowed limit of 50 MB.`,
    };
  }

  // 2. Extension check
  const lowerName = fileName.toLowerCase();
  if (!lowerName.endsWith(".epub")) {
    if (lowerName.endsWith(".pdf")) {
      return {
        valid: false,
        error: "PDF files are not supported. Manuscript supports EPUB format only.",
      };
    }
    return {
      valid: false,
      error: "Invalid file extension. Only .epub files are accepted.",
    };
  }

  // 3. Inspect binary magic numbers
  // PDF detection: %PDF- (0x25, 0x50, 0x44, 0x46)
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46
  ) {
    return {
      valid: false,
      error: "File is a PDF document disguised as an EPUB. Manuscript supports EPUB format only.",
    };
  }

  // ZIP detection: PK\x03\x04 (0x50, 0x4B, 0x03, 0x04)
  if (
    buffer.length < 4 ||
    buffer[0] !== 0x50 ||
    buffer[1] !== 0x4b ||
    buffer[2] !== 0x03 ||
    buffer[3] !== 0x04
  ) {
    return {
      valid: false,
      error: "Corrupted or invalid EPUB: File header does not match a ZIP-based EPUB archive.",
    };
  }

  // 4. Parse archive entries using JSZip
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer, { checkCRC32: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Malformed archive";
    return {
      valid: false,
      error: `Invalid EPUB: Unable to unpack ZIP container (${msg}).`,
    };
  }

  // 5. Verify 'mimetype' entry
  const mimetypeFile = zip.file("mimetype");
  if (!mimetypeFile) {
    return {
      valid: false,
      error: "Invalid EPUB: Missing required 'mimetype' specification file in archive root.",
    };
  }

  try {
    const mimeText = (await mimetypeFile.async("text")).trim();
    if (mimeText !== "application/epub+zip") {
      return {
        valid: false,
        error: `Invalid EPUB: Unexpected mimetype content "${mimeText}". Expected "application/epub+zip".`,
      };
    }
  } catch {
    return {
      valid: false,
      error: "Invalid EPUB: Failed to read 'mimetype' file from archive.",
    };
  }

  // 6. Verify 'META-INF/container.xml'
  const containerFile = zip.file("META-INF/container.xml");
  if (!containerFile) {
    return {
      valid: false,
      error: "Invalid EPUB: Missing required 'META-INF/container.xml' descriptor.",
    };
  }

  let containerXml: string;
  try {
    containerXml = await containerFile.async("text");
  } catch {
    return {
      valid: false,
      error: "Invalid EPUB: Failed to read 'META-INF/container.xml'.",
    };
  }

  // 7. Locate rootfile full-path from container.xml
  // Example: <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  const rootfileMatch = containerXml.match(
    /<rootfile[^>]+full-path=["']([^"']+)["'][^>]*>/i
  );

  if (!rootfileMatch || !rootfileMatch[1]) {
    return {
      valid: false,
      error: "Invalid EPUB: 'META-INF/container.xml' does not contain a valid rootfile package reference.",
    };
  }

  const packagePath = rootfileMatch[1].trim();

  // 8. Confirm referenced package document exists in the ZIP
  const packageFile = zip.file(packagePath);
  if (!packageFile) {
    return {
      valid: false,
      error: `Invalid EPUB: Referenced package document "${packagePath}" was not found inside archive.`,
    };
  }

  // 9. Inspect package document (.opf) for basic title / creator metadata if available
  let titleFromMetadata: string | undefined;
  let authorFromMetadata: string | undefined;
  let languageFromMetadata: string | undefined;

  try {
    const opfXml = await packageFile.async("text");

    const titleMatch = opfXml.match(/<dc:title[^>]*>([^<]+)<\/dc:title>/i);
    if (titleMatch?.[1]) {
      titleFromMetadata = titleMatch[1].trim();
    }

    const creatorMatch = opfXml.match(/<dc:creator[^>]*>([^<]+)<\/dc:creator>/i);
    if (creatorMatch?.[1]) {
      authorFromMetadata = creatorMatch[1].trim();
    }

    const langMatch = opfXml.match(/<dc:language[^>]*>([^<]+)<\/dc:language>/i);
    if (langMatch?.[1]) {
      languageFromMetadata = langMatch[1].trim().toLowerCase();
    }
  } catch {
    // Non-fatal if OPF text parsing fails; structural existence of the file is verified
  }

  return {
    valid: true,
    packagePath,
    titleFromMetadata,
    authorFromMetadata,
    languageFromMetadata,
  };
}
