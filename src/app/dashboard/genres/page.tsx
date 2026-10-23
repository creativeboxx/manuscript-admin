import styles from "../section.module.css";
import { Tags, Search, FolderTree } from "lucide-react";

export default function GenresPage() {
  return (
    <div className={styles.container}>
      <div className={styles.headerRow}>
        <div className={styles.titleArea}>
          <h1 className={styles.title}>Genres & Taxonomy</h1>
          <p className={styles.subtitle}>
            Organize discovery categories and tags for the Manuscript reader application.
          </p>
        </div>
      </div>

      <div className={styles.toolbar}>
        <div className={styles.searchWrapper}>
          <Search size={16} className={styles.searchIcon} />
          <input
            type="text"
            placeholder="Search genre names or slugs..."
            className={styles.searchInput}
            readOnly
          />
        </div>

        <div className={styles.filterGroup}>
          <span className={`${styles.filterChip} ${styles.filterChipActive}`}>Active Taxonomy</span>
          <span className={styles.filterChip}>Archived Tags</span>
        </div>
      </div>

      <div className={styles.contentCard}>
        <div className={styles.emptyState}>
          <div className={styles.emptyIcon}>
            <Tags size={28} />
          </div>
          <h2 className={styles.emptyTitle}>Genres Taxonomy Ready</h2>
          <p className={styles.emptySubtitle}>
            Connected to the <code>genres</code> table in Supabase. Category mapping and sorting controls will be wired in the data binding milestone.
          </p>
          <div style={{ marginTop: 8 }}>
            <span className="badge-mint">
              <FolderTree size={12} />
              Taxonomy Shell Prepared
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
