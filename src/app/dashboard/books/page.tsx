import Link from "next/link";
import styles from "../section.module.css";
import { BookCopy, Plus, Search, ShieldAlert, Sparkles } from "lucide-react";

export default function BooksPage() {
  return (
    <div className={styles.container}>
      <div className={styles.headerRow}>
        <div className={styles.titleArea}>
          <h1 className={styles.title}>Books Catalog</h1>
          <p className={styles.subtitle}>
            Manage and monitor ebooks in the Manuscript publishing catalog.
          </p>
        </div>
        <Link href="/dashboard/books/new" className={styles.primaryBtn}>
          <Plus size={16} />
          <span>Add Book Shell</span>
        </Link>
      </div>

      <div className={styles.disclaimerBanner}>
        <ShieldAlert size={18} style={{ flexShrink: 0 }} />
        <span>
          <strong>Milestone 1 Scope:</strong> Catalog manipulation, publishing, editing, and deletion operations are restricted until backend read verification is completed.
        </span>
      </div>

      <div className={styles.toolbar}>
        <div className={styles.searchWrapper}>
          <Search size={16} className={styles.searchIcon} />
          <input
            type="text"
            placeholder="Search by title, author, or ISBN..."
            className={styles.searchInput}
            readOnly
          />
        </div>

        <div className={styles.filterGroup}>
          <span className={`${styles.filterChip} ${styles.filterChipActive}`}>All Catalog</span>
          <span className={styles.filterChip}>Published</span>
          <span className={styles.filterChip}>Drafts</span>
          <span className={styles.filterChip}>Archived</span>
        </div>
      </div>

      <div className={styles.contentCard}>
        <div className={styles.emptyState}>
          <div className={styles.emptyIcon}>
            <BookCopy size={28} />
          </div>
          <h2 className={styles.emptyTitle}>Books Schema Connected</h2>
          <p className={styles.emptySubtitle}>
            The <code>books</code> table and private storage buckets are mapped from your Supabase instance.
            In Milestone 2, live queries and catalog indexing will populate this view.
          </p>
          <div style={{ marginTop: 8 }}>
            <span className="badge-mint">
              <Sparkles size={12} />
              Ready for Milestone 2 Catalog Hook
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
