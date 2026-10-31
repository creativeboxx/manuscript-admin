"use client";

import { useState, useRef, useTransition, useCallback } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  Image as ImageIcon,
  FileText,
  UploadCloud,
  Download,
  Calendar,
  Clock,
  Globe,
  Tag,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  X,
  RefreshCw,
  Sparkles,
  Archive,
  FileEdit,
  BarChart3,
} from "lucide-react";
import styles from "./bookEditor.module.css";
import { ToastNotification, type ToastMessage } from "@/components/genres/ToastNotification";
import { formatGenreDate } from "@/lib/utils/slug";
import {
  updateBookMetadataAction,
  replaceBookCoverAction,
  replaceBookEpubAction,
  updatePublicationStatusAction,
  getSignedEpubDownloadUrlAction,
} from "@/app/dashboard/books/actions";
import { createClient } from "@/lib/supabase/client";
import { validateEpub } from "@/lib/validation/epub";
import { validateCoverImage } from "@/lib/validation/cover";
import { buildBookStoragePath, STORAGE_BUCKETS } from "@/lib/utils/storage";
import type {
  BookWithGenre,
  PublicationStatus,
  BookFieldErrors,
} from "@/lib/types/book";
import type { Genre } from "@/lib/types/genre";

interface BookEditorProps {
  initialBook: BookWithGenre;
  initialSignedCoverUrl: string | null;
  genres: Genre[];
}

