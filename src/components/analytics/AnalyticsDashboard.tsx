"use client";

import React, {
  useState,
  useRef,
  useTransition,
  useCallback,
} from "react";
import { useRouter, usePathname } from "next/navigation";
import { ShieldCheck, RefreshCw, AlertCircle } from "lucide-react";
import styles from "./analytics.module.css";
import type {
  AuthorBookAnalytics,
  AnalyticsBookOption,
  AnalyticsTimeframe,
} from "@/lib/types/analytics";
import { getAuthorBookAnalyticsAction } from "@/app/dashboard/analytics/actions";
import { BookSelector } from "./BookSelector";
import { TimeframeSelector } from "./TimeframeSelector";
import { KpiCards } from "./KpiCards";
import { ReadingTrendChart } from "./ReadingTrendChart";
import { ProgressDistributionCard } from "./ProgressDistributionCard";
import { RatingsSummaryCard } from "./RatingsSummaryCard";
import { AnalyticsEmptyState } from "./AnalyticsEmptyState";

interface AnalyticsDashboardProps {
  initialBooks: AnalyticsBookOption[];
  initialSelectedBookId: string;
  initialTimeframe: AnalyticsTimeframe;
  initialAnalytics: AuthorBookAnalytics | null;
  initialError?: string;
  isAdmin: boolean;
}

export function AnalyticsDashboard({
  initialBooks,
  initialSelectedBookId,
  initialTimeframe,
  initialAnalytics,
  initialError,
  isAdmin,
}: AnalyticsDashboardProps) {
  const router = useRouter();
  const pathname = usePathname();

  const [selectedBookId, setSelectedBookId] = useState<string>(initialSelectedBookId);
  const [timeframe, setTimeframe] = useState<AnalyticsTimeframe>(initialTimeframe);
  const [analytics, setAnalytics] = useState<AuthorBookAnalytics | null>(initialAnalytics);
  const [error, setError] = useState<string | undefined>(initialError);
  const [isPending, startTransition] = useTransition();

  // Request sequence counter to eliminate asynchronous race conditions
  const requestSeqRef = useRef<number>(0);

  // Find currently selected book
  const activeBook = initialBooks.find((b) => b.id === selectedBookId);

  // Sync URL query params and fetch data with strict race condition prevention
  const updateQueryAndFetch = useCallback(
    (newBookId: string, newTimeframe: AnalyticsTimeframe, isRefresh = false) => {
      const params = new URLSearchParams();
      if (newBookId) params.set("bookId", newBookId);
      if (newTimeframe) params.set("timeframe", newTimeframe);

      const targetUrl = `${pathname}?${params.toString()}`;
      if (isRefresh) {
        router.replace(targetUrl, { scroll: false });
      } else {
        router.push(targetUrl, { scroll: false });
      }

      if (!newBookId) {
        setAnalytics(null);
        return;
      }

      // Increment sequence counter: any previous pending request is immediately superseded
      const currentSeq = ++requestSeqRef.current;

      startTransition(async () => {
        setError(undefined);
        const result = await getAuthorBookAnalyticsAction(newBookId, newTimeframe);

        // Discard stale responses if a newer request was dispatched while this was in flight
        if (currentSeq !== requestSeqRef.current) {
          return;
        }

        if (result.success && result.data) {
          // Strictly verify that the returned payload belongs to the requested book and timeframe
          if (
            result.data.bookId === newBookId &&
            result.data.timeframe === newTimeframe
          ) {
            setAnalytics(result.data);
          }
        } else {
          setError(result.error || "Failed to load book analytics.");
        }
      });
    },
    [pathname, router]
  );

  const handleBookChange = (bookId: string) => {
    setSelectedBookId(bookId);
    updateQueryAndFetch(bookId, timeframe);
  };

  const handleTimeframeChange = (newTimeframe: AnalyticsTimeframe) => {
    setTimeframe(newTimeframe);
    updateQueryAndFetch(selectedBookId, newTimeframe);
  };

  const handleRefresh = () => {
    if (selectedBookId) {
      updateQueryAndFetch(selectedBookId, timeframe, true);
    }
  };

  return (
    <div className={styles.container}>
      {/* Header */}
      <div className={styles.header}>
        <div className={styles.headerRow}>
          <div>
            <h1 className={styles.title}>Author Reader Analytics</h1>
            <p className={styles.subtitle}>
              Monitor real-time reader engagement, reading progress cohorts, and verified reader ratings.
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <span className={styles.telemetryBadge}>
              <ShieldCheck size={14} />
              Privacy-Preserving Telemetry (HMAC-SHA256)
            </span>
            {isAdmin && (
              <span
                style={{
                  fontSize: "0.75rem",
                  padding: "0.25rem 0.5rem",
                  borderRadius: "9999px",
                  background: "rgba(56, 189, 248, 0.15)",
                  color: "#38bdf8",
                  fontWeight: 600,
                  border: "1px solid rgba(56, 189, 248, 0.3)",
                }}
              >
                Admin Mode
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Control bar: eBook selector + Timeframe filters + Refresh button */}
      <div className={styles.controlBar}>
        <BookSelector
          books={initialBooks}
          selectedBookId={selectedBookId}
          onSelect={handleBookChange}
          disabled={initialBooks.length === 0}
        />

        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <TimeframeSelector
            timeframe={timeframe}
            onChange={handleTimeframeChange}
            disabled={initialBooks.length === 0}
          />

          <button
            type="button"
            onClick={handleRefresh}
            disabled={isPending || !selectedBookId}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: "34px",
              height: "34px",
              background: "#0d242a",
              border: "1px solid rgba(45, 212, 191, 0.2)",
              borderRadius: "0.5rem",
              color: isPending ? "#2dd4bf" : "#94a3b8",
              cursor: isPending || !selectedBookId ? "not-allowed" : "pointer",
              transition: "all 0.15s ease",
            }}
            title="Refresh analytics data"
            aria-label="Refresh analytics data"
          >
            <RefreshCw
              size={15}
              style={{
                animation: isPending ? "spin 1s linear infinite" : "none",
              }}
            />
          </button>
        </div>
      </div>

      {/* Error notification banner */}
      {error && (
        <div className={styles.errorBanner}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Conditional Content */}
      {initialBooks.length === 0 ? (
        <AnalyticsEmptyState type="no-books" />
      ) : !analytics && error ? (
        <AnalyticsEmptyState type="error" message={error} />
      ) : analytics ? (
        <>
          {/* Top 4 KPI Metrics */}
          <KpiCards
            totalDownloads={analytics.totalDownloads}
            uniqueReaders={analytics.uniqueReaders}
            readingStarts={analytics.readingStarts}
            completionRatePercent={analytics.completionRatePercent}
            timeframe={analytics.timeframe}
          />

          {/* Activity State Notice if no events recorded */}
          {!analytics.hasRecordedActivity && (
            <AnalyticsEmptyState
              type="no-activity"
              bookTitle={activeBook?.title}
            />
          )}

          {/* Reading Trend SVG Line Chart */}
          <ReadingTrendChart trendPoints={analytics.trendPoints} />

          {/* Secondary Details Grid: Progress Distribution & Ratings Summary */}
          <div className={styles.detailsGrid}>
            <ProgressDistributionCard
              distribution={analytics.progressDistribution}
              readingStarts={analytics.readingStarts}
            />
            <RatingsSummaryCard ratings={analytics.ratingBreakdown} />
          </div>
        </>
      ) : null}

      <style jsx global>{`
        @keyframes spin {
          from {
            transform: rotate(0deg);
          }
          to {
            transform: rotate(360deg);
          }
        }
      `}</style>
    </div>
  );
}
