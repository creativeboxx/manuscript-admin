import { User } from "@supabase/supabase-js";
import { ShieldAlert, LogOut, Terminal, KeyRound } from "lucide-react";
import styles from "./UnauthorizedView.module.css";

export function UnauthorizedView({
  user,
  reason,
}: {
  user: User;
  reason?: string;
}) {
  return (
    <div className={styles.overlay}>
      <div className={styles.card}>
        <div className={styles.iconWrapper}>
          <ShieldAlert size={36} />
        </div>

        <h1 className={styles.title}>Administrator Privileges Required</h1>
        <p className={styles.subtitle}>
          You are signed in as <span className={styles.highlight}>{user.email}</span>,
          but this account does not have administrative permissions to access the Manuscript Admin Portal.
        </p>

        {reason && (
          <div className={styles.reasonBox}>
            <KeyRound size={16} className={styles.reasonIcon} />
            <span>{reason}</span>
          </div>
        )}

        <div className={styles.instructionCard}>
          <div className={styles.instructionHeader}>
            <Terminal size={14} />
            <span>How to Grant Admin Privileges</span>
          </div>
          <p className={styles.instructionText}>
            To assign the admin role, update your user&apos;s <code>app_metadata</code> in the Supabase Dashboard, or add your email to <code>ADMIN_EMAILS</code> in <code>.env.local</code>:
          </p>
          <pre className={styles.codeSnippet}>
{`ADMIN_EMAILS=${user.email || "admin@example.com"}`}
          </pre>
          <p className={styles.instructionSubtext}>
            Alternatively, run this in your Supabase SQL editor:
          </p>
          <pre className={styles.codeSnippet}>
{`UPDATE auth.users
SET raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}'::jsonb
WHERE email = '${user.email || "admin@example.com"}';`}
          </pre>
        </div>

        <form action="/auth/signout" method="POST" className={styles.actions}>
          <button type="submit" className={styles.signoutBtn}>
            <LogOut size={16} />
            <span>Sign Out & Try Another Account</span>
          </button>
        </form>
      </div>
    </div>
  );
}
