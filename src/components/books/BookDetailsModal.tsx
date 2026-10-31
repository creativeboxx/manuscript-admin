"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  X,
  BookOpen,
  Calendar,
  Globe,
  Tag,
  User,
  Shield,
  FileText,
  Image as ImageIcon,
  Clock,
  Edit,
  CheckCircle2,
  Archive,
  BarChart3,
} from "lucide-react";
import styles from "./books.module.css";
import { formatGenreDate } from "@/lib/utils/slug";
import {
  getSignedCoverUrlAction,
  updatePublicationStatusAction,
} from "@/app/dashboard/books/actions";
import type { BookWithGenre, PublicationStatus } from "@/lib/types/book";

interface BookDetailsModalProps {
  book: BookWithGenre | null;
  isOpen: boolean;
  onClose: () => void;
  onBookUpdated?: (updated: BookWithGenre) => void;
}

export function BookDetailsModal({
  book,
  isOpen,
  onClose,
  onBookUpdated,
}: BookDetailsModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  const [signedCoverUrl, setSignedCoverUrl] = useState<string | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState<boolean>(false);

  // Close on Escape key press
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  // Trap focus / lock background scroll
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  // Fetch signed cover URL when book is opened
  useEffect(() => {
    let isMounted = true;
    if (isOpen && book?.cover_path) {
      getSignedCoverUrlAction(book.cover_path).then((res) => {
        if (isMounted && res.success && res.url) {
          setSignedCoverUrl(res.url);
        }
      });
    }
    return () => {
      isMounted = false;
      setSignedCoverUrl(null);
    };
  }, [isOpen, book?.cover_path]);

  if (!isOpen || !book) return null;

  const initials = book.title
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

  const handleQuickStatusChange = async (newStatus: PublicationStatus) => {
    if (!book) return;
    setIsUpdatingStatus(true);
    try {
      const res = await updatePublicationStatusAction(book.id, newStatus);
      if (res.success && res.data) {
        if (onBookUpdated) onBookUpdated(res.data);
      }
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  return (
    <div
      className={styles.modalBackdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-book-title"
    >
      <div className={styles.modalCard} ref={modalRef}>
        {/* Header */}
        <div className={styles.modalHeader}>
          <div className={styles.modalTitleArea}>
            <span className={styles.modalSubtitle}>Book Catalogue Record</span>
            <h2 id="modal-book-title" className={styles.modalTitle}>
              {book.title}
            </h2>
          </div>
          <button
            type="button"
            className={styles.modalCloseBtn}
            onClick={onClose}
            aria-label="Close details"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className={styles.modalBody}>
          <div className={styles.modalTopGrid}>
            <div className={styles.modalCoverLarge}>
              {signedCoverUrl ? (
                <img
                  src={signedCoverUrl}
                  alt={`${book.title} cover`}
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    borderRadius: "var(--radius-sm)",
                  }}
                />
              ) : (
                <>
                  <BookOpen size={30} />
                  <span className={styles.coverPlaceholderText}>
                    {initials || "BOOK"}
                  </span>
                </>
              )}
            </div>

            <div className={styles.modalBookMeta}>
              <div className={styles.metaRow}>
                <span className={styles.metaLabel}>Author</span>
                <span
                  className={styles.metaValue}
                  style={{ display: "flex", alignItems: "center", gap: 6 }}
                >
                  <User size={14} color="var(--text-muted)" />
                  <strong>{book.author_name}</strong>
                </span>
              </div>

              <div className={styles.metaRow}>
                <span className={styles.metaLabel}>Publication Status</span>
                <div>
                  {book.publication_status === "published" && (
                    <span className={styles.statusBadgePublished}>
                      <span className={styles.statusDot} /> Published
                    </span>
                  )}
                  {book.publication_status === "draft" && (
                    <span className={styles.statusBadgeDraft}>
                      <span className={styles.statusDot} /> Draft
                    </span>
                  )}
                  {book.publication_status === "unpublished" && (
                    <span className={styles.statusBadgeUnpublished}>
                      <span className={styles.statusDot} /> Unpublished
                    </span>
                  )}
                </div>
              </div>

              <div className={styles.metaRow}>
                <span className={styles.metaLabel}>Genre Classification</span>
                <div>
                  {book.genre ? (
                    <span className={styles.genreBadge}>
                      <Tag size={12} /> {book.genre.name}
                    </span>
                  ) : (
                    <span
                      className={`${styles.genreBadge} ${styles.genreUnassigned}`}
                    >
                      Unassigned
                    </span>
                  )}
                </div>
              </div>

              <div className={styles.metaRow}>
                <span className={styles.metaLabel}>Language</span>
                <div>
                  <span className={styles.languageBadge}>
                    <Globe size={11} style={{ marginRight: 4 }} />
                    {book.language ? book.language.toUpperCase() : "NOT SPECIFIED"}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Synopsis */}
          <div className={styles.metaRow}>
            <span className={styles.metaLabel}>Synopsis / Description</span>
            <p
              style={{
                fontSize: "0.875rem",
                color: book.short_description
                  ? "var(--text-secondary)"
                  : "var(--text-muted)",
                lineHeight: 1.6,
                background: "var(--bg-surface-inset)",
                border: "1px solid var(--border-subtle)",
                borderRadius: "var(--radius-sm)",
                padding: "12px 14px",
                fontStyle: book.short_description ? "normal" : "italic",
              }}
            >
              {book.short_description ||
                "No synopsis or description provided for this catalogue record."}
            </p>
          </div>

          {/* Metadata Grid */}
          <div className={styles.modalDetailsGrid}>
            <div className={styles.metaRow}>
              <span className={styles.metaLabel}>
                <Calendar
                  size={12}
                  style={{ display: "inline", marginRight: 4 }}
                />
                Created At
              </span>
              <span className={styles.metaValue}>
                {formatGenreDate(book.created_at)}
              </span>
            </div>

            <div className={styles.metaRow}>
              <span className={styles.metaLabel}>
                <Clock
                  size={12}
                  style={{ display: "inline", marginRight: 4 }}
                />
                Last Updated
              </span>
              <span className={styles.metaValue}>
                {formatGenreDate(book.updated_at)}
              </span>
            </div>

            <div className={styles.metaRow}>
              <span className={styles.metaLabel}>Published At</span>
              <span className={styles.metaValue}>
                {formatGenreDate(book.published_at)}
              </span>
            </div>

            <div className={styles.metaRow}>
              <span className={styles.metaLabel}>Record ID</span>
              <span
                className={styles.metaValue}
                style={{
                  fontFamily: "monospace",
                  fontSize: "0.75rem",
                  color: "var(--text-muted)",
                  wordBreak: "break-all",
                }}
              >
                {book.id}
              </span>
            </div>
          </div>

          {/* Storage Paths Notice */}
          <div className={styles.modalStorageNotice}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                fontWeight: 600,
                color: "var(--text-primary)",
              }}
            >
              <Shield size={14} />
              <span>Storage Assets (Private Buckets)</span>
            </div>
            <div style={{ marginTop: 4 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <ImageIcon size={13} color="var(--text-muted)" />
                <span>Cover:</span>
                <span className={styles.modalStoragePath}>
                  {book.cover_path
                    ? `book-covers/${book.cover_path}`
                    : "None uploaded"}
                </span>
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  marginTop: 4,
                }}
              >
                <FileText size={13} color="var(--text-muted)" />
                <span>EPUB:</span>
                <span className={styles.modalStoragePath}>
                  {book.epub_path
                    ? `published-epubs/${book.epub_path}`
                    : "None uploaded"}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer with Quick Controls */}
        <div className={styles.modalFooter}>
          <div style={{ display: "flex", gap: 8 }}>
            {book.publication_status === "draft" && (
              <button
                type="button"
                className={styles.primaryBtn}
                style={{ padding: "6px 12px", fontSize: "0.75rem" }}
                onClick={() => handleQuickStatusChange("published")}
                disabled={isUpdatingStatus || !book.epub_path}
                title={
                  !book.epub_path
                    ? "EPUB manuscript is required to publish"
                    : "Publish book"
                }
              >
                <CheckCircle2 size={13} />
                <span>Publish</span>
              </button>
            )}

            {book.publication_status === "published" && (
              <>
                <Link
                  href={`/dashboard/analytics?bookId=${book.id}`}
                  className={styles.secondaryBtn}
                  style={{
                    padding: "6px 12px",
                    fontSize: "0.75rem",
                    textDecoration: "none",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    color: "#2dd4bf",
                    borderColor: "rgba(45, 212, 191, 0.3)",
                  }}
                  title="View reader telemetry analytics for this published book"
                >
                  <BarChart3 size={13} />
                  <span>View Reader Analytics</span>
                </Link>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  style={{ padding: "6px 12px", fontSize: "0.75rem" }}
                  onClick={() => handleQuickStatusChange("unpublished")}
                  disabled={isUpdatingStatus}
                >
                  <Archive size={13} />
                  <span>Unpublish</span>
                </button>
              </>
            )}

            <Link
              href={`/dashboard/books/${book.id}`}
              className={styles.primaryBtn}
              style={{
                padding: "6px 14px",
                fontSize: "0.75rem",
                textDecoration: "none",
              }}
            >
              <Edit size={13} />
              <span>Edit Book & Assets</span>
            </Link>
          </div>

          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
