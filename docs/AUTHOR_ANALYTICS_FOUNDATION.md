# Manuscript Author Analytics: Staging Backend Foundation

This document details the architecture, data models, privacy guarantees, security boundaries, and operational procedures for real **Author Analytics** in Manuscript, incorporating the pre-migration architectural corrections.

---

## 1. System Architecture & Component Interactions

```mermaid
flowchart TD
    subgraph Android["Android Reader Client (Offline-Capable)"]
        A1["EPUB Reader Engine"] --> A2["Event Tracker / Queue"]
        A2 -->|Periodic Batch Flush| EF["Supabase Edge Function\n(ingest-reader-events)"]
        A3["Author Analytics UI"] -->|get_author_book_analytics| RPC["Supabase PostgreSQL RPC\n(get_author_book_analytics)"]
    end

    subgraph Gateway["Supabase / Cloudflare Edge Gateway"]
        GW["Transport Rate Limiting\n(IP / Connection flood defense)"] --> EF
    end

    subgraph Supabase["Staging Supabase (xsykxqeygozpqcsqskhp)"]
        EF -->|service_role| SP["process_reader_event_batch()"]
        SP --> RL["public.reader_ingestion_limits\n(Persistent Rate Limiter)"]
        SP --> BV["public.book_ingestion_velocity\n(Book Flood Protection)"]
        SP --> RE["public.reader_events\n(Append-Only Log: occurred_at & received_at)"]
        SP --> RP["public.reader_book_progress\n(Lifetime State Snapshot)"]
        CRON["pg_cron / Scheduled Job"] --> RD["rollup_daily_reader_analytics()"]
        RD --> DA["public.daily_book_analytics\n(Historical Daily Aggregates)"]
        CRON --> PU["purge_expired_reader_events()"]
        RPC --> RE
        RPC --> RP
        RPC --> DA
        RPC --> BRA["public.book_rating_aggregates"]
    end

    subgraph Admin["Manuscript Admin Portal"]
        ADM["Admin Publication Workflow"] -->|Set author_id & submission_id| BK["public.books"]
    end
```

---

## 2. Author Ownership Foundation

### The Catalogue Ownership Link
`public.books` previously stored catalogue records without an explicit foreign key to authors, while `public.submissions` tracked author identities via `user_id UUID REFERENCES auth.users(id)`.

The migration `20261101_staging_books_author_linkage.sql` introduces:
- `author_id UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL`
- `submission_id UUID NULL REFERENCES public.submissions(id) ON DELETE SET NULL`
- Performance indexes: `idx_books_author_id` and `idx_books_submission_id`

### Server-Side Ownership Derivation Rules
1. **Zero Guessing or Backfilling:** Existing catalogue records retain `author_id = NULL` and `submission_id = NULL`.
2. **Server-Enforced Linkage:** When an administrator publishes a book originating from an author submission, `author_id` is populated exclusively from `public.submissions.user_id`. The client cannot supply an `author_id`.
3. **Approval Prerequisite:** The server verifies that the referenced submission exists and holds `review_status = 'approved'`.
4. **Admin-Created Books:** Books created directly by administrators without an author submission retain `author_id = NULL`.
5. **Client Mutation Blocked:** Ordinary authenticated users have zero write permissions (`INSERT`, `UPDATE`, `DELETE`) on `public.books`. All modifications require trusted `app_metadata.role = 'admin'` claims.

---

## 3. Reader Identity & Privacy Model

### Pseudonymous Installation Identifier
- **Installation Token (`reader_id`):** Each Android installation generates a cryptographically random UUID v4 on first launch and stores it in secure application storage (Android Keystore / EncryptedSharedPreferences).
- **No Reader Login Forced:** Unauthenticated readers can browse, download, and read published catalogue books.
- **Strictly No PII:** The backend telemetry schema accepts no reader email, phone number, real name, advertising identifier, IP address, or account credentials.
- **Privacy Limitation & Trade-offs:** The installation UUID identifies an app installation, not a verified human being. Reinstallations or multiple devices produce distinct installation identities. Maintaining pseudonymous installation tokens preserves user reading privacy without requiring account registration.

