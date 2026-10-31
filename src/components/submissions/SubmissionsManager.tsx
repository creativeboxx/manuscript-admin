"use client";

import { useState, useCallback, useTransition, useEffect, useRef } from "react";
import {
  Inbox,
  Search,
  X,
  FilterX,
  RefreshCw,
  Eye,
  AlertTriangle,
  ArrowUpDown,
  Calendar,
  Sparkles,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import styles from "./submissions.module.css";
import { SubmissionDetailModal } from "./SubmissionDetailModal";
import { formatSubmissionDate } from "@/lib/submissions/query";
import { getSubmissionsAction } from "@/app/dashboard/submissions/actions";
import type {
  Submission,
  SubmissionReviewStatus,
  SubmissionStatusCounts,
  SubmissionSortOption,
} from "@/lib/types/submission";

interface SubmissionsManagerProps {
  initialSubmissions: Submission[];
  initialCounts: SubmissionStatusCounts;
  initialTotalCount: number;
  initialError?: string | null;
}

export function SubmissionsManager({
  initialSubmissions,
  initialCounts,
  initialTotalCount,
  initialError = null,
}: SubmissionsManagerProps) {
  const [submissions, setSubmissions] = useState<Submission[]>(initialSubmissions);
  const [counts, setCounts] = useState<SubmissionStatusCounts>(initialCounts);
  const [totalFilteredCount, setTotalFilteredCount] = useState<number>(initialTotalCount);

  // Filter, sort & pagination state
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedStatus, setSelectedStatus] = useState<SubmissionReviewStatus | "all">("all");
  const [sortBy, setSortBy] = useState<SubmissionSortOption>("newest");
  const [page, setPage] = useState<number>(1);
  const pageSize = 10;

  // Loading & error states
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(initialError);
  const [, startTransition] = useTransition();

  // Detail Modal state
  const [selectedSubmission, setSelectedSubmission] = useState<Submission | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState<boolean>(false);

  // Track initial mount to prevent redundant double-fetch
  const isFirstMount = useRef(true);

  // Fetch / Query submissions with parameters
  const fetchSubmissions = useCallback(
    async (overrideParams?: {
      search?: string;
      status?: SubmissionReviewStatus | "all";
      sortBy?: SubmissionSortOption;
      page?: number;
    }) => {
      setIsLoading(true);
      const querySearch = overrideParams?.search !== undefined ? overrideParams.search : searchQuery;
      const queryStatus = overrideParams?.status !== undefined ? overrideParams.status : selectedStatus;
      const querySort = overrideParams?.sortBy !== undefined ? overrideParams.sortBy : sortBy;
      const queryPage = overrideParams?.page !== undefined ? overrideParams.page : page;

      startTransition(async () => {
        try {
          const res = await getSubmissionsAction({
            search: querySearch,
            status: queryStatus,
            sortBy: querySort,
            page: queryPage,
            pageSize,
          });

          if (!res.success) {
            setLoadError(res.error || "Failed to load submissions queue.");
            setSubmissions([]);
          } else {
            const loadedData = res.data ?? [];
            setSubmissions(loadedData);
            setTotalFilteredCount(res.totalCount ?? loadedData.length);
            if (res.counts) {
              setCounts(res.counts);
            }
            setLoadError(null);
          }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : "Network error while loading submissions.";
          setLoadError(msg);
          setSubmissions([]);
        } finally {
          setIsLoading(false);
        }
      });
    },
    [searchQuery, selectedStatus, sortBy, page]
  );

  // Debounced search effect
  useEffect(() => {
    if (isFirstMount.current) {
      isFirstMount.current = false;
      return;
    }

    const handler = setTimeout(() => {
      fetchSubmissions({ page: 1 });
      setPage(1);
    }, 350);

    return () => clearTimeout(handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery]);

  // Handle status chip click
  const handleStatusChange = (newStatus: SubmissionReviewStatus | "all") => {
    setSelectedStatus(newStatus);
    setPage(1);
    fetchSubmissions({ status: newStatus, page: 1 });
  };

  // Handle sort change
  const handleSortChange = (newSort: SubmissionSortOption) => {
    setSortBy(newSort);
    fetchSubmissions({ sortBy: newSort });
  };

  // Handle pagination navigation
  const handlePageChange = (newPage: number) => {
    setPage(newPage);
    fetchSubmissions({ page: newPage });
  };

  // Reset all filters
  const handleClearFilters = () => {
    setSearchQuery("");
    setSelectedStatus("all");
    setSortBy("newest");
    setPage(1);
    fetchSubmissions({
      search: "",
      status: "all",
      sortBy: "newest",
      page: 1,
    });
  };

  const hasActiveFilters = Boolean(searchQuery.trim() || selectedStatus !== "all");
  const totalPages = Math.ceil(totalFilteredCount / pageSize) || 1;
  const startItem = totalFilteredCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const endItem = Math.min(page * pageSize, totalFilteredCount);

  // Render status badge for table row (pending, approved, rejected)
  const renderRowStatusBadge = (status: Submission["review_status"]) => {
    switch (status) {
      case "pending":
        return (
          <span className={`${styles.badge} ${styles.badgePending}`}>
            <span className={styles.badgeDot} />
            Pending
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

  return (
    <div className={styles.container}>
      {/* Header Row */}
      <div className={styles.headerRow}>
        <div className={styles.titleArea}>
          <div className={styles.titleWithCount}>
            <h1 className={styles.title}>Author Submissions</h1>
            {counts.total > 0 && (
              <span className={styles.countBadge} title="Total submissions in backend">
                {counts.total} Total
              </span>
            )}
          </div>
          <p className={styles.subtitle}>
            Review and inspect manuscript submissions received from authors across the platform.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchSubmissions()}
          disabled={isLoading}
          className={styles.secondaryBtn}
          aria-label="Refresh submissions queue"
        >
          <RefreshCw size={14} className={isLoading ? "animate-spin" : ""} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Toolbar / Search & Filters Card */}
      <div className={styles.toolbarCard}>
        {/* Search input row */}
        <div className={styles.searchRow}>
          <div className={styles.searchWrapper}>
            <Search size={16} className={styles.searchIcon} aria-hidden="true" />
            <input
              type="text"
              placeholder="Search by manuscript title or author name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={styles.searchInput}
              aria-label="Search submissions"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className={styles.clearSearchBtn}
                aria-label="Clear search input"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Sort selection */}
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <ArrowUpDown size={14} color="var(--text-muted)" aria-hidden="true" />
            <select
              value={sortBy}
              onChange={(e) => handleSortChange(e.target.value as SubmissionSortOption)}
              className={styles.selectInput}
              aria-label="Sort submissions by"
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="title_asc">Title (A to Z)</option>
              <option value="title_desc">Title (Z to A)</option>
              <option value="author_asc">Author (A to Z)</option>
            </select>
          </div>
        </div>

        {/* Status Chips Row */}
        <div className={styles.filterControlsRow}>
          <div className={styles.leftFilters}>
            <div className={styles.statusChips} role="tablist" aria-label="Filter submissions by status">
              <button
                type="button"
                role="tab"
                aria-selected={selectedStatus === "all"}
                onClick={() => handleStatusChange("all")}
                className={`${styles.statusChip} ${selectedStatus === "all" ? styles.statusChipActive : ""}`}
              >
                All
                <span className={styles.statusBadgeCount}>{counts.total}</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={selectedStatus === "pending"}
                onClick={() => handleStatusChange("pending")}
                className={`${styles.statusChip} ${selectedStatus === "pending" ? styles.statusChipActive : ""}`}
              >
                <span className={styles.statusDot} style={{ background: "#f59e0b" }} />
                Pending
                <span className={styles.statusBadgeCount}>{counts.pending}</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={selectedStatus === "approved"}
                onClick={() => handleStatusChange("approved")}
                className={`${styles.statusChip} ${selectedStatus === "approved" ? styles.statusChipActive : ""}`}
              >
                <span className={styles.statusDot} style={{ background: "#10b981" }} />
                Approved
                <span className={styles.statusBadgeCount}>{counts.approved}</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={selectedStatus === "rejected"}
                onClick={() => handleStatusChange("rejected")}
                className={`${styles.statusChip} ${selectedStatus === "rejected" ? styles.statusChipActive : ""}`}
              >
                <span className={styles.statusDot} style={{ background: "#ef4444" }} />
                Rejected
                <span className={styles.statusBadgeCount}>{counts.rejected}</span>
              </button>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClearFilters}
                className={styles.clearAllBtn}
                title="Reset all search filters"
              >
                <FilterX size={13} />
                <span>Reset Filters</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className={styles.contentCard}>
        {/* State 1: Error State (permissions failure, schema error, or network error) */}
        {loadError ? (
          <div className={styles.stateContainer}>
            <div className={`${styles.stateIconWrapper} ${styles.stateIconDanger}`}>
              <AlertTriangle size={28} />
            </div>
            <h2 className={styles.stateTitle}>Unable to Load Submissions</h2>
            <p className={styles.stateSubtitle}>{loadError}</p>
            <div className={styles.stateActionGroup}>
              <button
                type="button"
                onClick={() => fetchSubmissions()}
                className={styles.primaryBtn}
              >
                <RefreshCw size={14} />
                <span>Try Again</span>
              </button>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className={styles.secondaryBtn}
                >
                  Clear Filters
                </button>
              )}
            </div>
          </div>
        ) : isLoading && submissions.length === 0 ? (
          /* State 2: Initial Skeleton Loading */
          <div className={styles.tableContainer}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th style={{ width: "35%" }}>Title & Description</th>
                  <th style={{ width: "18%" }}>Author</th>
                  <th style={{ width: "18%" }}>Manuscript File</th>
                  <th style={{ width: "15%" }}>Submitted</th>
                  <th style={{ width: "14%" }}>Status</th>
                  <th style={{ textAlign: "right" }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {[1, 2, 3, 4, 5].map((idx) => (
                  <tr key={idx} className={styles.skeletonRow}>
                    <td><div className={styles.skeletonBar} style={{ width: "70%" }} /></td>
                    <td><div className={styles.skeletonBar} style={{ width: "50%" }} /></td>
                    <td><div className={styles.skeletonBar} style={{ width: "60%" }} /></td>
                    <td><div className={styles.skeletonBar} style={{ width: "40%" }} /></td>
                    <td><div className={styles.skeletonBar} style={{ width: "55px" }} /></td>
                    <td style={{ textAlign: "right" }}><div className={styles.skeletonBar} style={{ width: "65px", marginLeft: "auto" }} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : submissions.length === 0 ? (
          /* State 3: Empty State (distinguish filter empty vs total empty queue) */
          hasActiveFilters ? (
            <div className={styles.stateContainer}>
              <div className={styles.stateIconWrapper}>
                <FilterX size={26} />
              </div>
              <h2 className={styles.stateTitle}>No Matching Submissions</h2>
              <p className={styles.stateSubtitle}>
                No submissions matched your search query or status filter. Try clearing filters to view all submissions.
              </p>
              <button
                type="button"
                onClick={handleClearFilters}
                className={styles.secondaryBtn}
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className={styles.stateContainer}>
              <div className={styles.stateIconWrapper}>
                <Inbox size={26} />
              </div>
              <h2 className={styles.stateTitle}>No Author Submissions Yet</h2>
              <p className={styles.stateSubtitle}>
                The author submission queue is empty. When authors upload manuscripts through the author portal, they will appear here for review.
              </p>
              <div style={{ marginTop: 4 }}>
                <span className="badge-neutral" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.75rem", padding: "4px 8px" }}>
                  <Sparkles size={12} />
                  Queue Listener Ready
                </span>
              </div>
            </div>
          )
        ) : (
          /* State 4: Table with Live Submissions */
          <div className={styles.tableContainer}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th style={{ width: "35%" }}>Title & Description</th>
                  <th style={{ width: "18%" }}>Author</th>
                  <th style={{ width: "18%" }}>Manuscript File</th>
                  <th style={{ width: "15%" }}>Submitted</th>
                  <th style={{ width: "14%" }}>Status</th>
                  <th style={{ textAlign: "right" }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {submissions.map((sub) => {
                  const displayTitle = sub.title || "Untitled Manuscript";
                  const displayAuthor = sub.author_name || "Unknown Author";

                  return (
                    <tr key={sub.id}>
                      <td>
                        <div className={styles.titleCell}>
                          <span className={styles.submissionTitle} title={displayTitle}>
                            {displayTitle}
                          </span>
                          {sub.description && (
                            <span
                              className={styles.submissionDescExcerpt}
                              title={sub.description}
                            >
                              {sub.description}
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <span style={{ fontWeight: 500, color: "var(--text-primary)" }}>
                          {displayAuthor}
                        </span>
                      </td>
                      <td>
                        <span className={styles.filenameTag} title={sub.original_filename}>
                          {sub.original_filename}
                        </span>
                      </td>
                      <td>
                        <span
                          style={{
                            fontSize: "0.78125rem",
                            color: "var(--text-secondary)",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                          }}
                        >
                          <Calendar size={12} color="var(--text-muted)" />
                          {formatSubmissionDate(sub.created_at)}
                        </span>
                      </td>
                      <td>{renderRowStatusBadge(sub.review_status)}</td>
                      <td style={{ textAlign: "right" }}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSubmission(sub);
                            setIsDetailModalOpen(true);
                          }}
                          className={styles.actionBtnView}
                          aria-label={`View submission details for ${displayTitle}`}
                        >
                          <Eye size={13} />
                          <span>View</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Row */}
        {!loadError && totalFilteredCount > 0 && (
          <div className={styles.paginationRow}>
            <div className={styles.paginationInfo}>
              Showing <strong>{startItem}</strong>–<strong>{endItem}</strong> of{" "}
              <strong>{totalFilteredCount}</strong> submissions
            </div>

            <div className={styles.paginationButtons}>
              <button
                type="button"
                onClick={() => handlePageChange(page - 1)}
                disabled={page <= 1 || isLoading}
                className={styles.pageBtn}
                aria-label="Previous page"
              >
                <ChevronLeft size={14} />
                <span>Previous</span>
              </button>

              <span
                style={{
                  fontSize: "0.75rem",
                  padding: "0 6px",
                  color: "var(--text-secondary)",
                  fontWeight: 600,
                }}
              >
                Page {page} of {totalPages}
              </span>

              <button
                type="button"
                onClick={() => handlePageChange(page + 1)}
                disabled={page >= totalPages || isLoading}
                className={styles.pageBtn}
                aria-label="Next page"
              >
                <span>Next</span>
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Submission Detail & Moderation Modal */}
      <SubmissionDetailModal
        key={selectedSubmission ? selectedSubmission.id : "no-submission"}
        submission={selectedSubmission}
        isOpen={isDetailModalOpen}
        onClose={() => {
          setIsDetailModalOpen(false);
          setSelectedSubmission(null);
        }}
        onSubmissionUpdated={(updated) => {
          setSelectedSubmission(updated);
          setSubmissions((prev) =>
            prev.map((sub) => (sub.id === updated.id ? updated : sub))
          );
          fetchSubmissions();
        }}
      />
    </div>
  );
}
