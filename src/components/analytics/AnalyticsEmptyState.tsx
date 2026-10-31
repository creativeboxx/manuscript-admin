"use client";

import React from "react";
import Link from "next/link";
import { BookOpen, Sparkles, AlertCircle, ArrowRight } from "lucide-react";
import styles from "./analytics.module.css";

interface AnalyticsEmptyStateProps {
  type: "no-books" | "no-activity" | "error";
  message?: string;
  bookTitle?: string;
}

export function AnalyticsEmptyState({
  type,
  message,
  bookTitle,
}: AnalyticsEmptyStateProps) {
  if (type === "no-books") {
    return (
      <div className={styles.stateCard}>
        <div className={styles.stateIcon}>
          <BookOpen size={28} />
        </div>
        <h3 className={styles.stateTitle}>No Published Books Found</h3>
        <p className={styles.stateSubtitle}>
          Reader telemetry is recorded only for published books in your catalogue. Once you publish a book and readers download or open it, comprehensive telemetry metrics will appear here.
        </p>
        <Link
          href="/dashboard/books"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.5rem",
            marginTop: "0.5rem",
            padding: "0.5rem 1rem",
            background: "#2dd4bf",
            color: "#042f2e",
            borderRadius: "0.5rem",
            fontSize: "0.875rem",
            fontWeight: 600,
            textDecoration: "none",
          }}
        >
          <span>Go to Book Catalogue</span>
          <ArrowRight size={16} />
        </Link>
      </div>
    );
  }

  if (type === "error") {
    return (
      <div className={styles.stateCard} style={{ borderColor: "rgba(239, 68, 68, 0.3)" }}>
        <div className={styles.stateIcon} style={{ background: "rgba(239, 68, 68, 0.1)", color: "#f87171" }}>
          <AlertCircle size={28} />
        </div>
        <h3 className={styles.stateTitle}>Unable to Load Analytics</h3>
        <p className={styles.stateSubtitle}>
          {message || "An unexpected error occurred while communicating with the analytics engine. Please ensure you have permission to view telemetry for this book."}
        </p>
      </div>
    );
  }

  // no-activity
  return (
    <div className={styles.stateCard}>
      <div className={styles.stateIcon}>
        <Sparkles size={28} />
      </div>
      <h3 className={styles.stateTitle}>No Reading Activity Recorded Yet</h3>
      <p className={styles.stateSubtitle}>
        {bookTitle ? (
          <>
            <strong>{bookTitle}</strong> does not have any recorded reader downloads or reading sessions in the selected timeframe.
          </>
        ) : (
          "This book does not have any recorded reader downloads or reading sessions in the selected timeframe."
        )}
      </p>
      <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
        Telemetry events automatically sync whenever reader installations download chapters, trigger reading sessions, or submit reviews.
      </div>
    </div>
  );
}