### Book-Scoped Deterministic HMAC Reader Identifiers
To completely eliminate the risk of tracking readers across multiple books or reconstructing a user's library reading habits, the raw installation UUID is **never stored** in persistent analytics tables or logs:
1. **Deterministic Hashing:** Upon ingestion, the Edge Function derives a 128-bit book-scoped UUID using HMAC-SHA256:
   $$\text{reader\_id} = \text{FormatUUID}\Big(\text{HMAC-SHA256}\big(K_{\text{secret}}, \text{book\_id} \mathbin{\Vert} \text{raw\_installation\_uuid}\big)[0..15]\Big)$$
2. **Book-Scoping:** The exact same device installation generates completely distinct, non-correlatable identifiers across different books. Authors of Book A cannot determine whether their readers also read Book B.
3. **Cross-Session Deduplication:** Because derivation is deterministic, repeated reading events from the same installation on the same book always map to the exact same derived UUID, ensuring lifetime deduplication remains exact.
4. **Secret Storage & Server-Side Protection:** The secret key is stored exclusively in Supabase Secrets as `TELEMETRY_HMAC_SECRET`. It is never transmitted to Android clients or exposed in any public API.
5. **Fail-Safe Secret Validation:** If `TELEMETRY_HMAC_SECRET` is missing in the Edge Function environment, the endpoint immediately returns HTTP 500 (`Server configuration error.`). It **never** silently generates a fallback key or accepts unhashed identifiers.
6. **Key Rotation Implications:**
   - Because `reader_book_progress` is keyed by `(book_id, reader_id)`, rotating `TELEMETRY_HMAC_SECRET` creates a cryptographic epoch boundary.
   - Post-rotation events will derive new identifiers; subsequent reads by previously existing installations will insert new rows rather than updating pre-rotation rows.
   - Therefore, `TELEMETRY_HMAC_SECRET` should be treated as a persistent root key. If rotation is required due to operational policy or credential compromise, teams must plan for an aggregate boundary discontinuity or schedule rotation during major application version milestones.

---

## 4. Exact All-Time Unique Reader Calculation & Progress Distribution

### The Lifetime Deduplication Challenge
Daily aggregates in `public.daily_book_analytics` record distinct readers active on each calendar day. However, summing daily unique counts over time inevitably double-counts repeated readers across multiple days.

### The Lifetime State Snapshot Solution
To preserve exact lifetime distinct reader counts without retaining unbounded raw event logs:
1. **Persistent Snapshot Table (`public.reader_book_progress`):** Has `PRIMARY KEY (book_id, reader_id)`. Each installation has **exactly one row per book for life**.
2. **Purge Isolation:** When the retention purge function `purge_expired_reader_events` removes raw event logs older than 12 months, **it never deletes rows from `public.reader_book_progress`**.
3. **Exact All-Time Metrics:**
   - **Lifetime Unique Readers:** Calculated via `COUNT(*) FROM public.reader_book_progress WHERE book_id = p_book_id`.
   - **Lifetime Reading Starts:** Calculated via `COUNT(*) FROM public.reader_book_progress WHERE book_id = p_book_id AND (has_started = true OR first_started_at IS NOT NULL OR furthest_progress > 0)`.
   - **Lifetime Completed Readers:** Calculated via `COUNT(*) FROM public.reader_book_progress WHERE book_id = p_book_id AND (is_completed = true OR furthest_progress >= 0.99)`.
   - **Lifetime Completion Rate:** $\frac{\text{Lifetime Completed}}{\text{Lifetime Starts}} \times 100\%$.
4. **Progress Distribution Filtering:**
   - **Download-Only Exclusion:** Readers who only downloaded the eBook but never opened it (`has_started = false`) are **strictly excluded** from all reading progress distribution groups (`0-25%`, `26-50%`, `51-75%`, `76-100%`).
   - Both the All-Time and active-window (`7d`, `30d`, `90d`) progress queries enforce `AND has_started = true`.
   - Download totals and unique downloaders remain visible as independent top-level metrics (`totalDownloads` and `uniqueReaders`), while the progress distribution accurately models reader journey progression among actual readers.
5. **Zero Reader ID Leakage:** Authors and clients query metrics exclusively through `public.get_author_book_analytics(p_book_id, p_timeframe)`. The function runs with `SECURITY DEFINER` and returns integer counts and percentages only. Individual reader tokens are never surfaced.

---

## 5. Authoritative Timestamp Policy

The telemetry schema strictly separates client-reported time from server receipt time:
- **`occurred_at TIMESTAMPTZ NOT NULL`:** Original client timestamp recorded on the reader device. Retained strictly for diagnostic inspection.
- **`received_at TIMESTAMPTZ NOT NULL DEFAULT now()`:** Authoritative server receipt timestamp assigned upon database insertion.

