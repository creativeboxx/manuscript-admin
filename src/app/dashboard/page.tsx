import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdminAuth } from "@/lib/auth/admin";
import { getDashboardStatsAction } from "./actions";
import styles from "./dashboard.module.css";
import {
  BookCheck,
  FileEdit,
  Archive,
  BookCopy,
  Inbox,
  Tags,
  HardDrive,
  ArrowRight,
  ShieldCheck,
  Database,
  Info,
  Server,
} from "lucide-react";

export default async function DashboardOverviewPage() {
  const auth = await getAdminAuth();

  if (!auth.isAdmin) {
    redirect("/dashboard/analytics");
  }

  const { data: stats } = await getDashboardStatsAction();

  return (
    <div className={styles.container}>
      {/* Welcome Hero */}
      <section className={styles.welcomeCard}>
        <div className={styles.welcomeGlow} />
        <div className={styles.welcomeHeader}>
          <div>
            <h1 className={styles.welcomeTitle}>Manuscript Admin Console</h1>
            <p className={styles.welcomeSubtitle}>
              Welcome back, {auth.user?.email}. Secure operational control for ebook catalog,
              genre taxonomy, and author submission pipelines.
            </p>
          </div>
          <span className="badge-neutral">
            <ShieldCheck size={13} />
            Session: {auth.role}
          </span>
        </div>
      </section>

      {/* Primary Metrics Grid */}
      <div className={styles.statsGrid}>
        {/* 1. Published Books */}
        <div className={styles.statCard}>
          <div className={styles.statHeader}>
            <span className={styles.statLabel}>Published Books</span>
            <div className={styles.statIconWrapper}>
              <BookCheck size={18} />
            </div>
          </div>
          <div className={styles.statValue}>
            {stats.publishedBooks.value !== null ? stats.publishedBooks.value : "—"}
          </div>
          <div className={styles.statFooter}>
            <span>
              {stats.publishedBooks.status === "available"
                ? "Live in reader catalog"
                : stats.publishedBooks.error || "Unable to load"}
            </span>
          </div>
        </div>

        {/* 2. Draft Books */}
        <div className={styles.statCard}>
          <div className={styles.statHeader}>
            <span className={styles.statLabel}>Draft Books</span>
            <div className={styles.statIconWrapper}>
              <FileEdit size={18} />
            </div>
          </div>
          <div className={styles.statValue}>
            {stats.draftBooks.value !== null ? stats.draftBooks.value : "—"}
          </div>
          <div className={styles.statFooter}>
            <span>
              {stats.draftBooks.status === "available"
                ? "In preparation / draft"
                : stats.draftBooks.error || "Unable to load"}
            </span>
          </div>
        </div>

        {/* 3. Unpublished Books */}
        <div className={styles.statCard}>
          <div className={styles.statHeader}>
            <span className={styles.statLabel}>Unpublished Books</span>
            <div className={styles.statIconWrapper}>
              <Archive size={18} />
            </div>
          </div>
          <div className={styles.statValue}>
            {stats.unpublishedBooks.value !== null ? stats.unpublishedBooks.value : "—"}
          </div>
          <div className={styles.statFooter}>
            <span>
              {stats.unpublishedBooks.status === "available"
                ? "Archived / unlisted"
                : stats.unpublishedBooks.error || "Unable to load"}
            </span>
          </div>
        </div>

        {/* 4. Total Genres */}
        <div className={styles.statCard}>
          <div className={styles.statHeader}>
            <span className={styles.statLabel}>Total Genres</span>
            <div className={styles.statIconWrapper}>
              <Tags size={18} />
            </div>
          </div>
          <div className={styles.statValue}>
            {stats.totalGenres.value !== null ? stats.totalGenres.value : "—"}
          </div>
          <div className={styles.statFooter}>
            <span>
              {stats.totalGenres.status === "available"
                ? "Active taxonomy categories"
                : stats.totalGenres.error || "Unable to load"}
            </span>
          </div>
        </div>

        {/* 5. Pending Submissions */}
        <div className={styles.statCard}>
          <div className={styles.statHeader}>
            <span className={styles.statLabel}>Pending Submissions</span>
            <div className={styles.statIconWrapper}>
              <Inbox size={18} />
            </div>
          </div>
          <div className={styles.statValue}>
            {stats.pendingSubmissions.value !== null ? stats.pendingSubmissions.value : "—"}
          </div>
          <div className={styles.statFooter}>
            <span>
              {stats.pendingSubmissions.status === "available"
                ? "Awaiting editorial review"
                : stats.pendingSubmissions.error || "Queue moderation pending setup"}
            </span>
          </div>
        </div>

        {/* 6. Storage Buckets */}
        <div className={styles.statCard}>
          <div className={styles.statHeader}>
            <span className={styles.statLabel}>Storage Buckets</span>
            <div className={styles.statIconWrapper}>
              <HardDrive size={18} />
            </div>
          </div>
          <div className={styles.statValue}>3</div>
          <div className={styles.statFooter}>
            <span>Private Storage Buckets configured</span>
          </div>
        </div>
      </div>

      {/* Main Grid: Backend Connection & Quick Nav */}
      <div className={styles.sectionGrid}>
        {/* Backend Connectivity Status */}
        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>
              <Database size={16} />
              <span>Backend Architecture & Connectivity</span>
            </h2>
            <span className="badge-emerald">Live Configuration</span>
          </div>

          <div className={styles.configList}>
            <div className={styles.configItem}>
              <span className={styles.configKey}>
                <Server size={15} />
                Supabase URL
              </span>
              <span className={styles.configVal}>https://cofybuofqgyasyyqitwc.supabase.co</span>
            </div>

            <div className={styles.configItem}>
              <span className={styles.configKey}>
                <ShieldCheck size={15} />
                Authorization Mode
              </span>
              <span className={styles.configVal}>Trusted Server-Side Auth (SSR)</span>
            </div>

            <div className={styles.configItem}>
              <span className={styles.configKey}>
                <Database size={15} />
                Managed Tables
              </span>
              <span className={styles.configVal}>books · genres · submissions</span>
            </div>

            <div className={styles.configItem}>
              <span className={styles.configKey}>
                <HardDrive size={15} />
                Storage Architecture
              </span>
              <span className={styles.configVal}>3 Private Storage Buckets</span>
            </div>
          </div>

          <div className={styles.noticeBanner}>
            <Info size={18} className={styles.noticeIcon} />
            <div>
              <strong>Milestone 1 Scope:</strong> Authentication and dashboard navigation
              shells are initialized. Per specifications, database mutations and storage policy changes
              are restricted until testing and authorization are verified.
            </div>
          </div>
        </div>

        {/* Quick Actions */}
        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>Quick Navigation</h2>
          </div>

          <div className={styles.quickActions}>
            <Link href="/dashboard/books" className={styles.actionBtn}>
              <div className={styles.actionLeft}>
                <BookCopy size={16} className={styles.actionIcon} />
                <span>Browse Catalog</span>
              </div>
              <ArrowRight size={15} />
            </Link>

            <Link href="/dashboard/books/new" className={styles.actionBtn}>
              <div className={styles.actionLeft}>
                <BookCopy size={16} className={styles.actionIcon} />
                <span>Add Book Shell</span>
              </div>
              <ArrowRight size={15} />
            </Link>

            <Link href="/dashboard/submissions" className={styles.actionBtn}>
              <div className={styles.actionLeft}>
                <Inbox size={16} className={styles.actionIcon} />
                <span>Review Submissions</span>
              </div>
              <ArrowRight size={15} />
            </Link>

            <Link href="/dashboard/genres" className={styles.actionBtn}>
              <div className={styles.actionLeft}>
                <Tags size={16} className={styles.actionIcon} />
                <span>Manage Genres</span>
              </div>
              <ArrowRight size={15} />
            </Link>

            <Link href="/dashboard/settings" className={styles.actionBtn}>
              <div className={styles.actionLeft}>
                <Server size={16} className={styles.actionIcon} />
                <span>System & Auth Settings</span>
              </div>
              <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
