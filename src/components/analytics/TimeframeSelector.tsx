"use client";

import React from "react";
import styles from "./analytics.module.css";
import type { AnalyticsTimeframe } from "@/lib/types/analytics";

interface TimeframeSelectorProps {
  timeframe: AnalyticsTimeframe;
  onChange: (timeframe: AnalyticsTimeframe) => void;
  disabled?: boolean;
}

const TIMEFRAMES: { value: AnalyticsTimeframe; label: string }[] = [
  { value: "7d", label: "7 Days" },
  { value: "30d", label: "30 Days" },
  { value: "90d", label: "90 Days" },
  { value: "all", label: "All Time" },
];

export function TimeframeSelector({
  timeframe,
  onChange,
  disabled = false,
}: TimeframeSelectorProps) {
  return (
    <div
      className={styles.timeframeGroup}
      role="group"
      aria-label="Analytics Timeframe Filter"
    >
      {TIMEFRAMES.map((tf) => {
        const isActive = timeframe === tf.value;
        return (
          <button
            key={tf.value}
            type="button"
            disabled={disabled}
            onClick={() => onChange(tf.value)}
            className={`${styles.timeframeBtn} ${
              isActive ? styles.timeframeBtnActive : ""
            }`}
            aria-pressed={isActive}
          >
            {tf.label}
          </button>
        );
      })}
    </div>
  );
}

