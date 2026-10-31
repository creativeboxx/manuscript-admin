"use client";

import React from "react";
import styles from "./analytics.module.css";
import type { AnalyticsBookOption } from "@/lib/types/analytics";

interface BookSelectorProps {
  books: AnalyticsBookOption[];
  selectedBookId: string;
  onSelect: (bookId: string) => void;
  disabled?: boolean;
}

export function BookSelector({
  books,
  selectedBookId,
  onSelect,
  disabled = false,
}: BookSelectorProps) {
  if (books.length === 0) {
    return (
      <div className={styles.selectorWrapper}>
        <label htmlFor="book-select" className={styles.selectorLabel}>
          eBook:
        </label>
        <select
          id="book-select"
          disabled
          className={styles.selectInput}
        >
          <option>No published eBooks available</option>
        </select>
      </div>
    );
  }

  return (
    <div className={styles.selectorWrapper}>
      <label htmlFor="book-select" className={styles.selectorLabel}>
        eBook:
      </label>
      <select
        id="book-select"
        value={selectedBookId}
        disabled={disabled}
        onChange={(e) => onSelect(e.target.value)}
        className={styles.selectInput}
        aria-label="Select eBook for telemetry analytics"
      >
        {books.map((b) => (
          <option key={b.id} value={b.id}>
            {b.title} — {b.author_name}
          </option>
        ))}
      </select>
    </div>
  );
}

