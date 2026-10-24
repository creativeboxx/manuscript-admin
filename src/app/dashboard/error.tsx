"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertCircle, RefreshCw, ArrowLeft } from "lucide-react";
import styles from "./section.module.css";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[DashboardError]", error);
  }, [error]);

  return (
    <div className={styles.container}>
      <div className={styles.contentCard} style={{ padding: "48px 24px" }}>
        <div className={styles.emptyState}>
          <div className={styles.emptyIcon} style={{ color: "#ef4444" }}>
            <AlertCircle size={24} />
          </div>
          <h2 className={styles.emptyTitle}>An Error Occurred</h2>
          <p className={styles.emptySubtitle}>
            {error?.message && !error.message.includes("Minified React error")
              ? error.message
              : "A problem occurred while rendering this dashboard section. If you just uploaded an asset, your changes may have been saved."}
          </p>
          {error?.digest && (
            <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
              Digest ID: {error.digest}
            </span>
          )}
          <div style={{ display: "flex", gap: "10px", marginTop: "8px" }}>
            <button type="button" onClick={() => reset()} className={styles.primaryBtn}>
              <RefreshCw size={14} />
              <span>Try Again</span>
            </button>
            <Link href="/dashboard/books" className={styles.filterChip}>
              <ArrowLeft size={14} style={{ display: "inline", verticalAlign: "middle", marginRight: "4px" }} />
              <span>Books Catalogue</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
