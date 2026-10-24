export interface SupabaseConfigEnv {
  VERCEL_ENV?: string;
  NEXT_PUBLIC_VERCEL_ENV?: string;
  NEXT_PUBLIC_SUPABASE_URL?: string;
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
  NEXT_PUBLIC_SUPABASE_ANON_KEY?: string;
  NEXT_PUBLIC_SUPABASE_URL_PREVIEW?: string;
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW?: string;
}

export const PRODUCTION_SUPABASE_URL_FALLBACK = "https://cofybuofqgyasyyqitwc.supabase.co";
export const PRODUCTION_SUPABASE_ANON_KEY_FALLBACK = "sb_publishable_cHcRorJow55UxfYeJUtn8w_tEPwTb9P";

function getCurrentEnv(): SupabaseConfigEnv {
  return {
    VERCEL_ENV: process.env.VERCEL_ENV,
    NEXT_PUBLIC_VERCEL_ENV: process.env.NEXT_PUBLIC_VERCEL_ENV,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_SUPABASE_URL_PREVIEW: process.env.NEXT_PUBLIC_SUPABASE_URL_PREVIEW,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW,
  };
}

/**
 * Resolves Supabase connection configuration based on deployment environment.
 *
 * Rules:
 * - When VERCEL_ENV is 'preview' (or NEXT_PUBLIC_VERCEL_ENV is 'preview'):
 *   Strictly requires both NEXT_PUBLIC_SUPABASE_URL_PREVIEW and
 *   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW to be set.
 *   Fails fast with a descriptive Error if either is missing to prevent Preview
 *   deployments from silently connecting to the Production database.
 * - In Production (VERCEL_ENV='production') or local development:
 *   Uses NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
 *   (with fallback to NEXT_PUBLIC_SUPABASE_ANON_KEY and hardcoded production defaults).
 *   Preview-specific variables are ignored.
 */
export function resolveSupabaseConfig(env: SupabaseConfigEnv = getCurrentEnv()): {
  url: string;
  anonKey: string;
} {
  const vercelEnv = (env.VERCEL_ENV || env.NEXT_PUBLIC_VERCEL_ENV || "").trim();
  const isPreview = vercelEnv === "preview";

  if (isPreview) {
    const previewUrl = env.NEXT_PUBLIC_SUPABASE_URL_PREVIEW?.trim();
    const previewKey = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW?.trim();

    if (!previewUrl || !previewKey) {
      const missingVars: string[] = [];
      if (!previewUrl) missingVars.push("NEXT_PUBLIC_SUPABASE_URL_PREVIEW");
      if (!previewKey) missingVars.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW");

      throw new Error(
        `[Supabase Config Error] Vercel Preview deployment detected (VERCEL_ENV='preview'), but required preview environment variable(s) missing: ${missingVars.join(
          ", "
        )}. Both NEXT_PUBLIC_SUPABASE_URL_PREVIEW and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW must be configured to prevent Preview deployments from silently connecting to Production.`
      );
    }

    return {
      url: previewUrl,
      anonKey: previewKey,
    };
  }

  const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim() || PRODUCTION_SUPABASE_URL_FALLBACK;
  const anonKey =
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    PRODUCTION_SUPABASE_ANON_KEY_FALLBACK;

  return {
    url,
    anonKey,
  };
}

const resolvedConfig = resolveSupabaseConfig();

export const SUPABASE_URL = resolvedConfig.url;
export const SUPABASE_ANON_KEY = resolvedConfig.anonKey;
