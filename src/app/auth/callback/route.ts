import { createServerClient } from "@supabase/ssr";
import type { EmailOtpType } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "@/lib/supabase/config";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const token_hash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const error = searchParams.get("error");
  const error_description = searchParams.get("error_description");
  let next = searchParams.get("next") ?? "/dashboard";

  // Prevent open-redirect vulnerabilities: strictly enforce relative local path
  if (!next.startsWith("/") || next.startsWith("//")) {
    next = "/dashboard";
  }

  // Determine correct public base URL respecting reverse proxies / load balancers (e.g. Vercel)
  const forwardedHost = request.headers.get("x-forwarded-host");
  const isLocalEnv = process.env.NODE_ENV === "development";
  const baseUrl = isLocalEnv
    ? origin
    : forwardedHost
    ? `https://${forwardedHost}`
    : origin;

  // 1. If Supabase sent an error directly (e.g., otp_expired, access_denied)
  if (error || error_description) {
    console.error("[Auth Callback] Error from Supabase Auth provider:", error, error_description);
    const errorUrl = new URL("/login", baseUrl);
    errorUrl.searchParams.set("error", error || "auth-code-error");
    if (error_description) {
      errorUrl.searchParams.set("error_description", error_description);
    }
    return NextResponse.redirect(errorUrl);
  }

  // 2. Prepare target redirect URL
  const destinationUrl = new URL(next, baseUrl);
  const redirectResponse = NextResponse.redirect(destinationUrl);

  // 3. Initialize Supabase Server Client bound directly to the redirect response cookies
  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          redirectResponse.cookies.set(name, value, options);
        });
      },
    },
  });

  // 4. Flow A: PKCE Authorization Code Exchange (OAuth / Magic Link)
  if (code) {
    const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
    if (!exchangeError) {
      return redirectResponse;
    }
    console.error("[Auth Callback] exchangeCodeForSession error:", exchangeError.message);
  }

  // 5. Flow B: Token Hash Verification (Email Confirmation / Invite / Recovery)
  if (token_hash && type) {
    const { error: verifyError } = await supabase.auth.verifyOtp({
      type: type as EmailOtpType,
      token_hash,
    });
    if (!verifyError) {
      return redirectResponse;
    }
    console.error("[Auth Callback] verifyOtp error:", verifyError.message);
  }

  // 6. If exchange/verification failed or no code/token was provided
  const failureUrl = new URL("/login", baseUrl);
  failureUrl.searchParams.set("error", "auth-code-error");
  failureUrl.searchParams.set(
    "error_description",
    "Authentication link is invalid, expired, or has already been used. Please sign in below."
  );
  return NextResponse.redirect(failureUrl);
}

