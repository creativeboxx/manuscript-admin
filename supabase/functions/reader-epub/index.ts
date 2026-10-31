import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, accept",
};

/**
 * Supabase Edge Function: Secure Reader EPUB Delivery
 *
 * Rules:
 * - Accepts remote book UUID via query param (?id=...) or path segment.
 * - Looks up book record in public.books using server-side service credentials.
 * - Confirms that publication_status === 'published'.
 * - Extracts verified epub_path from the database record (never client-supplied).
 * - Generates an ephemeral 60-second signed URL for private bucket `published-epubs`.
 * - If client requests Accept: application/json, returns { success: true, downloadUrl, ... }.
 * - Otherwise, temporarily redirects (307) to the signed download URL.
 */
serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const url = new URL(req.url);
    const bookId = url.searchParams.get("id") || url.pathname.split("/").filter(Boolean).pop();
    const assetType = (url.searchParams.get("type") || url.searchParams.get("asset") || "epub").toLowerCase();

    if (!bookId || bookId === "reader-epub") {
      return new Response(
        JSON.stringify({ error: "Valid book UUID parameter is required." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !supabaseServiceKey) {
      console.error("[Reader Delivery] Missing server environment configuration.");
      return new Response(
        JSON.stringify({ error: "Server configuration error." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // 1. Confirm book exists and is published
    const { data: book, error: dbError } = await supabase
      .from("books")
      .select("id, title, epub_path, cover_path, publication_status")
      .eq("id", bookId)
      .eq("publication_status", "published")
      .single();

    if (dbError) {
      if (dbError.code === "PGRST116") {
        return new Response(
          JSON.stringify({ error: "Publication not found or is not published for reader access." }),
          { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      console.error(`[Reader Delivery] Database error for book ${bookId}: code=${dbError.code}, message=${dbError.message}`);
      return new Response(
        JSON.stringify({ error: "Database error while verifying publication." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!book) {
      return new Response(
        JSON.stringify({ error: "Publication not found or is not published for reader access." }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 2. Route based on asset type
    if (assetType === "cover") {
      if (!book.cover_path) {
        return new Response(
          JSON.stringify({ error: "This publication does not have a cover image." }),
          { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const expiresIn = 3600; // 1 hour for cover images
      const { data: signData, error: signError } = await supabase.storage
        .from("book-covers")
        .createSignedUrl(book.cover_path, expiresIn);

      if (signError || !signData?.signedUrl) {
        console.error(`[Reader Delivery] Failed to create signed cover URL for book ${bookId}:`, signError?.message);
        return new Response(
          JSON.stringify({ error: "Failed to generate secure cover access token." }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const acceptHeader = req.headers.get("accept") || "";
      if (acceptHeader.includes("application/json")) {
        return new Response(
          JSON.stringify({
            success: true,
            bookId: book.id,
            title: book.title,
            downloadUrl: signData.signedUrl,
            expiresInSeconds: expiresIn,
          }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      return Response.redirect(signData.signedUrl, 307);
    }

    // Default: EPUB manuscript delivery
    if (!book.epub_path) {
      return new Response(
        JSON.stringify({ error: "This publication does not have an EPUB manuscript file." }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { data: signData, error: signError } = await supabase.storage
      .from("published-epubs")
      .createSignedUrl(book.epub_path, 60);

    if (signError || !signData?.signedUrl) {
      console.error(`[Reader Delivery] Failed to create signed EPUB URL for book ${bookId}:`, signError?.message);
      return new Response(
        JSON.stringify({ error: "Failed to generate secure access token." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const acceptHeader = req.headers.get("accept") || "";
    if (acceptHeader.includes("application/json")) {
      return new Response(
        JSON.stringify({
          success: true,
          bookId: book.id,
          title: book.title,
          downloadUrl: signData.signedUrl,
          expiresInSeconds: 60,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Direct HTTP 307 temporary redirect
    return Response.redirect(signData.signedUrl, 307);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal error";
    console.error("[Reader EPUB] Exception:", message);
    return new Response(
      JSON.stringify({ error: "Unexpected server error while processing download." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
