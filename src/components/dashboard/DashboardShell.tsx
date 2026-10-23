"use client";

import { useState } from "react";
import { Sidebar } from "./Sidebar";
import { Menu, ShieldCheck } from "lucide-react";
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
              <Menu size={18} />
            </button>
            <div className={headerStyles.titleArea}>
              <div className={headerStyles.breadcrumbs}>
                <span>Manuscript</span>
                <span className={headerStyles.breadcrumbSep}>/</span>
                <span className={headerStyles.breadcrumbCurrent}>Admin Console</span>
              </div>
            </div>
          </div>

          <div className={headerStyles.rightSection}>
            <div className={headerStyles.statusPill}>
              <span className={headerStyles.statusDot} />
              <span>Supabase Connected</span>
            </div>

            <div className={headerStyles.badgeMilestone}>
              <ShieldCheck size={13} />
              <span>Trusted SSR Auth</span>
            </div>
          </div>
        </header>

        <main className={shellStyles.pageBody}>{children}</main>
      </div>
    </div>
  );
}
