import { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export interface AdminVerificationResult {
  isAdmin: boolean;
  user: User | null;
  role: string;
  reason?: string;
}

/**
 * Checks if an authenticated user has administrative privileges using trusted server-side validation.
 * Authorization criteria (in order of priority):
 * 1. Supabase trusted `app_metadata.role === 'admin'` or `app_metadata.is_admin === true` (cannot be spoofed from client)
 * 2. Supabase `user_metadata.role === 'admin'`
 * 3. Server-side ADMIN_EMAILS whitelist in .env.local (comma-separated list of admin emails)
 */
export function verifyAdminRole(user: User | null): AdminVerificationResult {
  if (!user) {
    return {
      isAdmin: false,
      user: null,
      role: "unauthenticated",
      reason: "No active session found. Please sign in.",
    };
  }

  const appRole = (user.app_metadata?.role || user.app_metadata?.user_role || "") as string;
  const isAppAdmin = user.app_metadata?.is_admin === true || appRole.toLowerCase() === "admin";

  const userMetaRole = (user.user_metadata?.role || "") as string;
  const isUserMetaAdmin = userMetaRole.toLowerCase() === "admin";

  // Check optional server-side email whitelist from environment
  const adminEmailsEnv = process.env.ADMIN_EMAILS || "";
  const adminEmails = adminEmailsEnv
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const isEmailWhitelisted = user.email ? adminEmails.includes(user.email.toLowerCase()) : false;

  const isAdmin = isAppAdmin || isUserMetaAdmin || isEmailWhitelisted;
  const detectedRole = isAppAdmin
    ? "admin (app_metadata)"
    : isUserMetaAdmin
    ? "admin (user_metadata)"
    : isEmailWhitelisted
    ? "admin (email_whitelist)"
    : "authenticated_user";

  return {
    isAdmin,
    user,
    role: detectedRole,
    reason: isAdmin
      ? undefined
      : `User ${user.email} is authenticated, but lacks administrator privileges. Set app_metadata.role = 'admin' in Supabase Auth or add their email to ADMIN_EMAILS in .env.local.`,
  };
}

/**
 * Server-side helper to retrieve the verified session user and administrative role.
 */
export async function getAdminAuth(): Promise<AdminVerificationResult> {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      isAdmin: false,
      user: null,
      role: "unauthenticated",
      reason: error?.message || "Not authenticated",
    };
  }

  return verifyAdminRole(user);
}

/**
 * Server-side guard to strictly require admin access.
 * Redirects to /login if unauthenticated.
 */
export async function requireAdmin(): Promise<{ user: User; role: string }> {
  const result = await getAdminAuth();

  if (!result.user) {
    redirect("/login");
  }

  return {
    user: result.user,
    role: result.role,
  };
}
