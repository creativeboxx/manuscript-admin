"use client";

import { useState, useRef, useEffect, useTransition } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  UploadCloud,
  ImageIcon,
  FileText,
  X,
  AlertCircle,
  CheckCircle2,
  BookOpen,
  Tag,
  Globe,
  Sparkles,
  RefreshCw,
  Plus,
} from "lucide-react";
import styles from "@/app/dashboard/books/new/newBook.module.css";
import { createBookAction } from "@/app/dashboard/books/actions";
import { createClient } from "@/lib/supabase/client";
import { validateEpub } from "@/lib/validation/epub";
import { validateCoverImage } from "@/lib/validation/cover";
import { buildBookStoragePath, STORAGE_BUCKETS } from "@/lib/utils/storage";
import type { Genre } from "@/lib/types/genre";
import type { BookWithGenre, BookFieldErrors } from "@/lib/types/book";

interface AddBookFormProps {
  genres: Genre[];
}

const COMMON_LANGUAGES = [
  { code: "en", label: "English (EN)" },
  { code: "es", label: "Spanish (ES)" },
  { code: "fr", label: "French (FR)" },
  { code: "de", label: "German (DE)" },
  { code: "it", label: "Italian (IT)" },
  { code: "pt", label: "Portuguese (PT)" },
  { code: "ja", label: "Japanese (JA)" },
  { code: "zh", label: "Chinese (ZH)" },
  { code: "hi", label: "Hindi (HI)" },
  { code: "other", label: "Other / Custom..." },
];

