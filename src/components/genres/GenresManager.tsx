"use client";

import { useState, useMemo, useTransition, useCallback } from "react";
import {
  Tags,
  Plus,
  Search,
  X,
  Pencil,
  Trash2,
  FolderTree,
  AlertTriangle,
  RefreshCw,
  SearchX,
  BookOpen,
} from "lucide-react";
import styles from "./genres.module.css";
import { GenreModal } from "./GenreModal";
import { DeleteGenreDialog } from "./DeleteGenreDialog";
import { ToastNotification, type ToastMessage } from "./ToastNotification";
import { formatGenreDate } from "@/lib/utils/slug";
import {
  getGenresAction,
  createGenreAction,
  updateGenreAction,
  deleteGenreAction,
} from "@/app/dashboard/genres/actions";
import type { Genre, GenreFieldErrors } from "@/lib/types/genre";

interface GenresManagerProps {
  initialGenres: Genre[];
  initialError?: string | null;
}

export function GenresManager({
  initialGenres,
  initialError = null,
}: GenresManagerProps) {
  const [genres, setGenres] = useState<Genre[]>(initialGenres);
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(initialError);

  // Modal states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingGenre, setEditingGenre] = useState<Genre | null>(null);

  // Delete dialog state
  const [deletingGenre, setDeletingGenre] = useState<Genre | null>(null);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  // Notifications
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [, startTransition] = useTransition();

  const addToast = useCallback((type: "success" | "error", text: string) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, type, text }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Fetch or refresh genres from server
  const refreshGenres = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);

    try {
      const response = await getGenresAction();
      if (!response.success) {
        setLoadError(response.error || "Failed to load genres from server.");
        addToast("error", response.error || "Failed to refresh genres.");
      } else if (response.data) {
        setGenres(response.data);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error refreshing genres.";
      setLoadError(msg);
      addToast("error", msg);
    } finally {
      setIsLoading(false);
    }
  }, [addToast]);

  // Open modal in create mode
  const handleOpenCreateModal = () => {
    setEditingGenre(null);
    setIsModalOpen(true);
  };

  // Open modal in edit mode
  const handleOpenEditModal = (genre: Genre) => {
    setEditingGenre(genre);
    setIsModalOpen(true);
  };

  // Open delete dialog
  const handleOpenDeleteDialog = (genre: Genre) => {
    setDeletingGenre(genre);
    setIsDeleteDialogOpen(true);
  };

  // Handle modal submit (Create or Edit)
  const handleModalSubmit = async (values: {
    id?: string;
    name: string;
    slug: string;
  }): Promise<{
    success: boolean;
    error?: string;
    fieldErrors?: GenreFieldErrors;
  }> => {
    if (values.id) {
      // Edit mode
      const result = await updateGenreAction({
        id: values.id,
        name: values.name,
        slug: values.slug,
      });

      if (!result.success) {
        return result;
      }

      if (result.data) {
        const updated = result.data;
        startTransition(() => {
          setGenres((prev) => {
            const next = prev.map((g) =>
              g.id === updated.id
                ? {
                    ...g,
                    name: updated.name,
                    slug: updated.slug,
                    created_at: updated.created_at || g.created_at,
                  }
                : g
            );
            return next.sort((a, b) => a.name.localeCompare(b.name));
          });
        });
        setIsModalOpen(false);
        addToast("success", `Genre "${updated.name}" updated successfully.`);
      }
      return { success: true };
    } else {
      // Create mode
      const result = await createGenreAction({
        name: values.name,
        slug: values.slug,
      });

      if (!result.success) {
        return result;
      }

      if (result.data) {
        const created = result.data;
        startTransition(() => {
          setGenres((prev) => {
            const next = [...prev, created];
            return next.sort((a, b) => a.name.localeCompare(b.name));
          });
        });
        setIsModalOpen(false);
        addToast("success", `Genre "${created.name}" created successfully.`);
      }
      return { success: true };
    }
  };

  // Handle delete confirmation
  const handleDeleteConfirm = async (
    genre: Genre
  ): Promise<{ success: boolean; error?: string }> => {
    const result = await deleteGenreAction(genre.id);

    if (!result.success) {
      return result;
    }

    startTransition(() => {
      setGenres((prev) => prev.filter((g) => g.id !== genre.id));
    });

    setIsDeleteDialogOpen(false);
    setDeletingGenre(null);
    addToast("success", `Genre "${genre.name}" has been deleted.`);
    return { success: true };
  };

  // Filtered genres based on search query
  const filteredGenres = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return genres;

    return genres.filter(
      (g) =>
        g.name.toLowerCase().includes(query) ||
        g.slug.toLowerCase().includes(query)
    );
  }, [genres, searchQuery]);

  const totalCount = genres.length;
  const filteredCount = filteredGenres.length;
  const isFiltering = searchQuery.trim().length > 0;

  return (
    <div className={styles.pageContainer}>
      {/* Toast Notification Container */}
      <ToastNotification toasts={toasts} onDismiss={dismissToast} />

      {/* Page Header */}
      <header className={styles.headerRow}>
        <div className={styles.titleArea}>
          <div className={styles.titleWithCount}>
            <h1 className={styles.title}>Genres</h1>
            <span className={styles.countBadge} title="Total genres in database">
              <FolderTree size={12} />
              <span>
                {totalCount} {totalCount === 1 ? "Genre" : "Genres"}
              </span>
            </span>
          </div>
          <p className={styles.subtitle}>
            Organize your catalogue so readers can discover their next book.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreateModal}
          className={styles.primaryBtn}
          id="add-genre-button"
        >
          <Plus size={16} />
          <span>Add Genre</span>
        </button>
      </header>

      {/* Toolbar */}
      <section className={styles.toolbar} aria-label="Genre list filters">
        <div className={styles.searchWrapper}>
          <Search size={16} className={styles.searchIcon} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search genre names or slugs..."
            className={styles.searchInput}
            aria-label="Search genre names or slugs"
          />
          {isFiltering && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className={styles.clearSearchBtn}
              aria-label="Clear search"
              title="Clear search"
            >
              <X size={13} />
            </button>
          )}
        </div>

        <div className={styles.toolbarMeta}>
          {isFiltering && (
            <span>
              Showing {filteredCount} of {totalCount}
            </span>
          )}
          <span className={styles.sortChip}>
            <span>A–Z Alphabetical</span>
          </span>
          <button
            type="button"
            onClick={refreshGenres}
            disabled={isLoading}
            className={styles.actionBtn}
            style={{ padding: "6px 10px" }}
            title="Refresh genres from database"
            aria-label="Refresh genres"
          >
            <RefreshCw
              size={13}
              style={{
                animation: isLoading ? "spin 0.8s linear infinite" : "none",
              }}
            />
          </button>
        </div>
      </section>

      {/* Main Content Area */}
      <main className={styles.contentCard}>
        {/* Error State */}
        {loadError && !isLoading && (
          <div className={styles.stateContainer} role="alert">
            <div className={`${styles.stateIconWrapper} ${styles.stateIconDanger}`}>
              <AlertTriangle size={30} />
            </div>
            <h2 className={styles.stateTitle}>Failed to Load Genres</h2>
            <p className={styles.stateSubtitle}>{loadError}</p>
            <div className={styles.stateActionGroup}>
              <button
                type="button"
                onClick={refreshGenres}
                className={styles.primaryBtn}
              >
                <RefreshCw size={15} />
                <span>Retry</span>
              </button>
            </div>
          </div>
        )}

        {/* Loading Skeleton */}
        {isLoading && (
          <div className={styles.tableContainer}>
            <table className={styles.table} aria-label="Loading genres">
              <thead>
                <tr>
                  <th style={{ width: "38%" }}>Genre Name</th>
                  <th style={{ width: "24%" }}>Slug</th>
                  <th style={{ width: "16%" }}>Books</th>
                  <th style={{ width: "12%" }} className={styles.hideMobile}>
                    Created
                  </th>
                  <th style={{ width: "10%", textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {[1, 2, 3, 4].map((i) => (
                  <tr key={i} className={styles.skeletonRow}>
                    <td>
                      <div
                        className={styles.skeletonBar}
                        style={{ width: `${60 + (i % 3) * 15}%` }}
                      />
                    </td>
                    <td>
                      <div className={styles.skeletonBar} style={{ width: "70%" }} />
                    </td>
                    <td>
                      <div className={styles.skeletonBar} style={{ width: "45%" }} />
                    </td>
                    <td className={styles.hideMobile}>
                      <div className={styles.skeletonBar} style={{ width: "65%" }} />
                    </td>
                    <td>
                      <div
                        className={styles.skeletonBar}
                        style={{ width: "50%", marginLeft: "auto" }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Empty State: Zero genres in DB */}
        {!isLoading && !loadError && totalCount === 0 && (
          <div className={styles.stateContainer}>
            <div className={styles.stateIconWrapper}>
              <Tags size={30} />
            </div>
            <h2 className={styles.stateTitle}>No Genres Yet</h2>
            <p className={styles.stateSubtitle}>
              Organize your catalogue so readers can discover their next book.
              Create your first genre to get started.
            </p>
            <div className={styles.stateActionGroup}>
              <button
                type="button"
                onClick={handleOpenCreateModal}
                className={styles.primaryBtn}
              >
                <Plus size={15} />
                <span>Add First Genre</span>
              </button>
            </div>
          </div>
        )}

        {/* Empty State: Search returned 0 results */}
        {!isLoading && !loadError && totalCount > 0 && filteredCount === 0 && (
          <div className={styles.stateContainer}>
            <div className={styles.stateIconWrapper}>
              <SearchX size={30} />
            </div>
            <h2 className={styles.stateTitle}>No Matching Genres</h2>
            <p className={styles.stateSubtitle}>
              No genres matched &quot;{searchQuery}&quot;. Try adjusting your search query
              or clear the filter to view all {totalCount} genres.
            </p>
            <div className={styles.stateActionGroup}>
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className={styles.secondaryBtn}
              >
                <X size={14} />
                <span>Clear Search</span>
              </button>
            </div>
          </div>
        )}

        {/* Table View */}
        {!isLoading && !loadError && filteredCount > 0 && (
          <div className={styles.tableContainer}>
            <table className={styles.table} aria-label="Genres taxonomy table">
              <thead>
                <tr>
                  <th style={{ width: "36%" }}>Genre Name</th>
                  <th style={{ width: "24%" }}>Slug</th>
                  <th style={{ width: "16%" }}>Catalog Books</th>
                  <th style={{ width: "12%" }} className={styles.hideMobile}>
                    Created
                  </th>
                  <th style={{ width: "12%", textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredGenres.map((genre) => {
                  const bookCount = genre.book_count ?? 0;
                  return (
                    <tr key={genre.id}>
                      {/* Name Cell */}
                      <td>
                        <div className={styles.genreNameCell}>
                          <div className={styles.genreIconBadge}>
                            <Tags size={15} />
                          </div>
                          <span className={styles.genreNameText}>{genre.name}</span>
                        </div>
                      </td>

                      {/* Slug Cell */}
                      <td>
                        <span className={styles.slugPill}>
                          <span className={styles.slugPrefix}>/</span>
                          <span>{genre.slug}</span>
                        </span>
                      </td>

                      {/* Books Count */}
                      <td>
                        <span
                          className={`${styles.booksBadge} ${
                            bookCount > 0 ? styles.booksBadgePositive : ""
                          }`}
                          title={
                            bookCount > 0
                              ? `${bookCount} book(s) assigned to this genre`
                              : "No books currently assigned"
                          }
                        >
                          <BookOpen size={12} />
                          <span>
                            {bookCount} {bookCount === 1 ? "book" : "books"}
                          </span>
                        </span>
                      </td>

                      {/* Created Date */}
                      <td className={styles.hideMobile}>
                        <span className={styles.dateText}>
                          {formatGenreDate(genre.created_at)}
                        </span>
                      </td>

                      {/* Actions */}
                      <td>
                        <div className={styles.actionsCell}>
                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(genre)}
                            className={`${styles.actionBtn} ${styles.actionBtnEdit}`}
                            title={`Edit ${genre.name}`}
                            aria-label={`Edit ${genre.name}`}
                          >
                            <Pencil size={13} />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenDeleteDialog(genre)}
                            className={`${styles.actionBtn} ${styles.actionBtnDelete}`}
                            title={`Delete ${genre.name}`}
                            aria-label={`Delete ${genre.name}`}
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
        )}
      </main>

      {/* Add / Edit Genre Modal */}
      {isModalOpen && (
        <GenreModal
          key={editingGenre ? editingGenre.id : "create-genre"}
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          onSubmit={handleModalSubmit}
          editingGenre={editingGenre}
          existingGenres={genres}
        />
      )}

      {/* Delete Confirmation Dialog */}
      {isDeleteDialogOpen && deletingGenre && (
        <DeleteGenreDialog
          key={deletingGenre.id}
          genre={deletingGenre}
          isOpen={isDeleteDialogOpen}
          onClose={() => {
            setIsDeleteDialogOpen(false);
            setDeletingGenre(null);
          }}
          onConfirm={handleDeleteConfirm}
        />
      )}
    </div>
  );
}
