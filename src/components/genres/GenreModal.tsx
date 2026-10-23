"use client";

import React, { useState, useEffect, useRef } from "react";
import { X, Sparkles, AlertCircle, Tags } from "lucide-react";
import styles from "./genres.module.css";
import { generateSlug, isValidSlug } from "@/lib/utils/slug";
import type { Genre, GenreFieldErrors } from "@/lib/types/genre";

interface GenreModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (values: { id?: string; name: string; slug: string }) => Promise<{
    success: boolean;
    error?: string;
    fieldErrors?: GenreFieldErrors;
  }>;
  editingGenre?: Genre | null;
  existingGenres: Genre[];
}

export function GenreModal({
  isOpen,
  onClose,
  onSubmit,
  editingGenre,
  existingGenres,
}: GenreModalProps) {
  const isEdit = Boolean(editingGenre);

  const [name, setName] = useState(editingGenre?.name || "");
  const [slug, setSlug] = useState(editingGenre?.slug || "");
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(Boolean(editingGenre));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<GenreFieldErrors>({});

  const nameInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  // Autofocus name input on mount
  useEffect(() => {
    nameInputRef.current?.focus();
  }, []);

  // Handle Escape key to close modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newName = e.target.value;
    setName(newName);

    if (fieldErrors.name) {
      setFieldErrors((prev) => ({ ...prev, name: undefined }));
    }

    if (!slugManuallyEdited) {
      const generated = generateSlug(newName);
      setSlug(generated);
      if (fieldErrors.slug) {
        setFieldErrors((prev) => ({ ...prev, slug: undefined }));
      }
    }
  };

  const handleSlugChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newSlug = e.target.value;
    setSlug(newSlug);
    setSlugManuallyEdited(true);

    if (fieldErrors.slug) {
      setFieldErrors((prev) => ({ ...prev, slug: undefined }));
    }
  };

  const handleRegenerateSlug = () => {
    const generated = generateSlug(name);
    setSlug(generated);
    setSlugManuallyEdited(false);
    if (fieldErrors.slug) {
      setFieldErrors((prev) => ({ ...prev, slug: undefined }));
    }
  };

  const validate = (): boolean => {
    const errors: GenreFieldErrors = {};
    const trimmedName = name.trim();
    const cleanSlug = generateSlug(slug || trimmedName);

    if (!trimmedName) {
      errors.name = "Genre name cannot be empty.";
    } else if (trimmedName.length > 100) {
      errors.name = "Genre name cannot exceed 100 characters.";
    }

    if (!cleanSlug) {
      errors.slug = "Genre slug cannot be empty.";
    } else if (!isValidSlug(cleanSlug)) {
      errors.slug =
        "Slug must contain only lowercase letters, numbers, and hyphens (e.g. 'science-fiction').";
    } else if (cleanSlug.length > 100) {
      errors.slug = "Slug cannot exceed 100 characters.";
    }

    // Client-side conflict detection against already loaded genres
    const otherGenres = existingGenres.filter(
      (g) => !editingGenre || g.id !== editingGenre.id
    );

    const nameDuplicate = otherGenres.find(
      (g) => g.name.toLowerCase() === trimmedName.toLowerCase()
    );
    if (nameDuplicate) {
      errors.name = `A genre with the name "${trimmedName}" already exists.`;
    }

    const slugDuplicate = otherGenres.find(
      (g) => g.slug.toLowerCase() === cleanSlug.toLowerCase()
    );
    if (slugDuplicate) {
      errors.slug = `A genre with the slug "${cleanSlug}" already exists.`;
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    setGeneralError(null);

    if (!validate()) {
      return;
    }

    const trimmedName = name.trim();
    const cleanSlug = generateSlug(slug || trimmedName);

    setIsSubmitting(true);

    try {
      const response = await onSubmit({
        id: editingGenre?.id,
        name: trimmedName,
        slug: cleanSlug,
      });

      if (!response.success) {
        setIsSubmitting(false);
        // Preserve entered values on failure
        if (response.fieldErrors) {
          setFieldErrors(response.fieldErrors);
        }
        if (response.error) {
          setGeneralError(response.error);
        }
        return;
      }
    } catch (err: unknown) {
      setIsSubmitting(false);
      const msg = err instanceof Error ? err.message : "An unexpected error occurred.";
      setGeneralError(msg);
    }
  };

  return (
    <div
      className={styles.modalBackdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
      role="presentation"
    >
      <div
        className={styles.modalDialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="genre-modal-title"
        ref={dialogRef}
      >
        {/* Header */}
        <div className={styles.modalHeader}>
          <div className={styles.modalTitleArea}>
            <h2 id="genre-modal-title" className={styles.modalTitle}>
              {isEdit ? "Edit Genre" : "Add New Genre"}
            </h2>
            <p className={styles.modalSubtitle}>
              {isEdit
                ? `Update taxonomy details for "${editingGenre?.name}".`
                : "Organize your catalogue so readers can discover their next book."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className={styles.modalCloseBtn}
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} noValidate>
          <div className={styles.modalBody}>
            {generalError && (
              <div className={`${styles.alertBanner} ${styles.alertBannerDanger}`} role="alert">
                <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{generalError}</span>
              </div>
            )}

            {/* Field: Genre Name */}
            <div className={styles.fieldGroup}>
              <div className={styles.labelRow}>
                <label htmlFor="genre-name" className={styles.label}>
                  Genre Name <span style={{ color: "var(--accent-rose)" }}>*</span>
                </label>
                <span className={styles.labelHint}>Max 100 chars</span>
              </div>
              <input
                id="genre-name"
                ref={nameInputRef}
                type="text"
                required
                value={name}
                onChange={handleNameChange}
                disabled={isSubmitting}
                placeholder="e.g. Science Fiction, Epic Fantasy, Poetry"
                className={`${styles.input} ${fieldErrors.name ? styles.inputError : ""}`}
                autoComplete="off"
              />
              {fieldErrors.name ? (
                <span className={styles.fieldErrorText} role="alert">
                  <AlertCircle size={12} />
                  {fieldErrors.name}
                </span>
              ) : (
                <span className={styles.fieldHelperText}>
                  The display title presented to readers across discovery shelves.
                </span>
              )}
            </div>

            {/* Field: Slug */}
            <div className={styles.fieldGroup}>
              <div className={styles.labelRow}>
                <label htmlFor="genre-slug" className={styles.label}>
                  URL Slug <span style={{ color: "var(--accent-rose)" }}>*</span>
                </label>
                {slugManuallyEdited && (
                  <button
                    type="button"
                    onClick={handleRegenerateSlug}
                    className={styles.secondaryBtn}
                    style={{ padding: "2px 8px", fontSize: "0.75rem", height: "auto" }}
                    title="Reset slug to follow genre name"
                  >
                    <Sparkles size={11} />
                    <span>Regenerate</span>
                  </button>
                )}
              </div>
              <div className={styles.slugInputWrapper}>
                <span className={styles.slugInputPrefix}>/</span>
                <input
                  id="genre-slug"
                  type="text"
                  required
                  value={slug}
                  onChange={handleSlugChange}
                  disabled={isSubmitting}
                  placeholder="e.g. science-fiction"
                  className={`${styles.input} ${styles.slugInput} ${
                    fieldErrors.slug ? styles.inputError : ""
                  }`}
                  autoComplete="off"
                />
              </div>
              {fieldErrors.slug ? (
                <span className={styles.fieldErrorText} role="alert">
                  <AlertCircle size={12} />
                  {fieldErrors.slug}
                </span>
              ) : (
                <span className={styles.fieldHelperText}>
                  Unique URL path identifier. Automatically generated from name, but editable.
                </span>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className={styles.modalFooter}>
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className={styles.secondaryBtn}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className={styles.primaryBtn}
            >
              {isSubmitting ? (
                <>
                  <div className={styles.spinner} />
                  <span>{isEdit ? "Saving..." : "Creating..."}</span>
                </>
              ) : (
                <>
                  <Tags size={15} />
                  <span>{isEdit ? "Save Changes" : "Create Genre"}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
