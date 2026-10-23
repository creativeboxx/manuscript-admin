import Link from "next/link";
import styles from "@/app/dashboard/section.module.css";
import formStyles from "./newBook.module.css";
import { ArrowLeft, ShieldAlert, UploadCloud, ImageIcon, FileText } from "lucide-react";

export default function NewBookPage() {
  return (
    <div className={styles.container}>
      <div className={styles.headerRow}>
        <div className={styles.titleArea}>
          <Link href="/dashboard/books" className={formStyles.backLink}>
            <ArrowLeft size={14} />
            <span>Back to Books Catalog</span>
          </Link>
          <h1 className={styles.title}>Add New Ebook</h1>
          <p className={styles.subtitle}>
            Previewing the ebook ingestion metadata and private storage upload layout.
          </p>
        </div>
      </div>

      <div className={styles.disclaimerBanner}>
        <ShieldAlert size={18} style={{ flexShrink: 0 }} />
        <span>
          <strong>Action Restricted:</strong> Book uploads and mutations to Supabase Storage are disabled in Milestone 1 per security guidelines.
        </span>
      </div>

      <div className={formStyles.formCard}>
        <div className={formStyles.sectionTitle}>
          <span>1. Book Metadata</span>
          <span className="badge-mint">Draft Interface</span>
        </div>

        <div className={formStyles.grid2}>
          <div className={formStyles.field}>
            <label className={formStyles.label}>Ebook Title</label>
            <input
              type="text"
              placeholder="e.g. The Architecture of Silence"
              className={formStyles.input}
              disabled
            />
          </div>

          <div className={formStyles.field}>
            <label className={formStyles.label}>Primary Author / Creator</label>
            <input
              type="text"
              placeholder="e.g. Elena Rostova"
              className={formStyles.input}
              disabled
            />
          </div>
        </div>

        <div className={formStyles.grid2}>
          <div className={formStyles.field}>
            <label className={formStyles.label}>Genre Classification</label>
            <select className={formStyles.select} disabled>
              <option>Select genre from &apos;genres&apos; table...</option>
              <option>Literary Fiction</option>
              <option>Speculative Fiction</option>
              <option>Essays & Philosophy</option>
            </select>
          </div>

          <div className={formStyles.field}>
            <label className={formStyles.label}>ISBN / Unique Identifier</label>
            <input
              type="text"
              placeholder="e.g. 978-3-16-148410-0"
              className={formStyles.input}
              disabled
            />
          </div>
        </div>

        <div className={formStyles.field}>
          <label className={formStyles.label}>Synopsis / Description</label>
          <textarea
            placeholder="Detailed book description..."
            rows={4}
            className={formStyles.textarea}
            disabled
          />
        </div>

        <div className={formStyles.sectionTitle} style={{ marginTop: 20 }}>
          <span>2. Asset Ingestion (Supabase Storage)</span>
          <span className="badge-amber">Storage Uploads Locked</span>
        </div>

        <div className={formStyles.grid2}>
          <div className={formStyles.uploadBox}>
            <ImageIcon size={24} className={formStyles.uploadIcon} />
            <span className={formStyles.uploadTitle}>Cover Image Asset</span>
            <span className={formStyles.uploadDesc}>
              Targets private storage bucket (WebP, JPEG, PNG)
            </span>
          </div>

          <div className={formStyles.uploadBox}>
            <FileText size={24} className={formStyles.uploadIcon} />
            <span className={formStyles.uploadTitle}>Manuscript File (EPUB / PDF)</span>
            <span className={formStyles.uploadDesc}>
              Targets encrypted manuscript storage bucket
            </span>
          </div>
        </div>

        <div className={formStyles.actionsRow}>
          <button type="button" disabled className={formStyles.disabledBtn}>
            <UploadCloud size={16} />
            <span>Publishing Ingestion Disabled (Milestone 1)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
