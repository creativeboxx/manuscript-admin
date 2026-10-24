"use client";

import { useState, useCallback, useTransition } from "react";
import Link from "next/link";
import {
  BookOpen,
  Plus,
  Search,
  X,
  FilterX,
  RefreshCw,
  Eye,
  Edit,
  Globe,
  Tag,
  AlertTriangle,
  ArrowUpDown,
  BookCopy,
  Sparkles,
  Layers,
  CheckCircle2,
  FileEdit,
  Archive,
  Trash2,
} from "lucide-react";
import styles from "./books.module.css";
import { BookDetailsModal } from "./BookDetailsModal";
import { DeleteBookDialog } from "./DeleteBookDialog";
import { ToastNotification, type ToastMessage } from "@/components/genres/ToastNotification";
import { formatGenreDate } from "@/lib/utils/slug";
import { getBooksAction, deleteBookAction } from "@/app/dashboard/books/actions";
import type {
  BookWithGenre,
  BookStatusCounts,
  PublicationStatus,
  BookSortOption,
} from "@/lib/types/book";
import type { Genre } from "@/lib/types/genre";

interface BooksManagerProps {
  initialBooks: BookWithGenre[];
  initialCounts: BookStatusCounts;
  initialTotalCount: number;
  initialGenres: Genre[];
  initialError?: string | null;
}