export function BookEditor({
  initialBook,
  initialSignedCoverUrl,
  genres,
}: BookEditorProps) {
  const [book, setBook] = useState<BookWithGenre>(initialBook);
  const [signedCoverUrl, setSignedCoverUrl] = useState<string | null>(
    initialSignedCoverUrl
  );

  // Form state
  const [title, setTitle] = useState(book.title);
  const [authorName, setAuthorName] = useState(book.author_name);
  const [shortDescription, setShortDescription] = useState(
    book.short_description || ""
  );
  const [genreId, setGenreId] = useState(book.genre_id || "");
  const [language, setLanguage] = useState(book.language || "en");

  // Status & loading
  const [isSavingMetadata, setIsSavingMetadata] = useState(false);
  const [isReplacingCover, setIsReplacingCover] = useState(false);
  const [isReplacingEpub, setIsReplacingEpub] = useState(false);
  const [isDownloadingEpub, setIsDownloadingEpub] = useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<BookFieldErrors>({});

  // Publication confirmation modal state
  const [pendingStatusChange, setPendingStatusChange] = useState<PublicationStatus | null>(null);

  // Hidden file input refs
  const coverFileRef = useRef<HTMLInputElement>(null);
  const epubFileRef = useRef<HTMLInputElement>(null);

  // Toast notifications
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [, startTransition] = useTransition();

  const addToast = useCallback((type: "success" | "error", text: string) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, type, text }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Handle Save Metadata
  const handleSaveMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});

    const errors: BookFieldErrors = {};
    if (!title.trim()) errors.title = "Book title is required.";
    if (!authorName.trim()) errors.author_name = "Author name is required.";

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setIsSavingMetadata(true);
    startTransition(async () => {
      try {
        const res = await updateBookMetadataAction(book.id, {
          title: title.trim(),
          author_name: authorName.trim(),
          short_description: shortDescription.trim() || null,
          genre_id: genreId || null,
          language: language.trim().toLowerCase(),
        });

        if (!res.success) {
          if (res.fieldErrors) setFieldErrors(res.fieldErrors);
          addToast("error", res.error || "Failed to update book metadata.");
        } else if (res.data) {
          setBook(res.data);
          addToast("success", "Book metadata successfully saved.");
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Error saving metadata";
        addToast("error", msg);
      } finally {
        setIsSavingMetadata(false);
      }
    });
  };

  // Handle Replace Cover File via direct Supabase Storage upload
  const handleCoverFileSelected = async (file: File) => {
    if (!file) return;

    setIsReplacingCover(true);
    let uploadedCoverPath: string | null = null;
    const supabase = createClient();

    try {
      // 1. Binary validation
      const arrayBuffer = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuffer);
      const validation = validateCoverImage(bytes, file.name);

      if (!validation.valid) {
        addToast("error", validation.error || "Invalid cover image file.");
        setIsReplacingCover(false);
        if (coverFileRef.current) coverFileRef.current.value = "";
        return;
      }

      // 2. Direct upload to book-covers
      const newCoverPath = buildBookStoragePath(book.id, "cover", file.name);
      const { error: uploadError } = await supabase.storage
        .from(STORAGE_BUCKETS.BOOK_COVERS)
        .upload(newCoverPath, file, {
          contentType: validation.mimeType || "image/jpeg",
          upsert: true,
        });

      if (uploadError) {
        addToast("error", `Cover upload failed: ${uploadError.message}`);
        setIsReplacingCover(false);
        if (coverFileRef.current) coverFileRef.current.value = "";
        return;
      }
      uploadedCoverPath = newCoverPath;

      // 3. Update database record with new cover path (wrapped in startTransition)
      startTransition(async () => {
        try {
          const res = await replaceBookCoverAction(book.id, { coverPath: newCoverPath });
          if (!res.success) {
            // Rollback uploaded file
            await supabase.storage.from(STORAGE_BUCKETS.BOOK_COVERS).remove([newCoverPath]);
            addToast("error", res.error || "Failed to replace cover image.");
          } else if (res.data) {
            setBook(res.data);
            if (res.signedCoverUrl) {
              setSignedCoverUrl(res.signedCoverUrl);
            }
            addToast("success", "Cover image replaced successfully.");
          }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : "Error updating cover record";
          addToast("error", msg);
        } finally {
          setIsReplacingCover(false);
          if (coverFileRef.current) coverFileRef.current.value = "";
        }
      });
    } catch (err: unknown) {
      if (uploadedCoverPath) {
        try {
          await supabase.storage.from(STORAGE_BUCKETS.BOOK_COVERS).remove([uploadedCoverPath]);
        } catch {}
      }
      const msg = err instanceof Error ? err.message : "Error uploading cover";
      addToast("error", msg);
      setIsReplacingCover(false);
      if (coverFileRef.current) coverFileRef.current.value = "";
    }
  };

  // Handle Replace EPUB File via direct Supabase Storage upload
  const handleEpubFileSelected = async (file: File) => {
    if (!file) return;

    setIsReplacingEpub(true);
    let uploadedEpubPath: string | null = null;
    const supabase = createClient();

    try {
      // 1. Binary validation
      const arrayBuffer = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuffer);
      const validation = await validateEpub(bytes, file.name);

      if (!validation.valid) {
        addToast("error", validation.error || "Invalid EPUB file.");
        setIsReplacingEpub(false);
        if (epubFileRef.current) epubFileRef.current.value = "";
        return;
      }

      // 2. Direct upload to published-epubs
      const newEpubPath = buildBookStoragePath(book.id, "epub", file.name);
      const { error: uploadError } = await supabase.storage
        .from(STORAGE_BUCKETS.PUBLISHED_EPUBS)
        .upload(newEpubPath, file, {
          contentType: "application/epub+zip",
          upsert: true,
        });

      if (uploadError) {
        addToast("error", `EPUB upload failed: ${uploadError.message}`);
        setIsReplacingEpub(false);
        if (epubFileRef.current) epubFileRef.current.value = "";
        return;
      }
      uploadedEpubPath = newEpubPath;

      // 3. Update database record with new EPUB path (wrapped in startTransition)
      startTransition(async () => {
        try {
          const res = await replaceBookEpubAction(book.id, { epubPath: newEpubPath });
          if (!res.success) {
            // Rollback uploaded file
            await supabase.storage.from(STORAGE_BUCKETS.PUBLISHED_EPUBS).remove([newEpubPath]);
            addToast("error", res.error || "Failed to replace EPUB manuscript.");
          } else if (res.data) {
            setBook(res.data);
            addToast("success", "EPUB manuscript validated and replaced successfully.");
          }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : "Error updating EPUB record";
          addToast("error", msg);
        } finally {
          setIsReplacingEpub(false);
          if (epubFileRef.current) epubFileRef.current.value = "";
        }
      });
    } catch (err: unknown) {
      if (uploadedEpubPath) {
        try {
          await supabase.storage.from(STORAGE_BUCKETS.PUBLISHED_EPUBS).remove([uploadedEpubPath]);
        } catch {}
      }
      const msg = err instanceof Error ? err.message : "Error uploading EPUB";
      addToast("error", msg);
      setIsReplacingEpub(false);
      if (epubFileRef.current) epubFileRef.current.value = "";
    }
  };

  // Handle Download EPUB (Admin Preview)
  const handleDownloadEpub = async () => {
    setIsDownloadingEpub(true);
    try {
      const res = await getSignedEpubDownloadUrlAction(book.id);
      if (!res.success || !res.url) {
        addToast("error", res.error || "Failed to generate EPUB download link.");
      } else {
        window.open(res.url, "_blank");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Download error";
      addToast("error", msg);
    } finally {
      setIsDownloadingEpub(false);
    }
  };

  // Execute confirmed publication status change
  const handleConfirmStatusChange = async () => {
    if (!pendingStatusChange) return;

    const targetStatus = pendingStatusChange;
    setIsUpdatingStatus(true);

    try {
      const res = await updatePublicationStatusAction(book.id, targetStatus);
      if (!res.success) {
        addToast("error", res.error || "Failed to update publication status.");
      } else if (res.data) {
        setBook(res.data);
        const actionLabel =
          targetStatus === "published"
            ? "published"
            : targetStatus === "unpublished"
            ? "unpublished"
            : "reverted to draft";
        addToast("success", `Book successfully ${actionLabel}.`);
        setPendingStatusChange(null);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Status update error";
      addToast("error", msg);
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const initials = book.title
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

  return (
    <div className={styles.container}>
      {/* Toast Notification Container */}
      <ToastNotification toasts={toasts} onDismiss={dismissToast} />

      {/* Hidden file inputs for asset replacement */}
      <input
        ref={coverFileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        style={{ display: "none" }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleCoverFileSelected(file);
        }}
      />
      <input
        ref={epubFileRef}
        type="file"
        accept=".epub,application/epub+zip"
        style={{ display: "none" }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleEpubFileSelected(file);
        }}
      />

      {/* Back Link */}
      <div>
        <Link href="/dashboard/books" className={styles.backLink}>
          <ArrowLeft size={14} />
          <span>Back to Books Catalogue</span>
        </Link>
      </div>

      {/* Header Card with Publication Controls */}
      <div className={styles.headerCard}>
        <div className={styles.headerTitleArea}>
          <div className={styles.titleRow}>
            <h1 className={styles.title}>{book.title}</h1>

            {/* Status Badges */}
            {book.publication_status === "published" && (
              <span className={styles.badgePublished}>
                <span className={styles.statusDot} />
                Published
              </span>
            )}
            {book.publication_status === "draft" && (
              <span className={styles.badgeDraft}>
                <span className={styles.statusDot} />
                Draft
              </span>
            )}
            {book.publication_status === "unpublished" && (
              <span className={styles.badgeUnpublished}>
                <span className={styles.statusDot} />
                Unpublished
              </span>
            )}
          </div>

          <div className={styles.authorText}>
            <span>By {book.author_name}</span>
            {book.genre && (
              <>
                <span>·</span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <Tag size={12} /> {book.genre.name}
                </span>
              </>
            )}
            <span>·</span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <Globe size={12} /> {book.language ? book.language.toUpperCase() : "EN"}
            </span>
          </div>
        </div>

        {/* Publication Control Actions */}
        <div className={styles.headerActions}>
          {book.publication_status === "draft" && (
            <button
              type="button"
              className={styles.publishBtn}
              onClick={() => setPendingStatusChange("published")}
              disabled={isUpdatingStatus}
            >
              <CheckCircle2 size={15} />
              <span>Publish Book</span>
            </button>
          )}

          {book.publication_status === "published" && (
            <>
              <Link
                href={`/dashboard/analytics?bookId=${book.id}`}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "0.5rem 0.875rem",
                  borderRadius: "0.5rem",
                  fontSize: "0.8125rem",
                  fontWeight: 600,
                  textDecoration: "none",
                  background: "rgba(45, 212, 191, 0.1)",
                  border: "1px solid rgba(45, 212, 191, 0.25)",
                  color: "#2dd4bf",
                  transition: "all 0.15s ease",
                }}
                title="View reader telemetry analytics for this published book"
              >
                <BarChart3 size={15} />
                <span>Reader Analytics</span>
              </Link>
              <button
                type="button"
                className={styles.unpublishBtn}
                onClick={() => setPendingStatusChange("unpublished")}
                disabled={isUpdatingStatus}
              >
                <Archive size={15} />
                <span>Unpublish</span>
              </button>
              <button
                type="button"
                className={styles.draftBtn}
                onClick={() => setPendingStatusChange("draft")}
                disabled={isUpdatingStatus}
              >
                <FileEdit size={14} />
                <span>Revert to Draft</span>
              </button>
            </>
          )}

          {book.publication_status === "unpublished" && (
            <>
              <button
                type="button"
                className={styles.publishBtn}
                onClick={() => setPendingStatusChange("published")}
                disabled={isUpdatingStatus}
              >
                <CheckCircle2 size={15} />
                <span>Re-Publish</span>
              </button>
              <button
                type="button"
                className={styles.draftBtn}
                onClick={() => setPendingStatusChange("draft")}
                disabled={isUpdatingStatus}
              >
                <FileEdit size={14} />
                <span>Move to Draft</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Grid: Left = Assets, Right = Metadata Form */}
      <div className={styles.mainGrid}>
        {/* Left Column: Private Storage Assets */}
        <div className={styles.assetColumn}>
          {/* Cover Asset Card */}
          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <span className={styles.cardTitle}>
                <ImageIcon size={15} />
                Cover Image
              </span>
              <span className="badge-neutral" style={{ fontSize: "0.6875rem" }}>
                Private Bucket
              </span>
            </div>

            <div className={styles.coverContainer}>
              <div className={styles.coverImageWrapper}>
                {signedCoverUrl ? (
                  <img
                    src={signedCoverUrl}
                    alt={`${book.title} cover`}
                    className={styles.coverImage}
                  />
                ) : (
                  <div className={styles.coverPlaceholder}>
                    <BookOpen size={30} />
                    <span style={{ fontSize: "0.8125rem", fontWeight: 700 }}>
                      {initials}
                    </span>
                  </div>
                )}
              </div>

              <div className={styles.pathBox}>
                {book.cover_path
                  ? `book-covers/${book.cover_path}`
                  : "No cover uploaded"}
              </div>

              <button
                type="button"
                className={styles.assetActionBtn}
                onClick={() => coverFileRef.current?.click()}
                disabled={isReplacingCover}
              >
                {isReplacingCover ? (
                  <>
                    <RefreshCw
                      size={14}
                      style={{ animation: "spin 0.8s linear infinite" }}
                    />
                    <span>Uploading New Cover...</span>
                  </>
                ) : (
                  <>
                    <UploadCloud size={14} />
                    <span>Replace Cover Asset</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* EPUB Manuscript Asset Card */}
          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <span className={styles.cardTitle}>
                <FileText size={15} />
                EPUB Manuscript
              </span>
              <span className="badge-neutral" style={{ fontSize: "0.6875rem" }}>
                published-epubs
              </span>
            </div>

            <div className={styles.epubBox}>
              <div className={styles.epubMetaRow}>
                <ShieldCheck size={15} />
                <span>EPUB Container Verified</span>
              </div>

              <div className={styles.pathBox}>
                {book.epub_path
                  ? `published-epubs/${book.epub_path}`
                  : "No EPUB uploaded"}
              </div>

              {book.epub_path && (
                <button
                  type="button"
                  className={styles.assetActionBtn}
                  onClick={handleDownloadEpub}
                  disabled={isDownloadingEpub}
                >
                  {isDownloadingEpub ? (
                    <>
                      <RefreshCw
                        size={14}
                        style={{ animation: "spin 0.8s linear infinite" }}
                      />
                      <span>Generating Signed URL...</span>
                    </>
                  ) : (
                    <>
                      <Download size={14} />
                      <span>Download (Admin Signed URL)</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                className={styles.assetActionBtn}
                onClick={() => epubFileRef.current?.click()}
                disabled={isReplacingEpub}
              >
                {isReplacingEpub ? (
                  <>
                    <RefreshCw
                      size={14}
                      style={{ animation: "spin 0.8s linear infinite" }}
                    />
                    <span>Validating & Uploading EPUB...</span>
                  </>
                ) : (
                  <>
                    <UploadCloud size={14} />
                    <span>Replace EPUB File</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Book Metadata Editor Form */}
        <form onSubmit={handleSaveMetadata} className={styles.editorForm}>
          <div className={styles.cardHeader} style={{ paddingBottom: 10 }}>
            <span className={styles.cardTitle}>
              <Sparkles size={15} />
              Metadata & Classification
            </span>
            <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
              ID: {book.id.slice(0, 8)}...
            </span>
          </div>

          <div className={styles.grid2}>
            {/* Title */}
            <div className={styles.field}>
              <div className={styles.fieldHeader}>
                <label className={styles.label}>Book Title</label>
                <span className={styles.charCounter}>{title.length}/255</span>
              </div>
              <input
                type="text"
                value={title}
                maxLength={255}
                onChange={(e) => setTitle(e.target.value)}
                className={styles.input}
                disabled={isSavingMetadata}
                required
              />
              {fieldErrors.title && (
                <span className={styles.fieldError}>
                  <AlertTriangle size={12} /> {fieldErrors.title}
                </span>
              )}
            </div>

            {/* Author */}
            <div className={styles.field}>
              <div className={styles.fieldHeader}>
                <label className={styles.label}>Primary Author / Creator</label>
                <span className={styles.charCounter}>{authorName.length}/255</span>
              </div>
              <input
                type="text"
                value={authorName}
                maxLength={255}
                onChange={(e) => setAuthorName(e.target.value)}
                className={styles.input}
                disabled={isSavingMetadata}
                required
              />
              {fieldErrors.author_name && (
                <span className={styles.fieldError}>
                  <AlertTriangle size={12} /> {fieldErrors.author_name}
                </span>
              )}
            </div>
          </div>

          <div className={styles.grid2}>
            {/* Genre */}
            <div className={styles.field}>
              <label className={styles.label}>Genre Classification</label>
              <select
                value={genreId}
                onChange={(e) => setGenreId(e.target.value)}
                className={styles.select}
                disabled={isSavingMetadata}
              >
                <option value="">Unassigned / Select genre...</option>
                {genres.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Language */}
            <div className={styles.field}>
              <label className={styles.label}>Language Code (e.g. en, es, fr)</label>
              <input
                type="text"
                value={language}
                maxLength={10}
                onChange={(e) => setLanguage(e.target.value)}
                className={styles.input}
                disabled={isSavingMetadata}
                required
              />
              {fieldErrors.language && (
                <span className={styles.fieldError}>
                  <AlertTriangle size={12} /> {fieldErrors.language}
                </span>
              )}
            </div>
          </div>

          {/* Synopsis */}
          <div className={styles.field}>
            <div className={styles.fieldHeader}>
              <label className={styles.label}>Short Synopsis / Description</label>
              <span className={styles.charCounter}>
                {shortDescription.length}/2000
              </span>
            </div>
            <textarea
              rows={5}
              value={shortDescription}
              maxLength={2000}
              onChange={(e) => setShortDescription(e.target.value)}
              className={styles.textarea}
              placeholder="Book synopsis or overview..."
              disabled={isSavingMetadata}
            />
            {fieldErrors.short_description && (
              <span className={styles.fieldError}>
                <AlertTriangle size={12} /> {fieldErrors.short_description}
              </span>
            )}
          </div>

          {/* Audit Info */}
          <div className={styles.auditGrid}>
            <div className={styles.auditItem}>
              <span className={styles.auditLabel}>
                <Calendar size={11} style={{ display: "inline", marginRight: 4 }} />
                Created At
              </span>
              <span className={styles.auditValue}>
                {formatGenreDate(book.created_at)}
              </span>
            </div>

            <div className={styles.auditItem}>
              <span className={styles.auditLabel}>
                <Clock size={11} style={{ display: "inline", marginRight: 4 }} />
                Last Updated
              </span>
              <span className={styles.auditValue}>
                {formatGenreDate(book.updated_at)}
              </span>
            </div>

            <div className={styles.auditItem}>
              <span className={styles.auditLabel}>
                <CheckCircle2 size={11} style={{ display: "inline", marginRight: 4 }} />
                Published At
              </span>
              <span className={styles.auditValue}>
                {formatGenreDate(book.published_at)}
              </span>
            </div>
          </div>

          {/* Form Footer */}
          <div className={styles.formFooter}>
            <button
              type="submit"
              disabled={isSavingMetadata}
              className={styles.saveBtn}
            >
              {isSavingMetadata ? (
                <>
                  <RefreshCw
                    size={15}
                    style={{ animation: "spin 0.8s linear infinite" }}
                  />
                  <span>Saving Metadata...</span>
                </>
              ) : (
                <span>Save Changes</span>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Confirmation Modal for Publication Status Change */}
      {pendingStatusChange && (
        <div
          className={styles.modalBackdrop}
          onClick={(e) => {
            if (e.target === e.currentTarget && !isUpdatingStatus) {
              setPendingStatusChange(null);
            }
          }}
          role="dialog"
          aria-modal="true"
        >
          <div className={styles.modalCard}>
            <div className={styles.modalHeader}>
              <h2 className={styles.modalTitle}>
                {pendingStatusChange === "published"
                  ? "Publish This Book?"
                  : pendingStatusChange === "unpublished"
                  ? "Unpublish This Book?"
                  : "Revert Book to Draft?"}
              </h2>
              <button
                type="button"
                className={styles.modalCloseBtn}
                onClick={() => setPendingStatusChange(null)}
                disabled={isUpdatingStatus}
                aria-label="Cancel"
              >
                <X size={18} />
              </button>
            </div>

            <div className={styles.modalBody}>
              {pendingStatusChange === "published" && (
                <p>
                  Publishing <strong>&ldquo;{book.title}&rdquo;</strong> will make
                  it visible in the reader catalogue. Readers with authorized
                  access will be able to request ephemeral download tokens to
                  read the EPUB from private storage.
                </p>
              )}

              {pendingStatusChange === "unpublished" && (
                <p>
                  Unpublishing <strong>&ldquo;{book.title}&rdquo;</strong> will
                  immediately remove it from active reader catalogues and block
                  new reader download requests. The EPUB manuscript remains safely
                  archived in private storage.
                </p>
              )}

              {pendingStatusChange === "draft" && (
                <p>
                  Reverting <strong>&ldquo;{book.title}&rdquo;</strong> to draft
                  status will reset its publication status and clear the
                  publication timestamp.
                </p>
              )}
            </div>

            <div className={styles.modalFooter}>
              <button
                type="button"
                className={styles.cancelModalBtn}
                onClick={() => setPendingStatusChange(null)}
                disabled={isUpdatingStatus}
              >
                Cancel
              </button>

              <button
                type="button"
                className={`${styles.confirmModalBtn} ${
                  pendingStatusChange === "unpublished"
                    ? styles.confirmModalBtnDanger
                    : ""
                }`}
                onClick={handleConfirmStatusChange}
                disabled={isUpdatingStatus}
              >
                {isUpdatingStatus ? (
                  <span>Updating Status...</span>
                ) : pendingStatusChange === "published" ? (
                  <span>Confirm & Publish</span>
                ) : pendingStatusChange === "unpublished" ? (
                  <span>Confirm Unpublish</span>
                ) : (
                  <span>Confirm Revert to Draft</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
