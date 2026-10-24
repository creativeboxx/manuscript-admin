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
 * Deterministic Environment Rules:
 * 1. Preview Deployment (`VERCEL_ENV === 'preview'` or `NEXT_PUBLIC_VERCEL_ENV === 'preview'`):
 *    - Strictly requires both NEXT_PUBLIC_SUPABASE_URL_PREVIEW and
 *      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW to be configured.
 *    - Uses the preview staging Supabase project for both server and browser clients.
 *    - Fails fast with an explicit Error if either variable is missing or blank, preventing
 *      a Preview build from ever silently connecting to Production.
 *
 * 2. Production Deployment (`VERCEL_ENV === 'production'` or `NEXT_PUBLIC_VERCEL_ENV === 'production'`):
 *    - Uses production environment variables (NEXT_PUBLIC_SUPABASE_URL and
 *      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY / NEXT_PUBLIC_SUPABASE_ANON_KEY, or fallbacks).
 *    - Preview-specific variables are strictly ignored, ensuring production is never hijacked.
 *
 * 3. Local Development (neither preview nor production):
 *    - Preserves standard local-development configuration (reads NEXT_PUBLIC_SUPABASE_URL
 *      and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY / NEXT_PUBLIC_SUPABASE_ANON_KEY from .env.local,
 *      or defaults to the established production fallback constants).
 *    - Preview-specific variables are ignored.
 */
export function resolveSupabaseConfig(env: SupabaseConfigEnv = getCurrentEnv()): {
  url: string;
  anonKey: string;
} {
  const vercelEnv = (env.VERCEL_ENV || env.NEXT_PUBLIC_VERCEL_ENV || "").trim().toLowerCase();
  const isPreview = vercelEnv === "preview";

  if (isPreview) {
    const previewUrl = env.NEXT_PUBLIC_SUPABASE_URL_PREVIEW?.trim();
    const previewKey = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW?.trim();

    if (!previewUrl || !previewKey) {
      const missingVars: string[] = [];
      if (!previewUrl) missingVars.push("NEXT_PUBLIC_SUPABASE_URL_PREVIEW");
      if (!previewKey) missingVars.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW");

      throw new Error(
        `[Supabase Config Error] Vercel Preview deployment detected (VERCEL_ENV='preview'), but required preview variable(s) missing: ${missingVars.join(
          ", "
        )}. Both NEXT_PUBLIC_SUPABASE_URL_PREVIEW and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_PREVIEW must be configured to prevent Preview deployments from silently connecting to Production.`
      );
    }

    return {
      url: previewUrl,
      anonKey: previewKey,
    };
  }

  // Production (VERCEL_ENV='production') and Local Development:
  // Strictly ignore preview-specific variables and resolve production/local settings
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
