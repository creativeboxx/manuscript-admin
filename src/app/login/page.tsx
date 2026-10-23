"use client";

import { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import styles from "./login.module.css";
import { BookOpen, Lock, Mail, Eye, EyeOff, ShieldCheck, AlertCircle } from "lucide-react";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectedFrom = searchParams.get("redirectedFrom") || "/dashboard";

  const urlError = searchParams.get("error");
  const urlErrorDescription = searchParams.get("error_description");

  const getInitialError = () => {
    if (urlErrorDescription) return urlErrorDescription;
    if (urlError === "auth-code-error") {
      return "The authentication link is invalid, expired, or has already been used. Please sign in with your credentials below.";
    }
    if (urlError) {
      return "Authentication failed. Please verify your credentials and sign in.";
    }
    return null;
  };

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(getInitialError);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setLoading(true);

    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        setErrorMessage(error.message);
        setLoading(false);
        return;
      }

      if (data.user) {
        router.push(redirectedFrom);
        router.refresh();
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "An unexpected error occurred during authentication.";
      setErrorMessage(message);
      setLoading(false);
    }
  };

  return (
    <div className={styles.card}>
      <div className={styles.brandHeader}>
        <div className={styles.logoBadge}>
          <BookOpen size={28} strokeWidth={2.2} />
        </div>
        <h1 className={styles.title}>Manuscript</h1>
        <p className={styles.subtitle}>Ebook Management & Admin Portal</p>
        <div className={styles.securityPill}>
          <ShieldCheck size={14} />
          <span>Restricted Access · Authorized Personnel Only</span>
        </div>
      </div>

      {errorMessage && (
        <div className={styles.errorBanner} role="alert">
          <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className={styles.form} style={{ marginTop: errorMessage ? 16 : 0 }}>
        <div className={styles.fieldGroup}>
          <label htmlFor="email" className={styles.label}>
            Admin Email
          </label>
          <div className={styles.inputWrapper}>
            <Mail size={18} className={styles.inputIcon} />
            <input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@manuscript.internal"
              className={styles.input}
              disabled={loading}
            />
          </div>
        </div>

        <div className={styles.fieldGroup}>
          <label htmlFor="password" className={styles.label}>
            Password
          </label>
          <div className={styles.inputWrapper}>
            <Lock size={18} className={styles.inputIcon} />
            <input
              id="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className={styles.input}
              disabled={loading}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className={styles.passwordToggle}
              aria-label={showPassword ? "Hide password" : "Show password"}
              tabIndex={-1}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        <button type="submit" disabled={loading} className={styles.submitBtn}>
          {loading ? (
            <>
              <div className={styles.spinner} />
              <span>Authenticating...</span>
            </>
          ) : (
            <span>Sign In to Admin Portal</span>
          )}
        </button>
      </form>

      <div className={styles.footerNote}>
        <p>
          Self-service registration is disabled for security.
          <br />
          <span className={styles.footerHighlight}>
            Connected to Supabase Project: cofybuofqgyasyyqitwc
          </span>
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <main className={styles.container}>
      <div className={styles.ambientGlow} />
      <Suspense fallback={<div className={styles.card} style={{ minHeight: 400 }} />}>
        <LoginForm />
      </Suspense>
    </main>
  );
}