export function AddBookForm({ genres }: AddBookFormProps) {
  // Metadata state
  const [title, setTitle] = useState("");
  const [authorName, setAuthorName] = useState("");
  const [shortDescription, setShortDescription] = useState("");
  const [genreId, setGenreId] = useState("");
  const [languageOption, setLanguageOption] = useState("en");
  const [customLanguage, setCustomLanguage] = useState("");

  // Files state
  const [epubFile, setEpubFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);

  // Drag states
  const [isEpubDragOver, setIsEpubDragOver] = useState(false);
  const [isCoverDragOver, setIsCoverDragOver] = useState(false);

  // Form errors & submission
  const [fieldErrors, setFieldErrors] = useState<BookFieldErrors>({});
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [createdBook, setCreatedBook] = useState<BookWithGenre | null>(null);
  const [, startTransition] = useTransition();

  const epubInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const isSubmittingRef = useRef(false);

  // Clean up object URLs
  useEffect(() => {
    return () => {
      if (coverPreviewUrl) {
        URL.revokeObjectURL(coverPreviewUrl);
      }
    };
  }, [coverPreviewUrl]);

  // Handle Cover selection
  const handleCoverSelect = (file: File | null) => {
    if (coverPreviewUrl) {
      URL.revokeObjectURL(coverPreviewUrl);
      setCoverPreviewUrl(null);
    }

    if (!file) {
      setCoverFile(null);
      return;
    }

    const lower = file.name.toLowerCase();
    const valid = [".jpg", ".jpeg", ".png", ".webp"].some((ext) =>
      lower.endsWith(ext)
    );
    if (!valid) {
      setFieldErrors((prev) => ({
        ...prev,
        cover: "Cover must be a JPEG, PNG, or WebP image file.",
      }));
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setFieldErrors((prev) => ({
        ...prev,
        cover: "Cover image must not exceed 10 MB.",
      }));
      return;
    }

    setFieldErrors((prev) => ({ ...prev, cover: undefined }));
    setCoverFile(file);
    const url = URL.createObjectURL(file);
    setCoverPreviewUrl(url);
  };

  // Handle EPUB selection
  const handleEpubSelect = (file: File | null) => {
    if (!file) {
      setEpubFile(null);
      return;
    }

    if (!file.name.toLowerCase().endsWith(".epub")) {
      setFieldErrors((prev) => ({
        ...prev,
        epub: "Only .epub files are accepted. PDF documents are not supported.",
      }));
      return;
    }

    if (file.size > 50 * 1024 * 1024) {
      setFieldErrors((prev) => ({
        ...prev,
        epub: "EPUB file exceeds the maximum 50 MB limit.",
      }));
      return;
    }

    setFieldErrors((prev) => ({ ...prev, epub: undefined }));
    setEpubFile(file);
  };

  // Reset form
  const handleResetForm = () => {
    setTitle("");
    setAuthorName("");
    setShortDescription("");
    setGenreId("");
    setLanguageOption("en");
    setCustomLanguage("");
    setEpubFile(null);
    setCoverFile(null);
    if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    setCoverPreviewUrl(null);
    setFieldErrors({});
    setGlobalError(null);
    setCreatedBook(null);
  };

  // Form submission with direct Supabase Storage uploads
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;
    setGlobalError(null);

    // Client-side quick check
    const errors: BookFieldErrors = {};
    if (!title.trim()) errors.title = "Book title is required.";
    if (!authorName.trim()) errors.author_name = "Author name is required.";
    if (!epubFile) errors.epub = "Please choose an EPUB manuscript file.";

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setUploadStatus("Validating manuscript...");

    let uploadedEpubPath: string | null = null;
    let uploadedCoverPath: string | null = null;
    const supabase = createClient();

    try {
      // 1. Binary validation for EPUB
      const epubArrayBuffer = await epubFile!.arrayBuffer();
      const epubBytes = new Uint8Array(epubArrayBuffer);
      const epubValidation = await validateEpub(epubBytes, epubFile!.name);

      if (!epubValidation.valid) {
        setFieldErrors({ epub: epubValidation.error || "Invalid EPUB file." });
        setIsSubmitting(false);
        setUploadStatus(null);
        isSubmittingRef.current = false;
        return;
      }

      // 2. Binary validation for Cover (if provided)
      let coverMimeType = "image/jpeg";
      if (coverFile) {
        setUploadStatus("Validating cover image...");
        const coverArrayBuffer = await coverFile.arrayBuffer();
        const coverBytes = new Uint8Array(coverArrayBuffer);
        const coverValidation = validateCoverImage(coverBytes, coverFile.name);

        if (!coverValidation.valid) {
          setFieldErrors({ cover: coverValidation.error || "Invalid cover image file." });
          setIsSubmitting(false);
          setUploadStatus(null);
          isSubmittingRef.current = false;
          return;
        }
        if (coverValidation.mimeType) {
          coverMimeType = coverValidation.mimeType;
        }
      }

      // 3. Generate book UUID & storage paths
      const bookId = crypto.randomUUID();
      const epubStoragePath = buildBookStoragePath(bookId, "epub", epubFile!.name);
      const coverStoragePath = coverFile
        ? buildBookStoragePath(bookId, "cover", coverFile.name)
        : null;

      // 4. Direct upload EPUB to published-epubs
      setUploadStatus("Uploading EPUB manuscript...");
      const { error: epubUploadError } = await supabase.storage
        .from(STORAGE_BUCKETS.PUBLISHED_EPUBS)
        .upload(epubStoragePath, epubFile!, {
          contentType: "application/epub+zip",
          upsert: false,
        });

      if (epubUploadError) {
        console.error("[AddBookForm] EPUB direct upload failed:", epubUploadError.message);
        setGlobalError(
          `EPUB Storage Upload Failed: ${epubUploadError.message}. Verify Supabase Storage RLS policies for bucket "${STORAGE_BUCKETS.PUBLISHED_EPUBS}".`
        );
        setIsSubmitting(false);
        setUploadStatus(null);
        isSubmittingRef.current = false;
        return;
      }
      uploadedEpubPath = epubStoragePath;

      // 5. Direct upload Cover to book-covers (if provided)
      if (coverFile && coverStoragePath) {
        setUploadStatus("Uploading cover image...");
        const { error: coverUploadError } = await supabase.storage
          .from(STORAGE_BUCKETS.BOOK_COVERS)
          .upload(coverStoragePath, coverFile, {
            contentType: coverMimeType,
            upsert: false,
          });

        if (coverUploadError) {
          console.error("[AddBookForm] Cover direct upload failed:", coverUploadError.message);
          // Rollback newly uploaded EPUB
          await supabase.storage
            .from(STORAGE_BUCKETS.PUBLISHED_EPUBS)
            .remove([uploadedEpubPath]);
          uploadedEpubPath = null;

          setGlobalError(
            `Cover Image Upload Failed: ${coverUploadError.message}. Verify Supabase Storage RLS policies for bucket "${STORAGE_BUCKETS.BOOK_COVERS}".`
          );
          setIsSubmitting(false);
          setUploadStatus(null);
          isSubmittingRef.current = false;
          return;
        }
        uploadedCoverPath = coverStoragePath;
      }

      // 6. Invoke server action with ONLY metadata and uploaded storage paths
      // Wrapped in startTransition to coordinate Next.js App Router Server Component revalidation
      setUploadStatus("Saving book record...");
      const finalLanguage =
        languageOption === "other"
          ? (customLanguage.trim() || "en").toLowerCase()
          : languageOption.toLowerCase();

      startTransition(async () => {
        try {
          const result = await createBookAction({
            id: bookId,
            title: title.trim(),
            author_name: authorName.trim(),
            short_description: shortDescription.trim() || null,
            genre_id: genreId || null,
            language: finalLanguage,
            epub_path: epubStoragePath,
            cover_path: coverStoragePath,
          });

          if (!result.success) {
            // Rollback uploaded assets if server reported an error
            if (uploadedEpubPath) {
              await supabase.storage
                .from(STORAGE_BUCKETS.PUBLISHED_EPUBS)
                .remove([uploadedEpubPath]);
            }
            if (uploadedCoverPath) {
              await supabase.storage
                .from(STORAGE_BUCKETS.BOOK_COVERS)
                .remove([uploadedCoverPath]);
            }

            if (result.fieldErrors) {
              setFieldErrors(result.fieldErrors);
            }
            if (result.error) {
              setGlobalError(result.error);
            }
            setIsSubmitting(false);
            setUploadStatus(null);
            isSubmittingRef.current = false;
            return;
          }

          if (result.data) {
            setCreatedBook(result.data);
          }
        } catch (serverErr: unknown) {
          console.error("[AddBookForm] Server action exception:", serverErr);
          if (uploadedEpubPath) {
            try {
              await supabase.storage
                .from(STORAGE_BUCKETS.PUBLISHED_EPUBS)
                .remove([uploadedEpubPath]);
            } catch {}
          }
          if (uploadedCoverPath) {
            try {
              await supabase.storage
                .from(STORAGE_BUCKETS.BOOK_COVERS)
                .remove([uploadedCoverPath]);
            } catch {}
          }
          const msg =
            serverErr instanceof Error
              ? serverErr.message
              : "An unexpected error occurred while communicating with the server.";
          setGlobalError(msg);
        } finally {
          isSubmittingRef.current = false;
          setIsSubmitting(false);
          setUploadStatus(null);
        }
      });
    } catch (err: unknown) {
      console.error("[AddBookForm] Submission exception:", err);
      // Emergency rollback if network dropped
      if (uploadedEpubPath) {
        try {
          await supabase.storage
            .from(STORAGE_BUCKETS.PUBLISHED_EPUBS)
            .remove([uploadedEpubPath]);
        } catch {}
      }
      if (uploadedCoverPath) {
        try {
          await supabase.storage
            .from(STORAGE_BUCKETS.BOOK_COVERS)
            .remove([uploadedCoverPath]);
        } catch {}
      }

      const msg =
        err instanceof Error
          ? err.message
          : "An unexpected error occurred while communicating with the server.";
      setGlobalError(msg);
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      setUploadStatus(null);
    }
  };

  // Selected genre object for live preview
  const selectedGenre = genres.find((g) => g.id === genreId);
  const initials = (title || "Book")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

  // SUCCESS STATE
  if (createdBook) {
    return (
      <div className={styles.successCard}>
        <div className={styles.successIconWrapper}>
          <CheckCircle2 size={36} />
        </div>
        <h2 className={styles.successTitle}>Book Successfully Created!</h2>
        <p className={styles.successDesc}>
          <strong>&ldquo;{createdBook.title}&rdquo;</strong> has been uploaded to
          private storage and saved as a <strong>draft</strong> in your catalogue.
        </p>

        <div className={styles.successActions}>
          <Link
            href={`/dashboard/books/${createdBook.id}`}
            className={styles.submitBtn}
          >
            <BookOpen size={15} />
            <span>View Book & Publishing Controls</span>
          </Link>

          <Link href="/dashboard/books" className={styles.cancelBtn}>
            <span>Return to Catalogue</span>
          </Link>

          <button
            type="button"
            onClick={handleResetForm}
            className={styles.cancelBtn}
            title="Create another book"
          >
            <Plus size={15} />
            <span>Add Another</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      {/* Header Row */}
      <div>
        <Link href="/dashboard/books" className={styles.backLink}>
          <ArrowLeft size={14} />
          <span>Back to Books Catalogue</span>
        </Link>
        <h1
          style={{
            fontSize: "1.75rem",
            fontWeight: 800,
            color: "var(--text-primary)",
            margin: "4px 0",
          }}
        >
          Add Book
        </h1>
        <p style={{ fontSize: "0.875rem", color: "var(--text-secondary)" }}>
          Upload an EPUB manuscript and cover asset to private storage and create
          a catalogue record.
        </p>
      </div>

      {/* Global Error Banner */}
      {globalError && (
        <div className={styles.errorBanner} role="alert">
          <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{globalError}</span>
        </div>
      )}

      {/* Main Form + Live Preview Layout */}
      <form onSubmit={handleSubmit} className={styles.formLayout}>
        {/* Left Column: Form Fields */}
        <div className={styles.formCard}>
          {/* Section 1: Book Metadata */}
          <div className={styles.sectionTitle}>
            <span>1. Book Metadata</span>
            <span className="badge-neutral">
              <Sparkles size={11} /> Required Details
            </span>
          </div>

          <div className={styles.grid2}>
            {/* Title */}
            <div className={styles.field}>
              <div className={styles.fieldHeader}>
                <label className={styles.label} htmlFor="book-title-input">
                  Book Title <span className={styles.requiredStar}>*</span>
                </label>
                <span className={styles.charCounter}>{title.length}/255</span>
              </div>
              <input
                id="book-title-input"
                type="text"
                placeholder="e.g. The Architecture of Silence"
                value={title}
                maxLength={255}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (fieldErrors.title) {
                    setFieldErrors((prev) => ({ ...prev, title: undefined }));
                  }
                }}
                className={`${styles.input} ${
                  fieldErrors.title ? styles.inputError : ""
                }`}
                disabled={isSubmitting}
                required
              />
              {fieldErrors.title && (
                <span className={styles.fieldError}>
                  <AlertCircle size={12} /> {fieldErrors.title}
                </span>
              )}
            </div>

            {/* Author */}
            <div className={styles.field}>
              <div className={styles.fieldHeader}>
                <label className={styles.label} htmlFor="book-author-input">
                  Primary Author / Creator <span className={styles.requiredStar}>*</span>
                </label>
                <span className={styles.charCounter}>{authorName.length}/255</span>
              </div>
              <input
                id="book-author-input"
                type="text"
                placeholder="e.g. Elena Rostova"
                value={authorName}
                maxLength={255}
                onChange={(e) => {
                  setAuthorName(e.target.value);
                  if (fieldErrors.author_name) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      author_name: undefined,
                    }));
                  }
                }}
                className={`${styles.input} ${
                  fieldErrors.author_name ? styles.inputError : ""
                }`}
                disabled={isSubmitting}
                required
              />
              {fieldErrors.author_name && (
                <span className={styles.fieldError}>
                  <AlertCircle size={12} /> {fieldErrors.author_name}
                </span>
              )}
            </div>
          </div>

          <div className={styles.grid2}>
            {/* Genre */}
            <div className={styles.field}>
              <label className={styles.label} htmlFor="book-genre-select">
                Genre Classification
              </label>
              <select
                id="book-genre-select"
                value={genreId}
                onChange={(e) => setGenreId(e.target.value)}
                className={styles.select}
                disabled={isSubmitting}
              >
                <option value="">Unassigned / Select genre...</option>
                {genres.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              <span className={styles.fieldHelp}>
                Taxonomy category for reader discovery.
              </span>
            </div>

            {/* Language */}
            <div className={styles.field}>
              <label className={styles.label} htmlFor="book-language-select">
                Language Code <span className={styles.requiredStar}>*</span>
              </label>
              <select
                id="book-language-select"
                value={languageOption}
                onChange={(e) => setLanguageOption(e.target.value)}
                className={styles.select}
                disabled={isSubmitting}
              >
                {COMMON_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>
              {languageOption === "other" && (
                <input
                  type="text"
                  placeholder="Custom code (e.g. de, nl)"
                  value={customLanguage}
                  onChange={(e) => setCustomLanguage(e.target.value)}
                  className={styles.input}
                  style={{ marginTop: 6 }}
                  maxLength={10}
                  disabled={isSubmitting}
                />
              )}
              {fieldErrors.language && (
                <span className={styles.fieldError}>
                  <AlertCircle size={12} /> {fieldErrors.language}
                </span>
              )}
            </div>
          </div>

          {/* Synopsis */}
          <div className={styles.field}>
            <div className={styles.fieldHeader}>
              <label className={styles.label} htmlFor="book-synopsis-input">
                Short Synopsis / Description
              </label>
              <span className={styles.charCounter}>
                {shortDescription.length}/2000
              </span>
            </div>
            <textarea
              id="book-synopsis-input"
              rows={4}
              placeholder="Provide a compelling overview or synopsis for reader catalogues..."
              value={shortDescription}
              maxLength={2000}
              onChange={(e) => setShortDescription(e.target.value)}
              className={styles.textarea}
              disabled={isSubmitting}
            />
            {fieldErrors.short_description && (
              <span className={styles.fieldError}>
                <AlertCircle size={12} /> {fieldErrors.short_description}
              </span>
            )}
          </div>

          {/* Section 2: Asset Ingestion */}
          <div className={styles.sectionTitle} style={{ marginTop: 12 }}>
            <span>2. Asset Ingestion (Private Storage)</span>
            <span className="badge-neutral">
              <UploadCloud size={11} /> Secure EPUB & Cover
            </span>
          </div>

          <div className={styles.grid2}>
            {/* EPUB Upload Box */}
            <div className={styles.field}>
              <label className={styles.label}>
                EPUB Manuscript File <span className={styles.requiredStar}>*</span>
              </label>

              <input
                ref={epubInputRef}
                type="file"
                accept=".epub,application/epub+zip"
                className={styles.hiddenInput}
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  handleEpubSelect(file);
                }}
                disabled={isSubmitting}
              />

              {!epubFile ? (
                <div
                  className={`${styles.uploadBox} ${
                    isEpubDragOver ? styles.uploadBoxActive : ""
                  } ${fieldErrors.epub ? styles.uploadBoxError : ""}`}
                  onClick={() => epubInputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsEpubDragOver(true);
                  }}
                  onDragLeave={() => setIsEpubDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsEpubDragOver(false);
                    const file = e.dataTransfer.files?.[0] || null;
                    handleEpubSelect(file);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      epubInputRef.current?.click();
                    }
                  }}
                >
                  <FileText size={28} className={styles.uploadIcon} />
                  <span className={styles.uploadTitle}>Choose EPUB File</span>
                  <span className={styles.uploadDesc}>
                    Drag & drop or browse .epub (max 50 MB). Verified ZIP container.
                  </span>
                </div>
              ) : (
                <div className={styles.fileActiveInfo}>
                  <FileText size={18} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className={styles.fileActiveName}>{epubFile.name}</div>
                    <div className={styles.fileActiveSize}>
                      {(epubFile.size / (1024 * 1024)).toFixed(2)} MB · EPUB
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleEpubSelect(null)}
                    className={styles.removeFileBtn}
                    aria-label="Remove EPUB file"
                    title="Remove EPUB"
                    disabled={isSubmitting}
                  >
                    <X size={16} />
                  </button>
                </div>
              )}

              {fieldErrors.epub && (
                <span className={styles.fieldError}>
                  <AlertCircle size={12} /> {fieldErrors.epub}
                </span>
              )}
            </div>

            {/* Cover Image Upload Box */}
            <div className={styles.field}>
              <label className={styles.label}>Cover Image Asset (Optional)</label>

              <input
                ref={coverInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className={styles.hiddenInput}
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  handleCoverSelect(file);
                }}
                disabled={isSubmitting}
              />

              {!coverFile ? (
                <div
                  className={`${styles.uploadBox} ${
                    isCoverDragOver ? styles.uploadBoxActive : ""
                  } ${fieldErrors.cover ? styles.uploadBoxError : ""}`}
                  onClick={() => coverInputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsCoverDragOver(true);
                  }}
                  onDragLeave={() => setIsCoverDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsCoverDragOver(false);
                    const file = e.dataTransfer.files?.[0] || null;
                    handleCoverSelect(file);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      coverInputRef.current?.click();
                    }
                  }}
                >
                  <ImageIcon size={28} className={styles.uploadIcon} />
                  <span className={styles.uploadTitle}>Choose Cover Image</span>
                  <span className={styles.uploadDesc}>
                    JPEG, PNG, or WebP (max 10 MB). Stored in private bucket.
                  </span>
                </div>
              ) : (
                <div className={styles.fileActiveInfo}>
                  {coverPreviewUrl && (
                    <img
                      src={coverPreviewUrl}
                      alt="Cover Preview Thumbnail"
                      className={styles.coverThumbnailPreview}
                    />
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className={styles.fileActiveName}>{coverFile.name}</div>
                    <div className={styles.fileActiveSize}>
                      {(coverFile.size / 1024).toFixed(0)} KB · Image
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCoverSelect(null)}
                    className={styles.removeFileBtn}
                    aria-label="Remove cover file"
                    title="Remove Cover"
                    disabled={isSubmitting}
                  >
                    <X size={16} />
                  </button>
                </div>
              )}

              {fieldErrors.cover && (
                <span className={styles.fieldError}>
                  <AlertCircle size={12} /> {fieldErrors.cover}
                </span>
              )}
            </div>
          </div>

          {/* Form Actions */}
          <div className={styles.actionsRow}>
            <Link href="/dashboard/books" className={styles.cancelBtn}>
              Cancel
            </Link>

            <button
              type="submit"
              disabled={isSubmitting}
              className={styles.submitBtn}
            >
              {isSubmitting ? (
                <>
                  <RefreshCw
                    size={16}
                    style={{ animation: "spin 0.8s linear infinite" }}
                  />
                  <span>{uploadStatus || "Ingesting & Uploading to Private Storage..."}</span>
                </>
              ) : (
                <>
                  <UploadCloud size={16} />
                  <span>Create Book & Ingest EPUB</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Right Column: Live Book Card Preview */}
        <aside className={styles.previewSidebar}>
          <div className={styles.previewHeader}>
            <span>Catalogue Preview</span>
            <span style={{ fontSize: "0.6875rem", color: "var(--text-muted)" }}>
              Live
            </span>
          </div>

          <div className={styles.previewCard}>
            <div className={styles.previewCoverBox}>
              {coverPreviewUrl ? (
                <img
                  src={coverPreviewUrl}
                  alt="Live Cover Preview"
                  className={styles.previewCoverImg}
                />
              ) : (
                <>
                  <BookOpen size={24} />
                  <span
                    style={{
                      fontFamily: "monospace",
                      fontWeight: 700,
                      fontSize: "0.8125rem",
                      color: "var(--text-muted)",
                    }}
                  >
                    {initials}
                  </span>
                </>
              )}
            </div>

            <div style={{ width: "100%" }}>
              <div className={styles.previewTitle}>
                {title || "Untitled Book"}
              </div>
              <div className={styles.previewAuthor}>
                {authorName || "Author Name"}
              </div>

              <div className={styles.previewMetaBadges}>
                <span className={styles.previewStatusBadge}>Draft</span>

                {selectedGenre ? (
                  <span className={styles.previewBadge}>
                    <Tag size={10} /> {selectedGenre.name}
                  </span>
                ) : (
                  <span
                    className={styles.previewBadge}
                    style={{ opacity: 0.6 }}
                  >
                    Unassigned
                  </span>
                )}

                <span className={styles.previewBadge}>
                  <Globe size={10} />
                  {(languageOption === "other"
                    ? customLanguage || "en"
                    : languageOption
                  ).toUpperCase()}
                </span>
              </div>

              {shortDescription && (
                <p className={styles.previewDescSnippet}>{shortDescription}</p>
              )}
            </div>
          </div>
        </aside>
      </form>
    </div>
  );
}
