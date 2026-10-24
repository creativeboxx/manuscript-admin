import { NextResponse } from "next/server";
import { getAdminAuth } from "@/lib/auth/admin";
import { SUPABASE_URL } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

export const KNOWN_STAGING_REF = "xsykxqeygozpqcsqskhp";
export const KNOWN_PRODUCTION_REF = "cofybuofqgyasyyqitwc";

/**
 * Safely extracts the Supabase project reference subdomain from a URL string.
 * Ensures that keys, paths, and query parameters are never included.
 */
export function parseSupabaseProjectRef(urlStr: string): string {
  try {
    const parsed = new URL(urlStr);
    const hostParts = parsed.hostname.split(".");
    if (hostParts.length >= 3 && hostParts[hostParts.length - 2] === "supabase") {
      return hostParts[0];
    }
    return hostParts[0] || "unknown";
  } catch {
    return "invalid-url";
  }
}

/**
 * Temporary, read-only diagnostic endpoint.
 *
 * Security & Privacy:
 * - Strictly guarded by trusted server-side admin claims (app_metadata).
 * - Exposes ONLY the project reference subdomain, match booleans, and vercelEnv.
 * - Never returns or logs API keys, access tokens, cookies, user data, or full URLs.
 * - Enforces no-store caching headers.
 *
 * Must be deleted after staging verification is complete.
 */
export async function GET() {
  const auth = await getAdminAuth();

  if (!auth.user) {
    return NextResponse.json(
      { error: "Unauthorized: Active administrator session required." },
      {
        status: 401,
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
          Pragma: "no-cache",
        },
      }
    );
  }

  if (!auth.isAdmin) {
    return NextResponse.json(
      { error: "Forbidden: Administrator privileges required." },
      {
        status: 403,
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
          Pragma: "no-cache",
        },
      }
    );
  }

  const projectRef = parseSupabaseProjectRef(SUPABASE_URL);

  return NextResponse.json(
    {
      projectRef,
      isStaging: projectRef === KNOWN_STAGING_REF,
      isProduction: projectRef === KNOWN_PRODUCTION_REF,
      vercelEnv: process.env.VERCEL_ENV || "unset",
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
        Pragma: "no-cache",
      },
    }
  );
}
