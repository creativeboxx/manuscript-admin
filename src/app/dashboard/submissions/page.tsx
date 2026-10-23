import styles from "../section.module.css";
import { Inbox, Search, ShieldAlert, Sparkles } from "lucide-react";

export default function SubmissionsPage() {
  return (
    <div className={styles.container}>
      <div className={styles.headerRow}>
        <div className={styles.titleArea}>
          <h1 className={styles.title}>Author Submissions</h1>
          <p className={styles.subtitle}>
            Review manuscript submissions received from the author submission portal.
          </p>
        </div>
      </div>

      <div className={styles.disclaimerBanner}>
        <ShieldAlert size={18} style={{ flexShrink: 0 }} />
        <span>
          <strong>Milestone 1 Scope:</strong> Moderation workflows (approve, reject, request revision) are deferred to Milestone 2.
        </span>
      </div>

      <div className={styles.toolbar}>
        <div className={styles.searchWrapper}>
          <Search size={16} className={styles.searchIcon} />
          <input
            type="text"
            placeholder="Search by submission title or author..."
            className={styles.searchInput}
            readOnly
          />
        </div>

        <div className={styles.filterGroup}>
          <span className={`${styles.filterChip} ${styles.filterChipActive}`}>All Submissions</span>
          <span className={styles.filterChip}>Under Review</span>
          <span className={styles.filterChip}>Approved</span>
          <span className={styles.filterChip}>Rejected</span>
        </div>
      </div>

      <div className={styles.contentCard}>
        <div className={styles.emptyState}>
          <div className={styles.emptyIcon}>
            <Inbox size={28} />
          </div>
          <h2 className={styles.emptyTitle}>Submissions Pipeline Ready</h2>
          <p className={styles.emptySubtitle}>
            The <code>submissions</code> table in your Supabase backend is registered.
            Live queue streaming and submission review cards will activate in the moderation milestone.
          </p>
          <div style={{ marginTop: 8 }}>
            <span className="badge-neutral">
              <Sparkles size={12} />
              Read-Only Navigation Verified
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
