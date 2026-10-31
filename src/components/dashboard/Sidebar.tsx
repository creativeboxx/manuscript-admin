"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  BookCopy,
  PlusCircle,
  Inbox,
  Tags,
  Settings,
  LogOut,
  BookOpen,
  X,
  Star,
  BarChart3,
} from "lucide-react";
import styles from "./Sidebar.module.css";

interface SidebarProps {
  userEmail?: string | null;
  role?: string;
  isOpen?: boolean;
  onClose?: () => void;
}

const navItems = [
  {
    name: "Overview",
    href: "/dashboard",
    icon: LayoutDashboard,
    exact: true,
  },
  {
    name: "Books",
    href: "/dashboard/books",
    icon: BookCopy,
    exact: true,
  },
  {
    name: "Analytics",
    href: "/dashboard/analytics",
    icon: BarChart3,
    exact: false,
  },
  {
    name: "Add Book",
    href: "/dashboard/books/new",
    icon: PlusCircle,
    exact: false,
  },
  {
    name: "Submissions",
    href: "/dashboard/submissions",
    icon: Inbox,
    exact: false,
  },
  {
    name: "Genres",
    href: "/dashboard/genres",
    icon: Tags,
    exact: false,
  },
  {
    name: "Reviews",
    href: "/dashboard/reviews",
    icon: Star,
    exact: false,
  },
  {
    name: "Settings",
    href: "/dashboard/settings",
    icon: Settings,
    exact: false,
  },
];

export function Sidebar({ userEmail, role, isOpen = false, onClose }: SidebarProps) {
  const pathname = usePathname();

  const userInitial = userEmail ? userEmail.charAt(0).toUpperCase() : "A";
  const isAdmin = role?.toLowerCase().includes("admin");
  const visibleNavItems = isAdmin
    ? navItems
    : navItems.filter((item) => item.href === "/dashboard/analytics");

  const isItemActive = (href: string, exact: boolean) => {
    if (exact) {
      return pathname === href;
    }
    return pathname.startsWith(href);
  };

  return (
    <>
      {isOpen && <div className={styles.backdrop} onClick={onClose} />}

      <aside className={`${styles.sidebar} ${isOpen ? styles.sidebarOpen : ""}`}>
        <div className={styles.brand}>
          <Link href="/dashboard" className={styles.brandLink}>
            <div className={styles.brandIcon}>
              <BookOpen size={20} strokeWidth={2.2} />
            </div>
            <div className={styles.brandInfo}>
              <span className={styles.brandName}>Manuscript</span>
              <span className={styles.brandBadge}>
                {isAdmin ? "Admin Portal" : "Author Portal"}
              </span>
            </div>
          </Link>
          <button
            type="button"
            className={styles.closeMobileBtn}
            onClick={onClose}
            aria-label="Close navigation"
          >
            <X size={20} />
          </button>
        </div>

        <nav className={styles.navSection}>
          <div className={styles.navLabel}>Navigation</div>
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = isItemActive(item.href, item.exact);

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                className={`${styles.navItem} ${active ? styles.navItemActive : ""}`}
              >
                <Icon size={18} className={styles.navIcon} />
                <span>{item.name}</span>
              </Link>
            );
          })}
        </nav>

        <div className={styles.footer}>
          <div className={styles.userCard}>
            <div className={styles.avatar}>{userInitial}</div>
            <div className={styles.userInfo}>
              <p className={styles.userEmail} title={userEmail || "Administrator"}>
                {userEmail || "Admin"}
              </p>
              <div className={styles.roleTag}>
                <span className={styles.pulseDot} />
                <span>{role || "Administrator"}</span>
              </div>
            </div>
          </div>

          <form action="/auth/signout" method="POST" className={styles.signoutForm}>
            <button type="submit" className={styles.signoutBtn}>
              <LogOut size={15} />
              <span>Sign Out</span>
            </button>
          </form>
        </div>
      </aside>
    </>
  );
}
