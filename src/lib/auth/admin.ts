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
 * Authorization criteria:
 * - Supabase trusted server-controlled claims in `user.app_metadata`:
 *   1. `app_metadata.role === 'admin'` (case-insensitive)
 *   2. `app_metadata.is_admin === true`
 *   3. `app_metadata.user_role === 'admin'` (case-insensitive)
 *
 * Client-controlled `user_metadata` is strictly never trusted.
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
  const isAppAdmin =
    user.app_metadata?.is_admin === true || appRole.toLowerCase() === "admin";

  const detectedRole = isAppAdmin ? "admin (app_metadata)" : "authenticated_user";

  return {
    isAdmin: isAppAdmin,
    user,
    role: detectedRole,
    reason: isAppAdmin
      ? undefined
      : `User ${user.email} is authenticated, but lacks administrator privileges. Set raw_app_meta_data.role = 'admin' in Supabase Auth.`,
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

  if (!result.isAdmin) {
    redirect("/dashboard/analytics");
  }

  return {
    user: result.user,
    role: result.role,
  };
}
