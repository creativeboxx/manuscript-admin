import { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/admin";
import styles from "../section.module.css";
import settingsStyles from "./settings.module.css";
import {
  ShieldCheck,
  Server,
  Lock,
  KeyRound,
} from "lucide-react";

export const metadata: Metadata = {
  title: "System Settings · Manuscript Admin",
  description: "Administrative configuration, connected infrastructure, and access control audit.",
};

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const auth = await requireAdmin();

  return (
    <div className={styles.container}>
      <div className={styles.headerRow}>
        <div className={styles.titleArea}>
          <h1 className={styles.title}>System Settings & Security</h1>
          <p className={styles.subtitle}>
            Administrative configuration, connected infrastructure, and access control audit.
          </p>
        </div>
        <span className="badge-emerald">
          <ShieldCheck size={14} />
          High Security Enforced
        </span>
      </div>

      <div className={settingsStyles.grid2}>
        {/* Backend Infrastructure */}
        <div className={settingsStyles.card}>
          <div className={settingsStyles.cardHeader}>
            <Server size={18} className={settingsStyles.cardIcon} />
            <h2 className={settingsStyles.cardTitle}>Supabase Infrastructure</h2>
          </div>

          <div className={settingsStyles.fieldList}>
            <div className={settingsStyles.fieldItem}>
              <span className={settingsStyles.fieldLabel}>Project URL</span>
              <span className={settingsStyles.fieldValueMono}>
                https://cofybuofqgyasyyqitwc.supabase.co
              </span>
            </div>

            <div className={settingsStyles.fieldItem}>
              <span className={settingsStyles.fieldLabel}>Publishable Key Status</span>
              <span className={settingsStyles.fieldValuePill}>
                Configured (sb_publishable_...9P)
              </span>
            </div>

            <div className={settingsStyles.fieldItem}>
              <span className={settingsStyles.fieldLabel}>Database Tables</span>
              <span className={settingsStyles.fieldValueMono}>
                books · genres · submissions
              </span>
            </div>

            <div className={settingsStyles.fieldItem}>
              <span className={settingsStyles.fieldLabel}>Storage Architecture</span>
              <span className={settingsStyles.fieldValueMono}>
                3 Private Storage Buckets
              </span>
            </div>
          </div>
        </div>

        {/* Security & Access Policies */}
        <div className={settingsStyles.card}>
          <div className={settingsStyles.cardHeader}>
            <Lock size={18} className={settingsStyles.cardIcon} />
            <h2 className={settingsStyles.cardTitle}>Security & Governance</h2>
          </div>

          <div className={settingsStyles.fieldList}>
            <div className={settingsStyles.fieldItem}>
              <span className={settingsStyles.fieldLabel}>Public Registration</span>
              <span className="badge-rose">Disabled</span>
            </div>

            <div className={settingsStyles.fieldItem}>
              <span className={settingsStyles.fieldLabel}>Authorization Guard</span>
              <span className="badge-emerald">Trusted SSR Server-Side</span>
            </div>

            <div className={settingsStyles.fieldItem}>
              <span className={settingsStyles.fieldLabel}>Active Session Role</span>
              <span className={settingsStyles.fieldValueMono}>{auth.role}</span>
            </div>

            <div className={settingsStyles.fieldItem}>
              <span className={settingsStyles.fieldLabel}>Admin Email</span>
              <span className={settingsStyles.fieldValueMono}>
                {auth.user?.email || "Unknown"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Security notice card */}
      <div className={settingsStyles.cardFull}>
        <div className={settingsStyles.cardHeader}>
          <KeyRound size={18} className={settingsStyles.cardIcon} />
          <h2 className={settingsStyles.cardTitle}>Credentials & Secret Isolation</h2>
        </div>
        <p className={settingsStyles.infoText}>
          As mandated by Manuscript security policies, this administrative portal only uses the public client key in browser contexts. Database passwords, service-role keys, and storage administrative credentials remain strictly isolated on the backend server runtime or within Supabase Row Level Security (RLS) policies.
        </p>
      </div>
    </div>
  );
}
