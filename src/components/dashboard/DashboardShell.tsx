"use client";

import { useState } from "react";
import { Sidebar } from "./Sidebar";
import { Menu, Database, ShieldCheck } from "lucide-react";
import headerStyles from "./Header.module.css";
import shellStyles from "./DashboardShell.module.css";

interface DashboardShellProps {
  userEmail?: string | null;
  role?: string;
  children: React.ReactNode;
}

export function DashboardShell({
  userEmail,
  role,
  children,
}: DashboardShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className={shellStyles.layoutWrapper}>
      <Sidebar
        userEmail={userEmail}
        role={role}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      <div className={shellStyles.mainContent}>
        <header className={headerStyles.header}>
          <div className={headerStyles.leftSection}>
            <button
              type="button"
              className={headerStyles.menuBtn}
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={20} />
            </button>
            <div className={headerStyles.titleArea}>
              <div className={headerStyles.breadcrumbs}>
                <span>Manuscript</span>
                <span>/</span>
                <span>Admin Console</span>
              </div>
            </div>
          </div>

          <div className={headerStyles.rightSection}>
            <div className={headerStyles.statusPill}>
              <Database size={13} style={{ color: "var(--accent-mint)" }} />
              <span>Supabase Live</span>
              <span className={headerStyles.statusDot} />
            </div>

            <div className={headerStyles.badgeMilestone}>
              <ShieldCheck size={14} />
              <span>Trusted Server Auth</span>
            </div>
          </div>
        </header>

        <main className={shellStyles.pageBody}>{children}</main>
      </div>
    </div>
  );
}
