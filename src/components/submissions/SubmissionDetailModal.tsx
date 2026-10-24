"use client";

import { useEffect, useCallback } from "react";
import { X, FileText, Calendar, User, Info, FileCheck, Image as ImageIcon } from "lucide-react";
import styles from "./submissions.module.css";
import type { Submission } from "@/lib/types/submission";
import { formatSubmissionDate } from "@/lib/submissions/query";

interface SubmissionDetailModalProps {
  submission: Submission | null;
  isOpen: boolean;
  onClose: () => void;
}

export function SubmissionDetailModal({
  submission,
  isOpen,
  onClose,
}: SubmissionDetailModalProps) {
  const handleClose = useCallback(() => {
    onClose();
  }, [onClose]);

  // Handle Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        handleClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, handleClose]);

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

  if (!isOpen || !submission) return null;

  const renderStatusBadge = (status: Submission["review_status"]) => {
    switch (status) {
      case "pending":
        return (
          <span className={`${styles.badge} ${styles.badgePending}`}>
            <span className={styles.badgeDot} />
            Pending Review
          </span>
        );
      case "approved":
        return (
          <span className={`${styles.badge} ${styles.badgeApproved}`}>
            <span className={styles.badgeDot} />
            Approved
          </span>
        );
      case "rejected":
        return (
          <span className={`${styles.badge} ${styles.badgeRejected}`}>
            <span className={styles.badgeDot} />
            Rejected
          </span>
        );
      default:
        return (
          <span className={styles.badge}>
            <span className={styles.badgeDot} />
            {status}
          </span>
        );
    }
  };

  const displayTitle = submission.title || "Untitled Manuscript";
  const displayAuthor = submission.author_name || "Unknown Author";

  return (
    <div
      className={styles.modalBackdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleClose();
        }
      }}
      role="presentation"
    >
      <div
        className={styles.modalDialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="submission-detail-title"
        aria-describedby="submission-detail-desc"
      >
        <div className={styles.modalHeader}>
          <div className={styles.modalTitleArea}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: "50%",
                  background: "var(--bg-hover)",
                  color: "var(--text-primary)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <FileCheck size={18} />
              </div>
              <h2 id="submission-detail-title" className={styles.modalTitle}>
                Submission Details
              </h2>
            </div>
            <p className={styles.modalSubtitle} style={{ marginTop: 2 }}>
              Read-only inspection of author manuscript metadata.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className={styles.modalCloseBtn}
            aria-label="Close dialog"
          >
            <X size={18} />
          </button>
        </div>

        <div className={styles.modalBody} id="submission-detail-desc">
          {/* Header Card / Title & Status */}
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "space-between",
              gap: 12,
              padding: "12px 14px",
              background: "var(--bg-app)",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <div>
              <h3
                style={{
                  fontSize: "1rem",
                  fontWeight: 700,
                  color: "var(--text-primary)",
                  margin: "0 0 2px 0",
                }}
              >
                {displayTitle}
              </h3>
              <p
                style={{
                  fontSize: "0.8125rem",
                  color: "var(--text-muted)",
                  margin: 0,
                }}
              >
                by <strong style={{ color: "var(--text-secondary)" }}>{displayAuthor}</strong>
              </p>
            </div>
            <div>{renderStatusBadge(submission.review_status)}</div>
          </div>

          {/* Submission Info Grid */}
          <div className={styles.detailGrid}>
            <div className={styles.detailField}>
              <span className={styles.detailLabel}>Submitted Date</span>
              <div
                style={{ display: "flex", alignItems: "center", gap: 6 }}
                className={styles.detailValue}
              >
                <Calendar size={14} color="var(--text-muted)" />
                <span>{formatSubmissionDate(submission.created_at)}</span>
              </div>
            </div>

            <div className={styles.detailField}>
              <span className={styles.detailLabel}>Original Filename</span>
              <div
                style={{ display: "flex", alignItems: "center", gap: 6 }}
                className={styles.detailValue}
              >
                <FileText size={14} color="var(--text-muted)" />
                <span className={styles.filenameTag}>
                  {submission.original_filename}
                </span>
              </div>
            </div>

            <div className={styles.detailField}>
              <span className={styles.detailLabel}>Private EPUB Path</span>
              <div
                style={{ display: "flex", alignItems: "center", gap: 6 }}
                className={styles.detailValue}
              >
                <FileText size={14} color="var(--text-muted)" />
                <span className={styles.detailValueMono}>
                  {submission.private_epub_path}
                </span>
              </div>
            </div>

            <div className={styles.detailField}>
              <span className={styles.detailLabel}>Private Cover Path</span>
              <div
                style={{ display: "flex", alignItems: "center", gap: 6 }}
                className={styles.detailValue}
              >
                <ImageIcon size={14} color="var(--text-muted)" />
                <span className={styles.detailValueMono}>
                  {submission.private_cover_path || "None provided"}
                </span>
              </div>
            </div>

            <div className={styles.detailField}>
              <span className={styles.detailLabel}>Submission ID</span>
              <span className={styles.detailValueMono}>{submission.id}</span>
            </div>

            <div className={styles.detailField}>
              <span className={styles.detailLabel}>Submitter User ID</span>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <User size={12} color="var(--text-muted)" />
                <span className={styles.detailValueMono}>
                  {submission.user_id}
                </span>
              </div>
            </div>
          </div>

          {/* Description Section */}
          <div className={styles.detailSection}>
            <span className={styles.detailLabel}>Synopsis / Description</span>
            <div className={styles.detailDesc}>
              {submission.description || (
                <em style={{ color: "var(--text-muted)" }}>
                  No description provided by author.
                </em>
              )}
            </div>
          </div>

          {/* Reviewer Information (if available) */}
          {(submission.reviewed_at || submission.review_notes) && (
            <div className={styles.detailSection}>
              <span className={styles.detailLabel}>Editorial Review Notes</span>
              {submission.review_notes ? (
                <div className={styles.notesBox}>
                  {submission.review_notes}
                </div>
              ) : (
                <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                  No review notes recorded.
                </div>
              )}
              {submission.reviewed_at && (
                <div
                  style={{
                    fontSize: "0.75rem",
                    color: "var(--text-muted)",
                    marginTop: 4,
                  }}
                >
                  Reviewed on {formatSubmissionDate(submission.reviewed_at)}
                  {submission.reviewed_by ? ` by admin (${submission.reviewed_by.slice(0, 8)}...)` : ""}
                </div>
              )}
            </div>
          )}

          {/* Milestone notice box */}
          <div className={styles.noticeBox}>
            <Info size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <strong>Phase 2 Scope:</strong> Read-only queue view. Manuscript EPUB download links, approval pipelines, and rejection dialogs will activate in subsequent roadmap phases.
            </div>
          </div>
        </div>

        <div className={styles.modalFooter}>
          <button
            type="button"
            onClick={handleClose}
            className={styles.secondaryBtn}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
