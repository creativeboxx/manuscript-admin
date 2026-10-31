"use client";

import { useEffect, useCallback, useState } from "react";
import {
  X,
  FileText,
  Calendar,
  User,
  Info,
  FileCheck,
  Image as ImageIcon,
  CheckCircle,
  AlertTriangle,
  XCircle,
} from "lucide-react";
import styles from "./submissions.module.css";
import type { Submission } from "@/lib/types/submission";
import { formatSubmissionDate } from "@/lib/submissions/query";
import { reviewSubmissionAction } from "@/app/dashboard/submissions/actions";

interface SubmissionDetailModalProps {
  submission: Submission | null;
  isOpen: boolean;
  onClose: () => void;
  onSubmissionUpdated?: (updated: Submission) => void;
}

type ModalMode = "view" | "confirm_approve" | "reject_form";

export function SubmissionDetailModal({
  submission,
  isOpen,
  onClose,
  onSubmissionUpdated,
}: SubmissionDetailModalProps) {
  const [currentSubmission, setCurrentSubmission] = useState<Submission | null>(
    submission
  );
  const [prevSubmissionId, setPrevSubmissionId] = useState<string | null>(
    submission?.id ?? null
  );
  const [mode, setMode] = useState<ModalMode>("view");
  const [rejectionReason, setRejectionReason] = useState<string>("");
  const [editorialNotes, setEditorialNotes] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<
    Record<string, string | undefined>
  >({});

  // Adjust state during render when submission changes (React 19 compliant)
  if (submission && submission.id !== prevSubmissionId) {
    setPrevSubmissionId(submission.id);
    setCurrentSubmission(submission);
    setMode("view");
    setRejectionReason("");
    setEditorialNotes("");
    setErrorMessage(null);
    setSuccessMessage(null);
    setFieldErrors({});
  }

  const handleClose = useCallback(() => {
    if (!isSubmitting) {
      setMode("view");
      setErrorMessage(null);
      setSuccessMessage(null);
      onClose();
    }
  }, [isSubmitting, onClose]);

  // Handle Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen && !isSubmitting) {
        if (mode !== "view") {
          setMode("view");
          setErrorMessage(null);
        } else {
          handleClose();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, mode, isSubmitting, handleClose]);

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

  if (!isOpen || !currentSubmission) return null;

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

  const handleStartApprove = () => {
    setMode("confirm_approve");
    setErrorMessage(null);
    setSuccessMessage(null);
    setFieldErrors({});
  };

  const handleStartReject = () => {
    setMode("reject_form");
    setErrorMessage(null);
    setSuccessMessage(null);
    setFieldErrors({});
  };

  const handleCancelMode = () => {
    setMode("view");
    setErrorMessage(null);
    setFieldErrors({});
  };

  const handleConfirmApprove = async () => {
    setIsSubmitting(true);
    setErrorMessage(null);
    setFieldErrors({});

    try {
      const res = await reviewSubmissionAction({
        submissionId: currentSubmission.id,
        decision: "approved",
        reviewNotes: editorialNotes.trim() || null,
      });

      if (!res.success || !res.data) {
        setErrorMessage(res.error || "Failed to approve submission.");
        if (res.fieldErrors) setFieldErrors(res.fieldErrors);
      } else {
        setCurrentSubmission(res.data);
        setMode("view");
        setSuccessMessage(
          "Manuscript submission approved successfully. Decision is synchronized with the author's submission status."
        );
        onSubmissionUpdated?.(res.data);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Unexpected error";
      setErrorMessage(`Failed to approve submission: ${msg}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmReject = async () => {
    const trimmedReason = rejectionReason.trim();
    if (!trimmedReason || trimmedReason.length < 5) {
      setFieldErrors({
        reviewNotes:
          "A constructive rejection reason (minimum 5 characters) is required.",
      });
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);
    setFieldErrors({});

    try {
      const res = await reviewSubmissionAction({
        submissionId: currentSubmission.id,
        decision: "rejected",
        reviewNotes: trimmedReason,
      });

      if (!res.success || !res.data) {
        setErrorMessage(res.error || "Failed to reject submission.");
        if (res.fieldErrors) setFieldErrors(res.fieldErrors);
      } else {
        setCurrentSubmission(res.data);
        setMode("view");
        setSuccessMessage(
          "Manuscript submission rejected. The author will see the rejection reason in their Manuscript app."
        );
        onSubmissionUpdated?.(res.data);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Unexpected error";
      setErrorMessage(`Failed to reject submission: ${msg}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const displayTitle = currentSubmission.title || "Untitled Manuscript";
  const displayAuthor = currentSubmission.author_name || "Unknown Author";
  const isPending = currentSubmission.review_status === "pending";

  return (
    <div
      className={styles.modalBackdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) {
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
                Submission Review
              </h2>
            </div>
            <p className={styles.modalSubtitle} style={{ marginTop: 2 }}>
              Inspect metadata and perform editorial review decisions.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            className={styles.modalCloseBtn}
            aria-label="Close dialog"
          >
            <X size={18} />
          </button>
        </div>

        <div className={styles.modalBody} id="submission-detail-desc">
          {/* Success Banner */}
          {successMessage && (
            <div
              className={`${styles.alertBanner} ${styles.alertBannerSuccess}`}
              role="status"
            >
              <CheckCircle
                size={16}
                style={{ flexShrink: 0, marginTop: 1 }}
              />
              <span>{successMessage}</span>
            </div>
          )}

          {/* Error Banner */}
          {errorMessage && (
            <div
              className={`${styles.alertBanner} ${styles.alertBannerDanger}`}
              role="alert"
            >
              <AlertTriangle
                size={16}
                style={{ flexShrink: 0, marginTop: 1 }}
              />
              <span>{errorMessage}</span>
            </div>
          )}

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
                by{" "}
                <strong style={{ color: "var(--text-secondary)" }}>
                  {displayAuthor}
                </strong>
              </p>
            </div>
            <div>{renderStatusBadge(currentSubmission.review_status)}</div>
          </div>

          {/* Active Moderation Form: Confirm Approve */}
          {mode === "confirm_approve" && (
            <div
              className={`${styles.moderationPanel} ${styles.moderationPanelApprove}`}
            >
              <div className={styles.moderationHeader}>
                <CheckCircle size={18} color="#166534" />
                <span>Confirm Manuscript Approval</span>
              </div>
              <p className={styles.moderationDesc}>
                You are approving <strong>{displayTitle}</strong>. The review
                status will update to &quot;Approved&quot; and synchronize to the author&apos;s
                Manuscript app bookshelf.
              </p>

              <div>
                <label htmlFor="editorial-notes" className={styles.formLabel}>
                  <span>Optional Editorial Notes</span>
                  <span className={styles.characterCount}>
                    {editorialNotes.length}/1000
                  </span>
                </label>
                <textarea
                  id="editorial-notes"
                  className={styles.formTextarea}
                  value={editorialNotes}
                  onChange={(e) => setEditorialNotes(e.target.value)}
                  placeholder="Add optional editorial guidance, feedback, or congratulations..."
                  maxLength={1000}
                  disabled={isSubmitting}
                />
              </div>

              <div className={styles.panelActions}>
                <button
                  type="button"
                  onClick={handleCancelMode}
                  disabled={isSubmitting}
                  className={styles.secondaryBtn}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmApprove}
                  disabled={isSubmitting}
                  className={styles.approveBtn}
                >
                  {isSubmitting ? (
                    <>
                      <div className={styles.spinner} />
                      <span>Approving...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle size={15} />
                      <span>Confirm Approval</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Active Moderation Form: Reject Reason Form */}
          {mode === "reject_form" && (
            <div
              className={`${styles.moderationPanel} ${styles.moderationPanelReject}`}
            >
              <div className={styles.moderationHeader}>
                <AlertTriangle size={18} color="#b91c1c" />
                <span>Reject Manuscript Submission</span>
              </div>
              <p className={styles.moderationDesc}>
                A clear rejection reason is mandatory. This feedback will be
                displayed directly to the author in their Manuscript app so they
                understand what needs correction.
              </p>

              <div>
                <label htmlFor="rejection-reason" className={styles.formLabel}>
                  <span>Rejection Reason (Required)</span>
                  <span className={styles.characterCount}>
                    {rejectionReason.length}/1000 (min 5 chars)
                  </span>
                </label>
                <textarea
                  id="rejection-reason"
                  className={`${styles.formTextarea} ${
                    fieldErrors.reviewNotes ? styles.formTextareaError : ""
                  }`}
                  value={rejectionReason}
                  onChange={(e) => {
                    setRejectionReason(e.target.value);
                    if (fieldErrors.reviewNotes) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        reviewNotes: undefined,
                      }));
                    }
                  }}
                  placeholder="Explain why this manuscript cannot be approved (e.g. EPUB file is corrupt, cover art resolution too low, formatting issues)..."
                  maxLength={1000}
                  disabled={isSubmitting}
                  autoFocus
                />
                {fieldErrors.reviewNotes && (
                  <span
                    style={{
                      color: "#b91c1c",
                      fontSize: "0.75rem",
                      marginTop: 4,
                      display: "block",
                    }}
                    role="alert"
                  >
                    {fieldErrors.reviewNotes}
                  </span>
                )}
              </div>

              <div className={styles.panelActions}>
                <button
                  type="button"
                  onClick={handleCancelMode}
                  disabled={isSubmitting}
                  className={styles.secondaryBtn}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmReject}
                  disabled={isSubmitting || rejectionReason.trim().length < 5}
                  className={styles.rejectBtn}
                >
                  {isSubmitting ? (
                    <>
                      <div className={styles.spinner} />
                      <span>Rejecting...</span>
                    </>
                  ) : (
                    <>
                      <XCircle size={15} />
                      <span>Confirm Rejection</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Submission Info Grid */}
          <div className={styles.detailGrid}>
            <div className={styles.detailField}>
              <span className={styles.detailLabel}>Submitted Date</span>
              <div
                style={{ display: "flex", alignItems: "center", gap: 6 }}
                className={styles.detailValue}
              >
                <Calendar size={14} color="var(--text-muted)" />
                <span>
                  {formatSubmissionDate(currentSubmission.created_at)}
                </span>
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
                  {currentSubmission.original_filename}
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
                  {currentSubmission.private_epub_path}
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
                  {currentSubmission.private_cover_path || "None provided"}
                </span>
              </div>
            </div>

            <div className={styles.detailField}>
              <span className={styles.detailLabel}>Submission ID</span>
              <span className={styles.detailValueMono}>
                {currentSubmission.id}
              </span>
            </div>

            <div className={styles.detailField}>
              <span className={styles.detailLabel}>Submitter User ID</span>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <User size={12} color="var(--text-muted)" />
                <span className={styles.detailValueMono}>
                  {currentSubmission.user_id}
                </span>
              </div>
            </div>
          </div>

          {/* Description Section */}
          <div className={styles.detailSection}>
            <span className={styles.detailLabel}>Synopsis / Description</span>
            <div className={styles.detailDesc}>
              {currentSubmission.description || (
                <em style={{ color: "var(--text-muted)" }}>
                  No description provided by author.
                </em>
              )}
            </div>
          </div>

          {/* Reviewer Information & Editorial Notes */}
          {(currentSubmission.reviewed_at || currentSubmission.review_notes) && (
            <div className={styles.detailSection}>
              <span className={styles.detailLabel}>
                {currentSubmission.review_status === "rejected"
                  ? "Rejection Reason & Editorial Notes"
                  : "Editorial Review Notes"}
              </span>
              {currentSubmission.review_notes ? (
                <div
                  className={
                    currentSubmission.review_status === "rejected"
                      ? `${styles.alertBanner} ${styles.alertBannerDanger}`
                      : styles.notesBox
                  }
                >
                  {currentSubmission.review_notes}
                </div>
              ) : (
                <div
                  style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}
                >
                  No review notes recorded.
                </div>
              )}
              {currentSubmission.reviewed_at && (
                <div
                  style={{
                    fontSize: "0.75rem",
                    color: "var(--text-muted)",
                    marginTop: 4,
                  }}
                >
                  Reviewed on{" "}
                  {formatSubmissionDate(currentSubmission.reviewed_at)}
                  {currentSubmission.reviewed_by
                    ? ` by admin (${currentSubmission.reviewed_by.slice(0, 8)}...)`
                    : ""}
                </div>
              )}
            </div>
          )}

          {/* Milestone Notice */}
          <div className={styles.noticeBox}>
            <Info size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <strong>Step 1 Moderation:</strong> Review decisions update
              author status in the Android app. Catalogue publishing and asset
              promotion will be handled in subsequent milestones.
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className={styles.modalFooter}>
          {mode === "view" && isPending && (
            <>
              <button
                type="button"
                onClick={handleStartReject}
                disabled={isSubmitting}
                className={styles.rejectBtn}
              >
                <XCircle size={15} />
                <span>Reject...</span>
              </button>
              <button
                type="button"
                onClick={handleStartApprove}
                disabled={isSubmitting}
                className={styles.approveBtn}
              >
                <CheckCircle size={15} />
                <span>Approve...</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            className={styles.secondaryBtn}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
