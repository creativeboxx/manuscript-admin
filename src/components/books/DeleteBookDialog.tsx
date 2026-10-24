"use client";

import { useEffect, useState, useCallback } from "react";
import { AlertTriangle, Trash2, X, BookOpen, AlertCircle } from "lucide-react";
import styles from "./books.module.css";
import type { BookWithGenre, Book, DeleteBookResponse } from "@/lib/types/book";

interface DeleteBookDialogProps {
  book: BookWithGenre | Book | null;
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (
    book: BookWithGenre | Book
  ) => Promise<DeleteBookResponse>;
}

export function DeleteBookDialog({
  book,
  isOpen,
  onClose,
  onConfirm,
}: DeleteBookDialogProps) {
  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [recoveryRecommendation, setRecoveryRecommendation] = useState<string | null>(null);
  const [isPartialCleanup, setIsPartialCleanup] = useState(false);

  const handleClose = useCallback(() => {
    if (isDeleting) return;
    setErrorMessage(null);
    setRecoveryRecommendation(null);
    setIsPartialCleanup(false);
    onClose();
  }, [isDeleting, onClose]);

  // Handle Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen && !isDeleting) {
        handleClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isDeleting, handleClose]);

  // Lock background scroll when open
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

  if (!isOpen || !book) return null;

  const isPublished = book.publication_status === "published";

  const handleConfirm = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    setErrorMessage(null);
    setRecoveryRecommendation(null);
    setIsPartialCleanup(false);

    try {
      const result = await onConfirm(book);
      if (!result.success) {
        setIsDeleting(false);
        setErrorMessage(
          result.error ||
            "Failed to delete book record and associated storage assets."
        );
        if (result.recoveryRecommendation) {
          setRecoveryRecommendation(result.recoveryRecommendation);
        }
        if (result.partialCleanup) {
          setIsPartialCleanup(true);
        }
      }
    } catch (err: unknown) {
      setIsDeleting(false);
      const msg =
        err instanceof Error
          ? err.message
          : "An unexpected communication error occurred.";
      setErrorMessage(msg);
    }
  };

  return (
    <div
      className={styles.modalBackdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isDeleting) {
          handleClose();
        }
      }}
      role="presentation"
    >
      <div
        className={styles.modalDialog}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-book-dialog-title"
        aria-describedby="delete-book-dialog-desc"
      >
        <div className={styles.modalHeader}>
          <div className={styles.modalTitleArea}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: "50%",
                  background: "rgba(244, 63, 94, 0.12)",
                  color: "var(--accent-rose)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <AlertTriangle size={18} />
              </div>
              <h2 id="delete-book-dialog-title" className={styles.modalTitle}>
                Delete Book
              </h2>
            </div>
            <p className={styles.modalSubtitle} style={{ marginTop: 4 }}>
              Permanent catalog and storage deletion.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isDeleting}
            className={styles.modalCloseBtn}
            aria-label="Close dialog"
          >
            <X size={18} />
          </button>
        </div>

        <div className={styles.modalBody}>
          {errorMessage && (
            <div
              className={`${styles.alertBanner} ${styles.alertBannerDanger}`}
              role="alert"
            >
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <div style={{ display: "flex", flexDirection: "column", gap: 6, width: "100%" }}>
                <span>{errorMessage}</span>
                {recoveryRecommendation && (
                  <div
                    style={{
                      background: "rgba(0, 0, 0, 0.05)",
                      padding: "6px 8px",
                      borderRadius: "var(--radius-xs)",
                      fontSize: "0.75rem",
                      lineHeight: 1.4,
                      color: "#7f1d1d",
                    }}
                  >
                    <strong>Action:</strong> {recoveryRecommendation}
                  </div>
                )}
                {isPartialCleanup && (
                  <div
                    style={{
                      fontSize: "0.75rem",
                      lineHeight: 1.4,
                      color: "#991b1b",
                      opacity: 0.9,
                    }}
                  >
                    <em>Note: Storage files have been partially removed. Retrying deletion is safe and idempotent.</em>
                  </div>
                )}
              </div>
            </div>
          )}

          <div
            id="delete-book-dialog-desc"
            style={{ display: "flex", flexDirection: "column", gap: 12 }}
          >
            <p
              style={{
                color: "var(--text-primary)",
                fontSize: "0.9375rem",
                lineHeight: 1.5,
              }}
            >
              Are you sure you want to permanently delete{" "}
              <strong style={{ color: "var(--text-primary)" }}>
                &ldquo;{book.title}&rdquo;
              </strong>{" "}
              by {book.author_name}?
            </p>

            <div
              className={`${styles.alertBanner} ${styles.alertBannerDanger}`}
            >
              <AlertTriangle
                size={18}
                style={{ flexShrink: 0, marginTop: 1 }}
              />
              <div>
                <strong>Permanent Deletion:</strong> This action cannot be
                undone. The book record will be completely removed from the
                catalogue, and all private manuscript (EPUB) and cover image
                files stored in Supabase Storage will be purged.
              </div>
            </div>

            {isPublished && (
              <div
                className={`${styles.alertBanner} ${styles.alertBannerWarning}`}
              >
                <BookOpen size={18} style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  <strong>Live Catalog Notice:</strong> This volume is currently
                  marked as <strong>Published</strong> and active for readers.
                  Deleting it will immediately revoke reader access and remove it
                  from mobile client catalogue feeds.
                </div>
              </div>
            )}
          </div>
        </div>

        <div className={styles.modalFooter}>
          <button
            type="button"
            onClick={handleClose}
            disabled={isDeleting}
            className={styles.secondaryBtn}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isDeleting}
            className={styles.dangerBtn}
          >
            {isDeleting ? (
              <>
                <div className={styles.spinner} />
                <span>Deleting...</span>
              </>
            ) : errorMessage ? (
              <>
                <Trash2 size={15} />
                <span>Retry Deletion</span>
              </>
            ) : (
              <>
                <Trash2 size={15} />
                <span>Delete Book</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