### Enforcement Rules:
1. **Authoritative Trends:** All timeframe filters (`7d`, `30d`, `90d`) and daily trend buckets group strictly by `received_at`.
2. **Anti-Manipulation:** Clients cannot backdate events to inject fake traffic into historical months, because `received_at` is generated by `now()` on the server.
3. **Offline Ingestion Window:** Events with `occurred_at` older than **30 days** are rejected.
4. **Future Skew Limit:** Events with `occurred_at` more than **5 minutes** in the future are rejected.
5. **Delayed Offline Impact:** When a reader reads offline for several days and subsequently connects to Wi-Fi, their events are ingested at `received_at = now()`. The author's daily trend records the activity upon receipt, while the reader's actual reading progression remains accurately sequenced.

---

## 6. Layered Persistent Abuse Protection

```
┌────────────────────────────────────────────────────────┐
│ Layer 1: Edge Gateway & HTTP Transport                 │
│ • Cloudflare / Supabase API Gateway DDoS defense       │
│ • Max payload size: 100 KB; Batch size: 1–50 events    │
│ • Requires valid apikey header                         │
└───────────────────────────┬────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│ Layer 2: Persistent Installation Rate Limiting         │
│ • public.reader_ingestion_limits: 120 events / minute  │
│ • Atomic DB verification; persists across Edge restarts│
└───────────────────────────┬────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│ Layer 3: Book Velocity Flood Protection                │
│ • public.book_ingestion_velocity: max 500 events / min │
│ • Prevents bot scripts generating random UUIDs         │
│ • No raw IP addresses stored                           │
└───────────────────────────┬────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│ Layer 4: Semantic & Milestone Validation               │
│ • Published catalogue books only                       │
│ • Milestones enforced: 25%, 50%, 75%, 100%             │
│ • Monotonic progress (furthest_progress never drops)   │
│ • Idempotent event_id deduplication                    │
└────────────────────────────────────────────────────────┘
```

### Play Integrity Attestation
The Edge Function is architected to inspect the `X-Play-Integrity-Token` header. Because Play Integrity credentials are not yet configured in Staging, token verification is currently inactive and anonymous telemetry is permitted while logging token presence. When Google Play Developer API credentials are added, cryptographic attestation can be activated without breaking client contracts.

---

## 7. Data Retention & Scheduled Rollup Policy

- **Retention Window:** Raw events in `public.reader_events` are retained for **12 months (365 days)**.
- **Idempotent Daily Rollup:** `public.rollup_daily_reader_analytics(p_target_date DATE)` computes daily metrics and upserts into `public.daily_book_analytics`. It can be run repeatedly without duplicating counts.
- **Safe Purging:** `public.purge_expired_reader_events(p_retention_days INTEGER)` deletes events older than 365 days **only if** their date has already been rolled up into `public.daily_book_analytics`.
- **Permanent State Preservation:** `public.reader_book_progress` is never touched by the purge function, guaranteeing that lifetime unique reader counts remain 100% exact forever.

---

## 8. Staging Manual Execution Instructions

> [!IMPORTANT]
> Target Staging only: `xsykxqeygozpqcsqskhp`. Never apply to Production (`cofybuofqgyasyyqitwc`).

### Step 1: Apply Books Author Linkage Migration
Execute in the Staging Supabase SQL Editor:
`supabase/migrations/20261101_staging_books_author_linkage.sql`

Verify with:
`supabase/tests/20261101_staging_books_author_linkage_verification.sql`

### Step 2: Apply Author Analytics Foundation Migration
Execute in the Staging Supabase SQL Editor:
`supabase/migrations/20261102_staging_author_analytics_foundation.sql`

Verify with:
`supabase/tests/20261102_staging_author_analytics_verification.sql`

### Step 3: Configure Edge Function Secrets
Set required environment secrets in Staging Supabase before function deployment:
```bash
# Set server-side HMAC secret for book-scoped reader identifiers
supabase secrets set TELEMETRY_HMAC_SECRET="<your-secure-random-secret-key>" --project-ref xsykxqeygozpqcsqskhp
```
Ensure `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are also populated in Staging Edge Function Secrets.

### Step 4: Deploy Edge Function
Deploy `ingest-reader-events` to Staging Supabase:
```bash
supabase functions deploy ingest-reader-events --project-ref xsykxqeygozpqcsqskhp
```