export function BooksManager({
  initialBooks,
  initialCounts,
  initialTotalCount,
  initialGenres,
  initialError = null,
}: BooksManagerProps) {
  const [books, setBooks] = useState<BookWithGenre[]>(initialBooks);
  const [counts, setCounts] = useState<BookStatusCounts>(initialCounts);
  const [totalFilteredCount, setTotalFilteredCount] = useState<number>(initialTotalCount);
  const [genres] = useState<Genre[]>(initialGenres);

  // Filters & Sorting & Pagination State
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedGenre, setSelectedGenre] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<PublicationStatus | "all">("all");
  const [sortBy, setSortBy] = useState<BookSortOption>("recently_updated");
  const [page, setPage] = useState<number>(1);
  const pageSize = 10;

  // Loading & Error States
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(initialError);
  const [, startTransition] = useTransition();

  // Modals & Notifications
  const [selectedBookForDetails, setSelectedBookForDetails] = useState<BookWithGenre | null>(null);
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState<boolean>(false);
  const [selectedBookForDelete, setSelectedBookForDelete] = useState<BookWithGenre | null>(null);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState<boolean>(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const addToast = useCallback((type: "success" | "error", text: string) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, type, text }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Fetch / Query Books with current filters
  const fetchBooks = useCallback(
    async (
      overrideParams?: Partial<{
        search: string;
        genreId: string;
        status: PublicationStatus | "all";
        sortBy: BookSortOption;
        page: number;
      }>
    ) => {
      setIsLoading(true);
      setLoadError(null);

      const targetSearch = overrideParams?.search !== undefined ? overrideParams.search : searchQuery;
      const targetGenre = overrideParams?.genreId !== undefined ? overrideParams.genreId : selectedGenre;
      const targetStatus = overrideParams?.status !== undefined ? overrideParams.status : selectedStatus;
      const targetSort = overrideParams?.sortBy !== undefined ? overrideParams.sortBy : sortBy;
      const targetPage = overrideParams?.page !== undefined ? overrideParams.page : page;

      try {
        const res = await getBooksAction({
          search: targetSearch,
          genreId: targetGenre,
          status: targetStatus,
          sortBy: targetSort,
          page: targetPage,
          pageSize,
        });

        if (!res.success) {
          setLoadError(res.error || "Failed to load books catalogue from database.");
          addToast("error", res.error || "Failed to refresh books.");
        } else {
          setBooks(res.data || []);
          if (res.counts) setCounts(res.counts);
          setTotalFilteredCount(res.totalCount ?? 0);
          setPage(res.page || 1);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Unexpected communication failure.";
        setLoadError(msg);
        addToast("error", msg);
      } finally {
        setIsLoading(false);
      }
    },
    [searchQuery, selectedGenre, selectedStatus, sortBy, page, pageSize, addToast]
  );

  // Debounced search trigger or direct filter change
  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    startTransition(() => {
      fetchBooks({ search: searchQuery, page: 1 });
    });
  };

  const handleClearSearch = () => {
    setSearchQuery("");
    setPage(1);
    startTransition(() => {
      fetchBooks({ search: "", page: 1 });
    });
  };

  const handleGenreChange = (genreId: string) => {
    setSelectedGenre(genreId);
    setPage(1);
    startTransition(() => {
      fetchBooks({ genreId, page: 1 });
    });
  };

  const handleStatusChange = (status: PublicationStatus | "all") => {
    setSelectedStatus(status);
    setPage(1);
    startTransition(() => {
      fetchBooks({ status, page: 1 });
    });
  };

  const handleSortChange = (newSort: BookSortOption) => {
    setSortBy(newSort);
    startTransition(() => {
      fetchBooks({ sortBy: newSort });
    });
  };

  const handleClearAllFilters = () => {
    setSearchQuery("");
    setSelectedGenre("all");
    setSelectedStatus("all");
    setSortBy("recently_updated");
    setPage(1);
    startTransition(() => {
      fetchBooks({
        search: "",
        genreId: "all",
        status: "all",
        sortBy: "recently_updated",
        page: 1,
      });
    });
  };

  const handlePageChange = (newPage: number) => {
    setPage(newPage);
    startTransition(() => {
      fetchBooks({ page: newPage });
    });
  };

  // Open details modal
  const handleOpenDetails = (book: BookWithGenre) => {
    setSelectedBookForDetails(book);
    setIsDetailsModalOpen(true);
  };

  // Open delete confirmation dialog
  const handleOpenDelete = (book: BookWithGenre) => {
    setSelectedBookForDelete(book);
    setIsDeleteDialogOpen(true);
  };


  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    selectedGenre !== "all" ||
    selectedStatus !== "all" ||
    sortBy !== "recently_updated";

  const totalPages = Math.max(1, Math.ceil(totalFilteredCount / pageSize));
  const startIndex = totalFilteredCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIndex = Math.min(page * pageSize, totalFilteredCount);

  return (
    <div className={styles.pageContainer}>
      {/* Toast Notifications */}
      <ToastNotification toasts={toasts} onDismiss={dismissToast} />

      {/* Book Details Modal */}
      <BookDetailsModal
        book={selectedBookForDetails}
        isOpen={isDetailsModalOpen}
        onClose={() => setIsDetailsModalOpen(false)}
        onBookUpdated={(updated) => {
          setBooks((prev) =>
            prev.map((b) => (b.id === updated.id ? updated : b))
          );
          setSelectedBookForDetails(updated);
          // Refresh counts
          fetchBooks();
        }}
      />

      {/* Delete Book Confirmation Dialog */}
      <DeleteBookDialog
        book={selectedBookForDelete}
        isOpen={isDeleteDialogOpen}
        onClose={() => {
          setIsDeleteDialogOpen(false);
          setSelectedBookForDelete(null);
        }}
        onConfirm={async (bookToDelete) => {
          const res = await deleteBookAction(bookToDelete.id);
          if (res.success) {
            addToast("success", `Successfully deleted "${bookToDelete.title}".`);
            setIsDeleteDialogOpen(false);
            setSelectedBookForDelete(null);
            await fetchBooks();
          }
          return res;
        }}
      />

      {/* Page Header */}
      <div className={styles.headerRow}>
        <div className={styles.titleArea}>
          <div className={styles.titleWithCount}>
            <h1 className={styles.title}>Books</h1>
            <span className={styles.countBadge}>
              <BookCopy size={13} />
              {counts.total} {counts.total === 1 ? "book" : "books"} total
            </span>
          </div>
          <p className={styles.subtitle}>
            Manage your catalogue and control which books readers can discover.
          </p>
        </div>

        <Link href="/dashboard/books/new" className={styles.primaryBtn}>
          <Plus size={16} />
          <span>Add Book</span>
        </Link>
      </div>

      {/* Status Summary Cards (Real Database Data) */}
      <div className={styles.statsGrid}>
        <div className={styles.statCard}>
          <div className={styles.statContent}>
            <span className={styles.statLabel}>All Books</span>
            <span className={styles.statValue}>{counts.total}</span>
          </div>
          <div className={`${styles.statIconWrapper} ${styles.statIconTotal}`}>
            <Layers size={22} />
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={styles.statContent}>
            <span className={styles.statLabel}>Published</span>
            <span className={styles.statValue}>{counts.published}</span>
          </div>
          <div className={`${styles.statIconWrapper} ${styles.statIconPublished}`}>
            <CheckCircle2 size={22} />
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={styles.statContent}>
            <span className={styles.statLabel}>Drafts</span>
            <span className={styles.statValue}>{counts.draft}</span>
          </div>
          <div className={`${styles.statIconWrapper} ${styles.statIconDraft}`}>
            <FileEdit size={22} />
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={styles.statContent}>
            <span className={styles.statLabel}>Unpublished</span>
            <span className={styles.statValue}>{counts.unpublished}</span>
          </div>
          <div className={`${styles.statIconWrapper} ${styles.statIconUnpublished}`}>
            <Archive size={22} />
          </div>
        </div>
      </div>

      {/* Milestone 4 Active Notice */}
      <div className={styles.disclaimerBanner}>
        <Sparkles size={16} style={{ flexShrink: 0 }} />
        <span>
          <strong>Milestone 4 Publishing System:</strong> Book creation, private EPUB/cover uploads, metadata editing, asset replacement, and publication controls are active.
        </span>
      </div>

      {/* Toolbar & Filter Controls */}
      <div className={styles.toolbarContainer}>
        <div className={styles.toolbarTopRow}>
          {/* Search Bar */}
          <form className={styles.searchWrapper} onSubmit={handleSearchSubmit}>
            <Search size={16} className={styles.searchIcon} />
            <input
              type="text"
              placeholder="Search by book title or author..."
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              className={styles.searchInput}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={handleClearSearch}
                className={styles.clearSearchBtn}
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </form>

          {/* Right Controls: Sort & Refresh */}
          <div className={styles.rightFilters}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <ArrowUpDown size={14} color="var(--text-muted)" />
              <select
                className={styles.selectInput}
                value={sortBy}
                onChange={(e) => handleSortChange(e.target.value as BookSortOption)}
                aria-label="Sort books by"
              >
                <option value="recently_updated">Sort: Recently Updated</option>
                <option value="recently_created">Sort: Newest Added</option>
                <option value="title_asc">Sort: Title (A–Z)</option>
                <option value="title_desc">Sort: Title (Z–A)</option>
              </select>
            </div>

            <button
              type="button"
              className={styles.refreshBtn}
              onClick={() => fetchBooks()}
              disabled={isLoading}
              title="Refresh catalogue data"
              aria-label="Refresh catalogue"
            >
              <RefreshCw size={15} className={isLoading ? styles.refreshSpin : ""} />
            </button>
          </div>
        </div>

        {/* Filter Controls: Genre + Publication Status */}
        <div className={styles.filterControlsRow}>
          <div className={styles.leftFilters}>
            {/* Genre Filter */}
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Tag size={14} color="var(--text-muted)" />
              <select
                className={styles.selectInput}
                value={selectedGenre}
                onChange={(e) => handleGenreChange(e.target.value)}
                aria-label="Filter by genre"
              >
                <option value="all">All Genres</option>
                {genres.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
                <option value="unassigned">Unassigned Genre</option>
              </select>
            </div>

            {/* Status Chips */}
            <div className={styles.statusChips}>
              <button
                type="button"
                onClick={() => handleStatusChange("all")}
                className={`${styles.statusChip} ${
                  selectedStatus === "all" ? styles.statusChipActive : ""
                }`}
              >
                All Statuses
              </button>
              <button
                type="button"
                onClick={() => handleStatusChange("published")}
                className={`${styles.statusChip} ${
                  selectedStatus === "published" ? styles.statusChipActive : ""
                }`}
              >
                <span className={styles.statusDot} style={{ color: "var(--accent-emerald)" }} />
                Published
              </button>
              <button
                type="button"
                onClick={() => handleStatusChange("draft")}
                className={`${styles.statusChip} ${
                  selectedStatus === "draft" ? styles.statusChipActive : ""
                }`}
              >
                <span className={styles.statusDot} style={{ color: "var(--accent-amber)" }} />
                Draft
              </button>
              <button
                type="button"
                onClick={() => handleStatusChange("unpublished")}
                className={`${styles.statusChip} ${
                  selectedStatus === "unpublished" ? styles.statusChipActive : ""
                }`}
              >
                <span className={styles.statusDot} style={{ color: "var(--text-secondary)" }} />
                Unpublished
              </button>
            </div>
          </div>

          {/* Clear All Filters Button */}
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleClearAllFilters}
              className={styles.clearAllBtn}
              title="Reset all search queries and filters"
            >
              <FilterX size={13} />
              <span>Clear Filters</span>
            </button>
          )}
        </div>
      </div>

      {/* Catalogue Card / Content Area */}
      <div className={styles.contentCard}>
        {/* Error State */}
        {loadError && (
          <div className={styles.stateContainer}>
            <div className={`${styles.stateIconWrapper} ${styles.stateIconDanger}`}>
              <AlertTriangle size={30} />
            </div>
            <h3 className={styles.stateTitle}>Failed to Load Catalogue</h3>
            <p className={styles.stateSubtitle}>{loadError}</p>
            <div className={styles.stateActionGroup}>
              <button
                type="button"
                className={styles.primaryBtn}
                onClick={() => fetchBooks()}
              >
                <RefreshCw size={14} />
                <span>Try Again</span>
              </button>
            </div>
          </div>
        )}

        {/* Loading Skeleton */}
        {!loadError && isLoading && (
          <div className={styles.tableContainer}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th style={{ width: 54 }}>Cover</th>
                  <th>Book Title & Author</th>
                  <th>Genre</th>
                  <th>Language</th>
                  <th>Status</th>
                  <th>Updated</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {[1, 2, 3, 4, 5].map((i) => (
                  <tr key={i} className={styles.skeletonRow}>
                    <td>
                      <div className={styles.skeletonCover} />
                    </td>
                    <td>
                      <div className={styles.skeletonBar} style={{ width: "65%", marginBottom: 6 }} />
                      <div className={styles.skeletonBar} style={{ width: "40%" }} />
                    </td>
                    <td>
                      <div className={styles.skeletonBar} style={{ width: 80 }} />
                    </td>
                    <td>
                      <div className={styles.skeletonBar} style={{ width: 36 }} />
                    </td>
                    <td>
                      <div className={styles.skeletonBar} style={{ width: 85 }} />
                    </td>
                    <td>
                      <div className={styles.skeletonBar} style={{ width: 80 }} />
                    </td>
                    <td>
                      <div className={styles.skeletonBar} style={{ width: 110, marginLeft: "auto" }} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Empty Catalogue State (Total DB count is 0) */}
        {!loadError && !isLoading && counts.total === 0 && !hasActiveFilters && (
          <div className={styles.stateContainer}>
            <div className={styles.stateIconWrapper}>
              <BookOpen size={30} />
            </div>
            <h3 className={styles.stateTitle}>No Books in Catalogue Yet</h3>
            <p className={styles.stateSubtitle}>
              Your Supabase <code>books</code> catalogue is currently empty. Get started by setting up your first book record for ingestion.
            </p>
            <div className={styles.stateActionGroup}>
              <Link href="/dashboard/books/new" className={styles.primaryBtn}>
                <Plus size={16} />
                <span>Add Book Shell</span>
              </Link>
            </div>
          </div>
        )}

        {/* No Results State (Filters/search matched 0 items) */}
        {!loadError && !isLoading && books.length === 0 && (counts.total > 0 || hasActiveFilters) && (
          <div className={styles.stateContainer}>
            <div className={styles.stateIconWrapper}>
              <FilterX size={30} />
            </div>
            <h3 className={styles.stateTitle}>No Books Match Your Criteria</h3>
            <p className={styles.stateSubtitle}>
              No titles or authors were found matching the applied search and filter combinations. Try adjusting or clearing your filters.
            </p>
            <div className={styles.stateActionGroup}>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={handleClearAllFilters}
              >
                <FilterX size={14} />
                <span>Clear All Filters</span>
              </button>
            </div>
          </div>
        )}

        {/* Real Data Table */}
        {!loadError && !isLoading && books.length > 0 && (
          <>
            <div className={styles.tableContainer}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th className={styles.coverCell}>Cover</th>
                    <th>Book Title & Author</th>
                    <th>Genre</th>
                    <th>Language</th>
                    <th>Publication Status</th>
                    <th>Last Updated</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {books.map((book) => {
                    const initials = book.title
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((w) => w[0]?.toUpperCase())
                      .join("");

                    return (
                      <tr key={book.id}>
                        {/* Cover Thumbnail Placeholder */}
                        <td className={styles.coverCell}>
                          <div
                            className={styles.coverPlaceholder}
                            title={`Cover asset: ${book.cover_path || "Private bucket placeholder"}`}
                          >
                            <BookOpen size={16} />
                            <span className={styles.coverPlaceholderText}>
                              {initials || "BK"}
                            </span>
                          </div>
                        </td>

                        {/* Title & Author */}
                        <td>
                          <div className={styles.bookInfoCell}>
                            <span className={styles.bookTitleText}>{book.title}</span>
                            <span className={styles.bookAuthorText}>
                              {book.author_name}
                            </span>
                          </div>
                        </td>

                        {/* Genre */}
                        <td>
                          {book.genre ? (
                            <span className={styles.genreBadge}>
                              <Tag size={11} />
                              {book.genre.name}
                            </span>
                          ) : (
                            <span className={`${styles.genreBadge} ${styles.genreUnassigned}`}>
                              Unassigned
                            </span>
                          )}
                        </td>

                        {/* Language */}
                        <td>
                          <span className={styles.languageBadge}>
                            <Globe size={11} style={{ marginRight: 4 }} />
                            {book.language ? book.language.toUpperCase() : "—"}
                          </span>
                        </td>

                        {/* Publication Status */}
                        <td>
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
                        </td>

                        {/* Last Updated */}
                        <td>
                          <span className={styles.dateText}>
                            {formatGenreDate(book.updated_at)}
                          </span>
                        </td>

                        {/* Actions */}
                        <td>
                          <div className={styles.actionsCell}>
                            <button
                              type="button"
                              className={`${styles.actionBtn} ${styles.actionBtnView}`}
                              onClick={() => handleOpenDetails(book)}
                              title="View complete book metadata"
                            >
                              <Eye size={13} />
                              <span>View</span>
                            </button>

                            <Link
                              href={`/dashboard/books/${book.id}`}
                              className={`${styles.actionBtn} ${styles.actionBtnEdit}`}
                              title="Edit book metadata & assets"
                              aria-label={`Edit ${book.title}`}
                            >
                              <Edit size={13} />
                              <span>Edit</span>
                            </Link>

                            <button
                              type="button"
                              className={`${styles.actionBtn} ${styles.actionBtnDelete}`}
                              onClick={() => handleOpenDelete(book)}
                              title={`Delete ${book.title}`}
                              aria-label={`Delete ${book.title}`}
                            >
                              <Trash2 size={13} />
                              <span>Delete</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            <div className={styles.paginationBar}>
              <span>
                Showing <strong>{startIndex}</strong>–<strong>{endIndex}</strong> of{" "}
                <strong>{totalFilteredCount}</strong> books
              </span>

              <div className={styles.paginationControls}>
                <button
                  type="button"
                  className={styles.pageNavBtn}
                  disabled={page <= 1 || isLoading}
                  onClick={() => handlePageChange(page - 1)}
                >
                  Previous
                </button>
                <span style={{ margin: "0 6px", color: "var(--text-secondary)" }}>
                  Page {page} of {totalPages}
                </span>
                <button
                  type="button"
                  className={styles.pageNavBtn}
                  disabled={page >= totalPages || isLoading}
                  onClick={() => handlePageChange(page + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
