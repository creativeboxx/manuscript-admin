"use client";

import { useState, useTransition, useMemo } from "react";
import {
  Star,
  Search,
  MessageSquare,
  ShieldAlert,
  Calendar,
  User,
  Filter,
} from "lucide-react";
import type {
  Review,
  ReviewsSummaryStats,
  ReviewRatingFilter,
} from "@/lib/types/review";
import styles from "./reviews.module.css";

interface ReviewsManagerProps {
  initialReviews: Review[];
  initialStats: ReviewsSummaryStats;
  initialTotalCount: number;
  initialError: string | null;
}

export function ReviewsManager({
  initialReviews,
  initialStats,
  initialTotalCount,
  initialError,
}: ReviewsManagerProps) {
  const [reviews] = useState<Review[]>(initialReviews);
  const [selectedRating, setSelectedRating] = useState<ReviewRatingFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [, startTransition] = useTransition();

  // Filter reviews client-side based on rating and search query
  const filteredReviews = useMemo(() => {
    let result = reviews;

    if (selectedRating !== "all") {
      result = result.filter((r) => r.rating === selectedRating);
    }

    const query = searchQuery.trim().toLowerCase();
    if (query) {
      result = result.filter((r) => {
        const title = r.book?.title.toLowerCase() || "";
        const author = r.book?.author_name.toLowerCase() || "";
        const text = r.review_text?.toLowerCase() || "";
        const userId = r.user_id.toLowerCase();
        return (
          title.includes(query) ||
          author.includes(query) ||
          text.includes(query) ||
          userId.includes(query)
        );
      });
    }

    return result;
  }, [reviews, selectedRating, searchQuery]);

  const handleRatingChange = (filter: ReviewRatingFilter) => {
    startTransition(() => {
      setSelectedRating(filter);
    });
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    startTransition(() => {
      setSearchQuery(val);
    });
  };

  return (
    <div className={styles.container}>
      {/* Header */}
      <div className={styles.header}>
        <div className={styles.headerTitleRow}>
          <div>
            <h1 className={styles.title}>Reader Reviews & Ratings</h1>
            <p className={styles.subtitle}>
              Inspect reader feedback and monitor rating metrics across published eBooks.
            </p>
          </div>
          <div className={styles.readOnlyBadge}>
            <Star size={14} />
            <span>Read-Only Moderation</span>
          </div>
        </div>
      </div>

      {initialError && (
        <div className={styles.errorBanner} role="alert">
          <ShieldAlert size={18} />
          <span>{initialError}</span>
        </div>
      )}

      {/* Aggregate Overview Cards */}
      <div className={styles.statsGrid}>
        {/* Total Reviews Card */}
        <div className={styles.statCard}>
          <div className={styles.statHeader}>
            <span>Total Reviews</span>
            <MessageSquare size={16} />
          </div>
          <div className={styles.statValue}>
            {initialStats.total_reviews.toLocaleString()}
          </div>
          <div className={styles.statSubtext}>
            Across all published catalog volumes
          </div>
        </div>

        {/* Average Rating Card */}
        <div className={styles.statCard}>
          <div className={styles.statHeader}>
            <span>Average Rating</span>
            <Star size={16} className={styles.starFilled} />
          </div>
          <div className={styles.statValue}>
            {initialStats.average_rating > 0
              ? initialStats.average_rating.toFixed(1)
              : "0.0"}
            <span style={{ fontSize: "1rem", color: "#64748b", fontWeight: 400 }}>
              / 5.0
            </span>
          </div>
          <div className={styles.statSubtext}>
            Dynamic authoritative calculation
          </div>
        </div>

        {/* Star Distribution Breakdown Card */}
        <div className={styles.statCard} style={{ gridColumn: "span 2" }}>
          <div className={styles.statHeader}>
            <span>Rating Breakdown</span>
            <Filter size={16} />
          </div>
          <div className={styles.distributionList}>
            {[5, 4, 3, 2, 1].map((stars) => {
              const count =
                stars === 5
                  ? initialStats.five_star_count
                  : stars === 4
                  ? initialStats.four_star_count
                  : stars === 3
                  ? initialStats.three_star_count
                  : stars === 2
                  ? initialStats.two_star_count
                  : initialStats.one_star_count;
              const total = initialStats.total_reviews;
              const pct = total > 0 ? (count / total) * 100 : 0;

              return (
                <div key={stars} className={styles.distributionRow}>
                  <span className={styles.distributionLabel}>
                    {stars} <Star size={11} className={styles.starFilled} />
                  </span>
                  <div className={styles.distributionBarTrack}>
                    <div
                      className={styles.distributionBarFill}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className={styles.distributionCount}>
                    {count.toLocaleString()}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Toolbar & Filter Bar */}
      <div className={styles.toolbar}>
        <div className={styles.searchBox}>
          <Search size={16} className={styles.searchIcon} />
          <input
            type="text"
            placeholder="Search by title, author, or review text..."
            value={searchQuery}
            onChange={handleSearchChange}
            className={styles.searchInput}
          />
        </div>

        <div className={styles.filterGroup}>
          <button
            type="button"
            className={`${styles.filterBtn} ${
              selectedRating === "all" ? styles.filterBtnActive : ""
            }`}
            onClick={() => handleRatingChange("all")}
          >
            All Ratings ({initialTotalCount})
          </button>
          {[5, 4, 3, 2, 1].map((ratingVal) => (
            <button
              key={ratingVal}
              type="button"
              className={`${styles.filterBtn} ${
                selectedRating === ratingVal ? styles.filterBtnActive : ""
              }`}
              onClick={() => handleRatingChange(ratingVal as ReviewRatingFilter)}
            >
              <Star size={12} className={styles.starFilled} />
              {ratingVal} Star
            </button>
          ))}
        </div>
      </div>

      {/* Reviews List */}
      <div className={styles.reviewsList}>
        {filteredReviews.length === 0 ? (
          <div className={styles.emptyState}>
            <MessageSquare size={36} className={styles.emptyIcon} />
            <h3 className={styles.emptyTitle}>No Reviews Found</h3>
            <p className={styles.emptyText}>
              {searchQuery || selectedRating !== "all"
                ? "No reviews match the selected filter criteria. Try clearing search or rating filters."
                : "No reviews have been submitted for published eBooks yet."}
            </p>
          </div>
        ) : (
          filteredReviews.map((review) => (
            <div key={review.id} className={styles.reviewCard}>
              <div className={styles.reviewHeader}>
                <div className={styles.bookInfo}>
                  <h4 className={styles.bookTitle}>
                    {review.book?.title || "Unknown Book"}
                  </h4>
                  <p className={styles.bookAuthor}>
                    by {review.book?.author_name || "Unknown Author"}
                  </p>
                </div>

                <div className={styles.ratingStars}>
                  {[1, 2, 3, 4, 5].map((starNum) => (
                    <Star
                      key={starNum}
                      size={15}
                      className={
                        starNum <= review.rating
                          ? styles.starFilled
                          : styles.starEmpty
                      }
                    />
                  ))}
                </div>
              </div>

              <div className={styles.reviewBody}>
                {review.review_text ? (
                  review.review_text
                ) : (
                  <span className={styles.noComment}>
                    Rating submitted without commentary.
                  </span>
                )}
              </div>

              <div className={styles.reviewFooter}>
                <span className={styles.reviewerBadge}>
                  <User size={13} />
                  User: {review.user_id.slice(0, 8)}...
                </span>
                <span className={styles.timeBadge}>
                  <Calendar size={13} style={{ marginRight: 4 }} />
                  {new Date(review.created_at).toLocaleDateString("en-US", {
                    year: "numeric",
                    month: "short",
                    day: "numeric",
                  })}
                </span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
