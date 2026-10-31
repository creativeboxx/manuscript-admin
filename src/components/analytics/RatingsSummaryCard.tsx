"use client";

import React from "react";
import { Star, MessageSquare } from "lucide-react";
import styles from "./analytics.module.css";
import type { RatingBreakdown } from "@/lib/types/analytics";

interface RatingsSummaryCardProps {
  ratings: RatingBreakdown;
}

export function RatingsSummaryCard({ ratings }: RatingsSummaryCardProps) {
  const {
    averageRating = 0,
    totalReviews = 0,
    fiveStarCount = 0,
    fourStarCount = 0,
    threeStarCount = 0,
    twoStarCount = 0,
    oneStarCount = 0,
  } = ratings;

  const starTiers = [
    { stars: 5, label: "5 ★", count: fiveStarCount },
    { stars: 4, label: "4 ★", count: fourStarCount },
    { stars: 3, label: "3 ★", count: threeStarCount },
    { stars: 2, label: "2 ★", count: twoStarCount },
    { stars: 1, label: "1 ★", count: oneStarCount },
  ];

  return (
    <div className={styles.sectionCard}>
      <div className={styles.cardHeaderRow}>
        <div>
          <h3 className={styles.cardTitle}>
            <Star size={18} style={{ color: "#fbbf24" }} />
            Reader Ratings & Feedback
          </h3>
          <span className={styles.cardSubtitle}>
            Verified reader reviews aggregated across client submissions
          </span>
        </div>
      </div>

      {/* Big Score Box */}
      <div className={styles.ratingScoreBox}>
        <div className={styles.bigRating}>
          {totalReviews > 0 ? averageRating.toFixed(1) : "—"}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
          <div className={styles.starsRow}>
            {[1, 2, 3, 4, 5].map((star) => (
              <Star
                key={star}
                size={18}
                className={
                  star <= Math.round(averageRating)
                    ? styles.starFilled
                    : styles.starEmpty
                }
              />
            ))}
          </div>
          <div style={{ fontSize: "0.75rem", color: "#94a3b8", display: "flex", alignItems: "center", gap: "0.35rem" }}>
            <MessageSquare size={13} />
            <span>
              {totalReviews === 1
                ? "1 verified review"
                : `${totalReviews.toLocaleString()} verified reviews`}
            </span>
          </div>
        </div>
      </div>

      {/* Star distribution breakdown */}
      <div className={styles.distributionList}>
        {starTiers.map(({ stars, label, count }) => {
          const percent =
            totalReviews > 0 ? Math.round((count / totalReviews) * 100) : 0;

          return (
            <div key={stars} className={styles.distributionRow}>
              <span className={styles.distributionLabel} style={{ width: "36px" }}>
                {label}
              </span>
              <div className={styles.distributionBarTrack}>
                <div
                  className={styles.distributionBarFillAmber}
                  style={{ width: `${Math.min(100, percent)}%` }}
                  title={`${count} reviews (${percent}%)`}
                />
              </div>
              <span className={styles.distributionCount}>
                {count}{" "}
                <small style={{ color: "#64748b", fontWeight: 400 }}>
                  ({percent}%)
                </small>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

