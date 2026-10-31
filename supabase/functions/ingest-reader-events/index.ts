import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, accept, x-play-integrity-token",
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_BATCH_SIZE = 50;
const MAX_BODY_BYTES = 100 * 1024; // 100 KB
const MAX_OFFLINE_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days maximum offline event age
const FUTURE_SKEW_TOLERANCE_MS = 5 * 60 * 1000; // 5 minutes clock skew tolerance
const ALLOWED_MILESTONES = [0.25, 0.5, 0.75, 1.0];
const MILESTONE_TOLERANCE = 0.03; // Floating point rounding tolerance

const VALID_EVENT_TYPES = new Set([
  "download",
  "reading_started",
  "progress_updated",
  "reading_completed",
]);

function isValidMilestone(progress: number): boolean {
  return ALLOWED_MILESTONES.some(
    (m) => Math.abs(progress - m) <= MILESTONE_TOLERANCE
  );
}

/**
 * Derives a deterministic, book-scoped HMAC-SHA256 reader identifier formatted as a standard 128-bit UUID.
 * Ensures the raw device installation UUID is never stored in persistent database tables or logs,
 * while guaranteeing cross-day reader deduplication per book and zero cross-book reader tracking.
 */
async function deriveBookScopedReaderId(
  secret: string,
  bookId: string,
  rawReaderId: string
): Promise<string> {
  const encoder = new TextEncoder();
  const keyData = encoder.encode(secret);
  const message = encoder.encode(`${bookId.toLowerCase()}:${rawReaderId.toLowerCase()}`);

  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyData,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign("HMAC", cryptoKey, message);
  const hashArray = Array.from(new Uint8Array(signature));
  const hashHex = hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");

  // Format first 16 bytes (32 hex characters) as a standard UUID (8-4-4-4-12)
  return `${hashHex.slice(0, 8)}-${hashHex.slice(8, 12)}-${hashHex.slice(12, 16)}-${hashHex.slice(16, 20)}-${hashHex.slice(20, 32)}`;
}

