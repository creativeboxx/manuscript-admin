"use client";

import React from "react";
import { Download, Users, BookOpen, CheckCircle2 } from "lucide-react";
import styles from "./analytics.module.css";
import type { AnalyticsTimeframe } from "@/lib/types/analytics";

interface KpiCardsProps {
  totalDownloads: number;
  uniqueReaders: number;
  readingStarts: number;
  completionRatePercent: number;
  timeframe: AnalyticsTimeframe;
}

export function KpiCards({
  totalDownloads,
  uniqueReaders,
  readingStarts,
  completionRatePercent,
  timeframe,
}: KpiCardsProps) {
  const timeframeLabel =
    timeframe === "7d"
      ? "in past 7 days"
      : timeframe === "30d"
      ? "in past 30 days"
      : timeframe === "90d"
      ? "in past 90 days"
      : "all-time total";

  return (
    <div className={styles.statsGrid}>
      {/* 1. Total Downloads */}
      <div className={styles.statCard}>
        <div className={styles.statHeader}>
          <span>Total Downloads</span>
          <div className={styles.statIconWrapper}>
            <Download size={16} />
          </div>
        </div>
        <div className={styles.statValue}>
          {totalDownloads.toLocaleString()}
        </div>
        <div className={styles.statSubtext}>
          Manuscript packages retrieved ({timeframeLabel})
        </div>
      </div>

      {/* 2. Unique Readers */}
      <div className={styles.statCard}>
        <div className={styles.statHeader}>
          <span>Unique Readers</span>
          <div className={styles.statIconWrapper}>
            <Users size={16} />
          </div>
        </div>
        <div className={styles.statValue}>
          {uniqueReaders.toLocaleString()}
        </div>
        <div className={styles.statSubtext}>
          Distinct app installations ({timeframeLabel})
        </div>
      </div>

      {/* 3. Reading Starts */}
      <div className={styles.statCard}>
        <div className={styles.statHeader}>
          <span>Reading Starts</span>
          <div className={styles.statIconWrapper}>
            <BookOpen size={16} />
          </div>
        </div>
        <div className={styles.statValue}>
          {readingStarts.toLocaleString()}
        </div>
        <div className={styles.statSubtext}>
          Installations that actually opened the book
        </div>
      </div>

      {/* 4. Completion Rate */}
      <div className={styles.statCard}>
        <div className={styles.statHeader}>
          <span>Completion Rate</span>
          <div className={styles.statIconWrapper}>
            <CheckCircle2 size={16} />
          </div>
        </div>
        <div className={styles.statValue}>
          {completionRatePercent > 0
            ? `${completionRatePercent.toFixed(1)}%`
            : "0.0%"}
        </div>
        <div className={styles.statSubtext}>
          Completed readers relative to reading starts
        </div>
      </div>
    </div>
  );
}

