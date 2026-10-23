"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Trash2, X, BookOpen } from "lucide-react";
import styles from "./genres.module.css";
import type { Genre } from "@/lib/types/genre";

interface DeleteGenreDialogProps {
  genre: Genre | null;
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (genre: Genre) => Promise<{ success: boolean; error?: string }>;
}

export function DeleteGenreDialog({
  genre,
  isOpen,
  onClose,
  onConfirm,
}: DeleteGenreDialogProps) {
  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Handle Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen && !isDeleting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isDeleting, onClose]);

  if (!isOpen || !genre) return null;

  const hasBooks = (genre.book_count ?? 0) > 0;

  const handleConfirm = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    setErrorMessage(null);

    try {
      const result = await onConfirm(genre);
      if (!result.success) {
        setIsDeleting(false);
        setErrorMessage(
          result.error ||
            "Failed to delete genre. If books reference this genre, deletion is blocked."
        );
      }
    } catch (err: unknown) {
      setIsDeleting(false);
      const msg = err instanceof Error ? err.message : "An unexpected error occurred.";
      setErrorMessage(msg);
    }
  };

  return (
    <div
      className={styles.modalBackdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isDeleting) {
          onClose();
        }
      }}
      role="presentation"
    >
      <div
        className={styles.modalDialog}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-dialog-title"
        aria-describedby="delete-dialog-desc"
        style={{ maxWidth: 480 }}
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
              <h2 id="delete-dialog-title" className={styles.modalTitle}>
                Delete Genre
              </h2>
            </div>
            <p className={styles.modalSubtitle} style={{ marginTop: 4 }}>
              Confirm deletion of taxonomy entry.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isDeleting}
            className={styles.modalCloseBtn}
            aria-label="Close dialog"
          >
            <X size={18} />
          </button>
        </div>

        <div className={styles.modalBody}>
          {errorMessage && (
            <div className={`${styles.alertBanner} ${styles.alertBannerDanger}`} role="alert">
              <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{errorMessage}</span>
            </div>
          )}

          <div id="delete-dialog-desc" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <p style={{ color: "var(--text-primary)", fontSize: "0.9375rem", lineHeight: 1.5 }}>
              Are you sure you want to permanently remove{" "}
              <strong style={{ color: "var(--text-primary)" }}>{genre.name}</strong> (
              <code
                style={{
                  color: "var(--text-secondary)",
                  fontFamily: "ui-monospace, monospace",
                  fontSize: "0.85em",
                }}
              >
                /{genre.slug}
              </code>
              )?
            </p>

            {hasBooks ? (
              <div className={`${styles.alertBanner} ${styles.alertBannerWarning}`}>
                <BookOpen size={18} style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  <strong>Referenced by catalog:</strong> This genre is currently assigned to{" "}
                  <strong>{genre.book_count}</strong> book
                  {(genre.book_count ?? 0) === 1 ? "" : "s"}. In accordance with catalog
                  integrity policies, deletion will be blocked by foreign-key constraints until all
                  associated books are reassigned or deleted.
                </div>
              </div>
            ) : (
              <div className={`${styles.alertBanner} ${styles.alertBannerWarning}`}>
                <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  <strong>Catalog Protection:</strong> If any books in the catalog reference this
                  genre, deletion will be safely rejected by the database. No book records will be
                  cascaded or altered.
                </div>
              </div>
            )}
          </div>
        </div>

        <div className={styles.modalFooter}>
          <button
            type="button"
            onClick={onClose}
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
            ) : (
              <>
                <Trash2 size={15} />
                <span>Delete Genre</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