interface RawEventPayload {
  event_id?: unknown;
  book_id?: unknown;
  reader_id?: unknown;
  event_type?: unknown;
  progress?: unknown;
  occurred_at?: unknown;
  // Prohibited client fields that must never be accepted (Zero client trust)
  user_id?: unknown;
  author_id?: unknown;
  email?: unknown;
  ip_address?: unknown;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(
      JSON.stringify({ error: "Method not allowed. Use POST." }),
      {
        status: 405,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }

  try {
    // 0. Verify Server Secrets & Configuration (Layer 0 Protection)
    // Fail safely if TELEMETRY_HMAC_SECRET is missing (never silently generate a fallback)
    const hmacSecret = Deno.env.get("TELEMETRY_HMAC_SECRET");
    if (!hmacSecret || hmacSecret.trim().length === 0) {
      console.error("[Telemetry Ingestion] Server environment missing required TELEMETRY_HMAC_SECRET.");
      return new Response(
        JSON.stringify({ error: "Server configuration error." }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // 1. Content-Length & Body Size Validation (Layer 1 Protection)
    const contentLength = req.headers.get("content-length");
    if (contentLength && parseInt(contentLength, 10) > MAX_BODY_BYTES) {
      return new Response(
        JSON.stringify({ error: "Payload too large. Maximum size is 100 KB." }),
        {
          status: 413,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const rawBody = await req.text();
    if (rawBody.length > MAX_BODY_BYTES) {
      return new Response(
        JSON.stringify({ error: "Payload too large. Maximum size is 100 KB." }),
        {
          status: 413,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return new Response(
        JSON.stringify({ error: "Malformed JSON payload." }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const eventsList: RawEventPayload[] = Array.isArray(parsed)
      ? parsed
      : (parsed as { events?: RawEventPayload[] })?.events &&
        Array.isArray((parsed as { events?: RawEventPayload[] }).events)
      ? ((parsed as { events: RawEventPayload[] }).events)
      : [parsed as RawEventPayload];

    // 2. Batch Size Validation (1 to 50 events)
    if (eventsList.length === 0) {
      return new Response(
        JSON.stringify({ error: "Batch must contain at least 1 event." }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    if (eventsList.length > MAX_BATCH_SIZE) {
      return new Response(
        JSON.stringify({
          error: `Batch exceeds maximum size of ${MAX_BATCH_SIZE} events.`,
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // 3. Play Integrity Attestation Inspection Hook
    // NOTE: Play Integrity is NOT currently configured in Staging.
    // We inspect the header so the contract is future-proofed without breaking unverified clients.
    const playIntegrityToken = req.headers.get("x-play-integrity-token");
    if (playIntegrityToken) {
      // Future hook: When GOOGLE_PLAY_SERVICE_ACCOUNT is configured, verify attestation.
    }

    const nowMs = Date.now();
    const validatedEvents: Array<{
      event_id: string;
      book_id: string;
      reader_id: string;
      event_type: string;
      progress: number | null;
      occurred_at: string;
    }> = [];

    const rejectedResults: Array<{
      event_id: string | null;
      status: "rejected";
      reason: string;
    }> = [];

    // 4. Validate Each Event in the Batch
    for (const raw of eventsList) {
      const eventId = typeof raw.event_id === "string" ? raw.event_id.trim() : "";
      const bookId = typeof raw.book_id === "string" ? raw.book_id.trim() : "";
      const readerId = typeof raw.reader_id === "string" ? raw.reader_id.trim() : "";
      const eventType = typeof raw.event_type === "string" ? raw.event_type.trim() : "";

      // Strict UUID validation
      if (!eventId || !UUID_REGEX.test(eventId)) {
        rejectedResults.push({
          event_id: eventId || null,
          status: "rejected",
          reason: "Invalid or missing event_id UUID.",
        });
        continue;
      }

      if (!bookId || !UUID_REGEX.test(bookId)) {
        rejectedResults.push({
          event_id: eventId,
          status: "rejected",
          reason: "Invalid or missing book_id UUID.",
        });
        continue;
      }

      if (!readerId || !UUID_REGEX.test(readerId)) {
        rejectedResults.push({
          event_id: eventId,
          status: "rejected",
          reason: "Invalid or missing reader_id installation UUID.",
        });
        continue;
      }

      // Prohibited author/user identification checks (Zero client trust)
      if (raw.user_id || raw.author_id || raw.email || raw.ip_address) {
        rejectedResults.push({
          event_id: eventId,
          status: "rejected",
          reason: "Payload contains prohibited user identifiers or PII fields.",
        });
        continue;
      }

      // Event Type Validation
      if (!VALID_EVENT_TYPES.has(eventType)) {
        rejectedResults.push({
          event_id: eventId,
          status: "rejected",
          reason: `Invalid event_type: '${eventType}'. Allowed: download, reading_started, progress_updated, reading_completed.`,
        });
        continue;
      }

      // Progress & Milestone Validation
      let parsedProgress: number | null = null;
      if (raw.progress !== undefined && raw.progress !== null) {
        const num = Number(raw.progress);
        if (isNaN(num) || num < 0.0 || num > 1.0) {
          rejectedResults.push({
            event_id: eventId,
            status: "rejected",
            reason: "Progress must be a float between 0.0 and 1.0.",
          });
          continue;
        }
        parsedProgress = num;
      }

      // Semantic Event Validation
      if (eventType === "download" && parsedProgress !== null && parsedProgress > 0) {
        rejectedResults.push({
          event_id: eventId,
          status: "rejected",
          reason: "Download event cannot specify reading progress.",
        });
        continue;
      }

      if (eventType === "reading_started" && parsedProgress !== null && parsedProgress > 0.25) {
        rejectedResults.push({
          event_id: eventId,
          status: "rejected",
          reason: "reading_started event cannot have progress above 25%.",
        });
        continue;
      }

      if (eventType === "progress_updated") {
        if (parsedProgress === null) {
          rejectedResults.push({
            event_id: eventId,
            status: "rejected",
            reason: "progress_updated event requires a numeric progress value.",
          });
          continue;
        }
        if (!isValidMilestone(parsedProgress)) {
          rejectedResults.push({
            event_id: eventId,
            status: "rejected",
            reason: "Progress must match a recognized milestone: 25%, 50%, 75%, or 100%.",
          });
          continue;
        }
      }

      if (eventType === "reading_completed" && parsedProgress !== null && parsedProgress < 0.95) {
        rejectedResults.push({
          event_id: eventId,
          status: "rejected",
          reason: "reading_completed event cannot have progress below 95%.",
        });
        continue;
      }

      // Timestamp Validation:
      // - Accept offline events only within 30 days
      // - Reject future timestamps exceeding 5 minutes
      let occurredAtIso: string;
      if (raw.occurred_at && typeof raw.occurred_at === "string") {
        const occurredMs = Date.parse(raw.occurred_at);
        if (isNaN(occurredMs)) {
          rejectedResults.push({
            event_id: eventId,
            status: "rejected",
            reason: "Invalid occurred_at timestamp format.",
          });
          continue;
        }

        if (nowMs - occurredMs > MAX_OFFLINE_AGE_MS) {
          rejectedResults.push({
            event_id: eventId,
            status: "rejected",
            reason: "Event timestamp exceeds maximum 30-day offline ingestion window.",
          });
          continue;
        }

        if (occurredMs - nowMs > FUTURE_SKEW_TOLERANCE_MS) {
          rejectedResults.push({
            event_id: eventId,
            status: "rejected",
            reason: "Event timestamp is in the future beyond acceptable clock skew.",
          });
          continue;
        }
        occurredAtIso = new Date(occurredMs).toISOString();
      } else {
        occurredAtIso = new Date(nowMs).toISOString();
      }

      // Derive deterministic, book-scoped HMAC-SHA256 reader identifier.
      // Raw installation UUID is never persisted in database tables or logs.
      const derivedReaderId = await deriveBookScopedReaderId(
        hmacSecret,
        bookId,
        readerId
      );

      validatedEvents.push({
        event_id: eventId,
        book_id: bookId,
        reader_id: derivedReaderId,
        event_type: eventType,
        progress: parsedProgress,
        occurred_at: occurredAtIso,
      });
    }

    // 5. If all events were rejected during initial validation
    if (validatedEvents.length === 0) {
      return new Response(
        JSON.stringify({
          success: false,
          acceptedCount: 0,
          rejectedCount: rejectedResults.length,
          results: rejectedResults,
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // 6. Connect to Supabase using server-side service credentials
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !supabaseServiceKey) {
      console.error("[Telemetry Ingestion] Server environment missing service credentials.");
      return new Response(
        JSON.stringify({ error: "Server configuration error." }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // 7. Atomic Ingestion via PostgreSQL Stored Procedure
    // Enforces persistent per-installation rate limits (120/min), book velocity limits (500/min),
    // published-book constraints, and monotonic progress updates without storing IP addresses.
    const { data: dbResult, error: dbError } = await supabase.rpc(
      "process_reader_event_batch",
      { p_events: validatedEvents }
    );

    if (dbError) {
      console.error("[Telemetry Ingestion] Database execution error:", dbError.message);
      return new Response(
        JSON.stringify({
          error: "Database error while processing telemetry batch.",
        }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const dbResults = (dbResult?.results as Array<{ event_id: string; status: string; reason?: string }>) || [];
    const allResults = [...dbResults, ...rejectedResults];
    const totalAccepted = dbResult?.acceptedCount ?? 0;
    const totalRejected = (dbResult?.rejectedCount ?? 0) + rejectedResults.length;

    return new Response(
      JSON.stringify({
        success: true,
        acceptedCount: totalAccepted,
        rejectedCount: totalRejected,
        results: allResults,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unexpected ingestion error";
    console.error("[Telemetry Ingestion] Uncaught exception:", msg);
    return new Response(
      JSON.stringify({ error: "An unexpected error occurred during ingestion." }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
