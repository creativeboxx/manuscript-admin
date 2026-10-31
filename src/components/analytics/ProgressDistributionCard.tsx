"use client";

import React from "react";
import { BarChart2 } from "lucide-react";
import styles from "./analytics.module.css";
import type { ProgressDistribution } from "@/lib/types/analytics";

interface ProgressDistributionCardProps {
  distribution: ProgressDistribution;
  readingStarts: number;
}

const QUARTILES: { key: keyof ProgressDistribution; label: string }[] = [
  { key: "0-25%", label: "0 – 25%" },
  { key: "26-50%", label: "26 – 50%" },
  { key: "51-75%", label: "51 – 75%" },
  { key: "76-100%", label: "76 – 100%" },
];

export function ProgressDistributionCard({
  distribution,
  readingStarts,
}: ProgressDistributionCardProps) {
  return (
    <div className={styles.sectionCard}>
      <div className={styles.cardHeaderRow}>
        <div>
          <h3 className={styles.cardTitle}>
            <BarChart2 size={18} style={{ color: "#2dd4bf" }} />
            Reading Progress Distribution
          </h3>
          <span className={styles.cardSubtitle}>
            Reader cohorts based on their maximum recorded reading depth
          </span>
        </div>
      </div>

      <div className={styles.distributionList}>
        {QUARTILES.map(({ key, label }) => {
          const count = distribution[key] || 0;
          const percentOfStarts =
            readingStarts > 0 ? Math.round((count / readingStarts) * 100) : 0;

          return (
            <div key={key} className={styles.distributionRow}>
              <span className={styles.distributionLabel}>{label}</span>
              <div className={styles.distributionBarTrack}>
                <div
                  className={styles.distributionBarFill}
                  style={{ width: `${Math.min(100, percentOfStarts)}%` }}
                  title={`${count} readers (${percentOfStarts}%)`}
                />
              </div>
              <span className={styles.distributionCount}>
                {count}{" "}
                <small style={{ color: "#64748b", fontWeight: 400 }}>
                  ({percentOfStarts}%)
                </small>
              </span>
            </div>
          );
        })}
      </div>

      <div
        style={{
          marginTop: "0.5rem",
          paddingTop: "0.75rem",
          borderTop: "1px solid rgba(255, 255, 255, 0.06)",
          fontSize: "0.75rem",
          color: "#64748b",
          lineHeight: 1.4,
        }}
      >
        Note: Download-only installations are excluded. Groups reflect only readers who have initiated reading (<code style={{ color: "#94a3b8" }}>has_started = true</code>).
      </div>
    </div>
  );
}

