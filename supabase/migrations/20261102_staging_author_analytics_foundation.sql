-- ==============================================================================
-- Manuscript Admin — Staging Author Analytics Foundation Migration
-- Migration: 20261102_staging_author_analytics_foundation.sql
-- Environment Target: STAGING ONLY (Supabase project reference: xsykxqeygozpqcsqskhp)
-- ==============================================================================
--
-- CRITICAL ENVIRONMENT NOTICES:
-- 1. STAGING ONLY — DO NOT APPLY TO PRODUCTION:
--    This migration is strictly intended for the Staging environment (xsykxqeygozpqcsqskhp)
--    to provision real reader analytics, historical rollups, and author-scoped aggregation.
--    Do NOT run this script against the Production database (cofybuofqgyasyyqitwc).
--
-- 2. PURPOSE & ARCHITECTURE (Pre-Migration Corrections Applied):
--    - Provisions `public.reader_events` (append-only lifecycle events log) with explicit
--      separation between `occurred_at` (client time) and `received_at` (authoritative server time).
--    - Provisions `public.reader_book_progress` (persistent state snapshot per reader/book)
--      which guarantees EXACT lifetime unique reader and completion counts even after raw
--      events are pruned after 12 months.
--    - Provisions `public.daily_book_analytics` (historical daily aggregation table).
--    - Provisions persistent abuse protection tables:
--      * `public.reader_ingestion_limits`: persistent rate limiting per installation.
--      * `public.book_ingestion_velocity`: book-level flood protection against bot floods
--        with generated UUIDs, without storing raw IP addresses.
--    - Enables Row Level Security (RLS) on all telemetry tables with ZERO direct client grants
--      (no direct SELECT/INSERT/UPDATE/DELETE for anon or authenticated).
--    - Ingestion is handled exclusively via Supabase Edge Function using `service_role`.
--    - Implements `public.process_reader_event_batch(p_events JSONB)` for atomic event ingestion.
--    - Implements `public.rollup_daily_reader_analytics(p_target_date DATE)` for idempotent daily rollup.
--    - Implements `public.purge_expired_reader_events(p_retention_days INTEGER)` preserving 12-month retention.
--    - Implements `public.get_author_book_analytics(p_book_id UUID, p_timeframe TEXT)` providing
--      author-verified, server-calculated analytics across 7d, 30d, 90d, and exact all-time.
--    - Enforces zero trust in client-supplied author IDs or reader PII.
--    - Completely idempotent and safe to inspect or rerun.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. Preflight Audit: Verify Prerequisites & Environment Integrity
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  -- 0a. Verify prerequisite table public.books exists
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'books'
  ) THEN
    RAISE EXCEPTION 'Preflight Halted: Prerequisite table public.books does not exist. Apply 20261031_staging_books_foundation.sql first.';
  END IF;

  -- 0b. Verify author_id exists on public.books
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'books' AND column_name = 'author_id'
  ) THEN
    RAISE EXCEPTION 'Preflight Halted: Prerequisite column public.books.author_id does not exist. Apply 20261101_staging_books_author_linkage.sql first.';
  END IF;

  -- 0c. Verify prerequisite view public.book_rating_aggregates exists
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.views
    WHERE table_schema = 'public' AND table_name = 'book_rating_aggregates'
  ) THEN
    RAISE EXCEPTION 'Preflight Halted: Prerequisite view public.book_rating_aggregates does not exist. Apply 20261031_staging_reviews_and_ratings.sql first.';
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. Tables: Provision Analytics Data Model
-- ------------------------------------------------------------------------------

-- 1a. Table: public.reader_events (Append-only lifecycle events log)
-- Explicit separation: occurred_at (client reported diagnostic) vs received_at (authoritative server time)
CREATE TABLE IF NOT EXISTS public.reader_events (
  event_id UUID PRIMARY KEY,
  book_id UUID NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  reader_id UUID NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('download', 'reading_started', 'progress_updated', 'reading_completed')),
  progress REAL NULL CHECK (progress IS NULL OR (progress >= 0.0 AND progress <= 1.0)),
  occurred_at TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 1b. Table: public.reader_book_progress (Latest reading snapshot per book and installation)
-- Preserves exact lifetime unique readers, starts, and completions even after raw events are deleted.
CREATE TABLE IF NOT EXISTS public.reader_book_progress (
  book_id UUID NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  reader_id UUID NOT NULL,
  has_downloaded BOOLEAN NOT NULL DEFAULT false,
  has_started BOOLEAN NOT NULL DEFAULT false,
  furthest_progress REAL NOT NULL DEFAULT 0.0 CHECK (furthest_progress >= 0.0 AND furthest_progress <= 1.0),
  is_completed BOOLEAN NOT NULL DEFAULT false,
  first_downloaded_at TIMESTAMPTZ NULL,
  first_started_at TIMESTAMPTZ NULL,
  last_read_at TIMESTAMPTZ NULL,
  completed_at TIMESTAMPTZ NULL,
  PRIMARY KEY (book_id, reader_id)
);

-- 1c. Table: public.daily_book_analytics (Historical rollup table for 12-month retention)
CREATE TABLE IF NOT EXISTS public.daily_book_analytics (
  book_id UUID NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  total_downloads INTEGER NOT NULL DEFAULT 0,
  unique_readers INTEGER NOT NULL DEFAULT 0,
  reading_starts INTEGER NOT NULL DEFAULT 0,
  completions INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (book_id, date)
);

-- 1d. Persistent Abuse Protection Tables
-- Persistent per-installation rate limiter (resilient against Edge Function recycle/cold starts)
CREATE TABLE IF NOT EXISTS public.reader_ingestion_limits (
  reader_id UUID PRIMARY KEY,
  window_start TIMESTAMPTZ NOT NULL DEFAULT now(),
  event_count INTEGER NOT NULL DEFAULT 0,
  last_received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Book-level velocity limiter (prevents bot flood of generated UUIDs without storing IP addresses)
CREATE TABLE IF NOT EXISTS public.book_ingestion_velocity (
  book_id UUID PRIMARY KEY REFERENCES public.books(id) ON DELETE CASCADE,
  window_start TIMESTAMPTZ NOT NULL DEFAULT now(),
  download_count INTEGER NOT NULL DEFAULT 0,
  total_events INTEGER NOT NULL DEFAULT 0,
  last_received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------------------------
-- 2. Indexes: Performance & Aggregation Optimization
-- ------------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_reader_events_book_received
  ON public.reader_events (book_id, received_at DESC);

CREATE INDEX IF NOT EXISTS idx_reader_events_book_type
  ON public.reader_events (book_id, event_type);

CREATE INDEX IF NOT EXISTS idx_reader_events_reader_book
  ON public.reader_events (reader_id, book_id);

CREATE INDEX IF NOT EXISTS idx_reader_events_received_at
  ON public.reader_events (received_at);

CREATE INDEX IF NOT EXISTS idx_reader_progress_book
  ON public.reader_book_progress (book_id);

CREATE INDEX IF NOT EXISTS idx_daily_analytics_book_date
  ON public.daily_book_analytics (book_id, date DESC);

-- ------------------------------------------------------------------------------
-- 3. Row Level Security & Access Restrictions
-- ------------------------------------------------------------------------------
ALTER TABLE public.reader_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reader_book_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_book_analytics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reader_ingestion_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.book_ingestion_velocity ENABLE ROW LEVEL SECURITY;

-- Revoke all direct client access (ingestion via Edge Function, queries via RPC)
REVOKE ALL ON public.reader_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.reader_book_progress FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.daily_book_analytics FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.reader_ingestion_limits FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.book_ingestion_velocity FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 4. Function: Atomic Batch Event Processing (Service Role Only)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.process_reader_event_batch(p_events JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_item JSONB;
  v_event_id UUID;
  v_book_id UUID;
  v_reader_id UUID;
  v_event_type TEXT;
  v_progress REAL;
  v_occurred_at TIMESTAMPTZ;
  v_now TIMESTAMPTZ := now();
  v_book_published BOOLEAN;
  v_accepted_count INTEGER := 0;
  v_rejected_count INTEGER := 0;
  v_is_completed BOOLEAN;
  v_has_started BOOLEAN;
  v_has_downloaded BOOLEAN;
  v_results JSONB := '[]'::JSONB;

  -- Rate limit variables
  v_reader_limit RECORD;
  v_book_velocity RECORD;
  v_batch_size INTEGER;
BEGIN
  IF p_events IS NULL OR jsonb_typeof(p_events) <> 'array' THEN
    RAISE EXCEPTION 'Payload must be a JSON array of events.' USING ERRCODE = '22023';
  END IF;

  v_batch_size := jsonb_array_length(p_events);
  IF v_batch_size > 50 THEN
    RAISE EXCEPTION 'Batch exceeds maximum size of 50 events.' USING ERRCODE = '22023';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_events)
  LOOP
    BEGIN
      v_event_id := (v_item->>'event_id')::UUID;
      v_book_id := (v_item->>'book_id')::UUID;
      v_reader_id := (v_item->>'reader_id')::UUID;
      v_event_type := v_item->>'event_type';
      v_progress := CASE WHEN v_item->>'progress' IS NOT NULL THEN (v_item->>'progress')::REAL ELSE NULL END;
      v_occurred_at := (v_item->>'occurred_at')::TIMESTAMPTZ;

      -- 1. Validate event_type enum
      IF v_event_type NOT IN ('download', 'reading_started', 'progress_updated', 'reading_completed') THEN
        v_rejected_count := v_rejected_count + 1;
        v_results := v_results || jsonb_build_object(
          'event_id', v_event_id,
          'status', 'rejected',
          'reason', 'Invalid event_type.'
        );
        CONTINUE;
      END IF;

      -- 2. Validate progress constraints & milestone markers (25%, 50%, 75%, 100%)
      IF v_progress IS NOT NULL THEN
        IF v_progress < 0.0 OR v_progress > 1.0 THEN
          v_rejected_count := v_rejected_count + 1;
          v_results := v_results || jsonb_build_object(
            'event_id', v_event_id,
            'status', 'rejected',
            'reason', 'Progress must be between 0.0 and 1.0.'
          );
          CONTINUE;
        END IF;

        IF v_event_type = 'progress_updated' THEN
          -- Enforce milestone alignment with 0.03 floating tolerance
          IF NOT (
            ABS(v_progress - 0.25) <= 0.03 OR
            ABS(v_progress - 0.50) <= 0.03 OR
            ABS(v_progress - 0.75) <= 0.03 OR
            ABS(v_progress - 1.00) <= 0.03
          ) THEN
            v_rejected_count := v_rejected_count + 1;
            v_results := v_results || jsonb_build_object(
              'event_id', v_event_id,
              'status', 'rejected',
              'reason', 'Progress must align with recognized milestones: 25%, 50%, 75%, or 100%.'
            );
            CONTINUE;
          END IF;
        END IF;
      END IF;

      -- 3. Temporal Boundary Validation (30-day offline window & future clock skew limit)
      IF v_occurred_at IS NULL THEN
        v_occurred_at := v_now;
      ELSIF v_occurred_at < (v_now - INTERVAL '30 days') THEN
        v_rejected_count := v_rejected_count + 1;
        v_results := v_results || jsonb_build_object(
          'event_id', v_event_id,
          'status', 'rejected',
          'reason', 'Event timestamp exceeds maximum 30-day offline retention window.'
        );
        CONTINUE;
      ELSIF v_occurred_at > (v_now + INTERVAL '5 minutes') THEN
        v_rejected_count := v_rejected_count + 1;
        v_results := v_results || jsonb_build_object(
          'event_id', v_event_id,
          'status', 'rejected',
          'reason', 'Event timestamp is in the future beyond acceptable clock skew.'
        );
        CONTINUE;
      END IF;

      -- 4. Verify book exists and is currently published
      SELECT (publication_status = 'published') INTO v_book_published
      FROM public.books
      WHERE id = v_book_id;

      IF v_book_published IS NOT TRUE THEN
        v_rejected_count := v_rejected_count + 1;
        v_results := v_results || jsonb_build_object(
          'event_id', v_event_id,
          'status', 'rejected',
          'reason', 'Referenced book is not published.'
        );
        CONTINUE;
      END IF;

      -- 5. Persistent Abuse Protection Layer A: Per-Installation Limit (120 events/min)
      SELECT * INTO v_reader_limit
      FROM public.reader_ingestion_limits
      WHERE reader_id = v_reader_id;

      IF v_reader_limit IS NULL THEN
        INSERT INTO public.reader_ingestion_limits (reader_id, window_start, event_count, last_received_at)
        VALUES (v_reader_id, v_now, 1, v_now);
      ELSIF v_now - v_reader_limit.window_start < INTERVAL '1 minute' THEN
        IF v_reader_limit.event_count >= 120 THEN
          v_rejected_count := v_rejected_count + 1;
          v_results := v_results || jsonb_build_object(
            'event_id', v_event_id,
            'status', 'rejected',
            'reason', 'Installation event frequency limit exceeded.'
          );
          CONTINUE;
        ELSE
          UPDATE public.reader_ingestion_limits
          SET event_count = event_count + 1, last_received_at = v_now
          WHERE reader_id = v_reader_id;
        END IF;
      ELSE
        UPDATE public.reader_ingestion_limits
        SET window_start = v_now, event_count = 1, last_received_at = v_now
        WHERE reader_id = v_reader_id;
      END IF;

      -- 6. Persistent Abuse Protection Layer B: Book Velocity Limiter (500 events/min per book)
      -- Defends against automated scripts generating random installation UUIDs
      SELECT * INTO v_book_velocity
      FROM public.book_ingestion_velocity
      WHERE book_id = v_book_id;

      IF v_book_velocity IS NULL THEN
        INSERT INTO public.book_ingestion_velocity (book_id, window_start, download_count, total_events, last_received_at)
        VALUES (v_book_id, v_now, CASE WHEN v_event_type = 'download' THEN 1 ELSE 0 END, 1, v_now);
      ELSIF v_now - v_book_velocity.window_start < INTERVAL '1 minute' THEN
        IF v_book_velocity.total_events >= 500 OR (v_event_type = 'download' AND v_book_velocity.download_count >= 200) THEN
          v_rejected_count := v_rejected_count + 1;
          v_results := v_results || jsonb_build_object(
            'event_id', v_event_id,
            'status', 'rejected',
            'reason', 'Book telemetry velocity limit exceeded. Please retry later.'
          );
          CONTINUE;
        ELSE
          UPDATE public.book_ingestion_velocity
          SET total_events = total_events + 1,
              download_count = download_count + CASE WHEN v_event_type = 'download' THEN 1 ELSE 0 END,
              last_received_at = v_now
          WHERE book_id = v_book_id;
        END IF;
      ELSE
        UPDATE public.book_ingestion_velocity
        SET window_start = v_now,
            total_events = 1,
            download_count = CASE WHEN v_event_type = 'download' THEN 1 ELSE 0 END,
            last_received_at = v_now
        WHERE book_id = v_book_id;
      END IF;

      -- 7. Insert into reader_events with idempotent duplicate protection
      INSERT INTO public.reader_events (
        event_id,
        book_id,
        reader_id,
        event_type,
        progress,
        occurred_at,
        received_at
      )
      VALUES (
        v_event_id,
        v_book_id,
        v_reader_id,
        v_event_type,
        v_progress,
        v_occurred_at,
        v_now
      )
      ON CONFLICT (event_id) DO NOTHING;

      -- 8. Update reader_book_progress snapshot atomically
      -- Preserves lifetime unique readers, starts, and completions without rollback
      v_has_downloaded := (v_event_type = 'download');
      v_has_started := (v_event_type = 'reading_started') OR (COALESCE(v_progress, 0.0) > 0.0);
      v_is_completed := (v_event_type = 'reading_completed') OR (COALESCE(v_progress, 0.0) >= 0.99);

      INSERT INTO public.reader_book_progress (
        book_id,
        reader_id,
        has_downloaded,
        has_started,
        furthest_progress,
        is_completed,
        first_downloaded_at,
        first_started_at,
        last_read_at,
        completed_at
      )
      VALUES (
        v_book_id,
        v_reader_id,
        v_has_downloaded,
        v_has_started,
        COALESCE(v_progress, 0.0),
        v_is_completed,
        CASE WHEN v_has_downloaded THEN v_now ELSE NULL END,
        CASE WHEN v_has_started THEN v_now ELSE NULL END,
        CASE WHEN v_has_started THEN v_now ELSE NULL END,
        CASE WHEN v_is_completed THEN v_now ELSE NULL END
      )
      ON CONFLICT (book_id, reader_id) DO UPDATE SET
        has_downloaded = reader_book_progress.has_downloaded OR EXCLUDED.has_downloaded,
        has_started = reader_book_progress.has_started OR EXCLUDED.has_started,
        furthest_progress = GREATEST(reader_book_progress.furthest_progress, EXCLUDED.furthest_progress),
        is_completed = reader_book_progress.is_completed OR EXCLUDED.is_completed,
        first_downloaded_at = COALESCE(reader_book_progress.first_downloaded_at, EXCLUDED.first_downloaded_at),
        first_started_at = COALESCE(reader_book_progress.first_started_at, EXCLUDED.first_started_at),
        last_read_at = CASE
          WHEN EXCLUDED.has_started THEN v_now
          ELSE reader_book_progress.last_read_at
        END,
        completed_at = COALESCE(reader_book_progress.completed_at, EXCLUDED.completed_at);

      v_accepted_count := v_accepted_count + 1;
      v_results := v_results || jsonb_build_object(
        'event_id', v_event_id,
        'status', 'accepted'
      );
    EXCEPTION WHEN OTHERS THEN
      v_rejected_count := v_rejected_count + 1;
      v_results := v_results || jsonb_build_object(
        'event_id', v_item->>'event_id',
        'status', 'rejected',
        'reason', SQLERRM
      );
    END;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'acceptedCount', v_accepted_count,
    'rejectedCount', v_rejected_count,
    'results', v_results
  );
END;
$$;

REVOKE ALL ON FUNCTION public.process_reader_event_batch(JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_reader_event_batch(JSONB) TO service_role;

-- ------------------------------------------------------------------------------
-- 5. Function: Idempotent Daily Analytics Rollup
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rollup_daily_reader_analytics(
  p_target_date DATE DEFAULT (CURRENT_DATE - INTERVAL '1 day')::DATE
)
RETURNS TABLE (
  processed_books INTEGER,
  target_date DATE
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_day_start TIMESTAMPTZ := (p_target_date::TEXT || ' 00:00:00+00')::TIMESTAMPTZ;
  v_day_end TIMESTAMPTZ := v_day_start + INTERVAL '1 day';
  v_count INTEGER := 0;
BEGIN
  -- Authoritative grouping by server received_at
  WITH day_metrics AS (
    SELECT
      book_id,
      p_target_date AS date,
      COUNT(event_id) FILTER (WHERE event_type = 'download') AS total_downloads,
      COUNT(DISTINCT reader_id) AS unique_readers,
      COUNT(DISTINCT reader_id) FILTER (WHERE event_type = 'reading_started') AS reading_starts,
      COUNT(DISTINCT reader_id) FILTER (WHERE event_type = 'reading_completed' OR (event_type = 'progress_updated' AND progress >= 0.99)) AS completions
    FROM public.reader_events
    WHERE received_at >= v_day_start AND received_at < v_day_end
    GROUP BY book_id
  )
  INSERT INTO public.daily_book_analytics (
    book_id,
    date,
    total_downloads,
    unique_readers,
    reading_starts,
    completions,
    updated_at
  )
  SELECT
    book_id,
    date,
    total_downloads,
    unique_readers,
    reading_starts,
    completions,
    now()
  FROM day_metrics
  ON CONFLICT (book_id, date) DO UPDATE SET
    total_downloads = EXCLUDED.total_downloads,
    unique_readers = EXCLUDED.unique_readers,
    reading_starts = EXCLUDED.reading_starts,
    completions = EXCLUDED.completions,
    updated_at = now();

  GET DIAGNOSTICS v_count = ROW_COUNT;

  RETURN QUERY SELECT v_count, p_target_date;
END;
$$;

REVOKE ALL ON FUNCTION public.rollup_daily_reader_analytics(DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rollup_daily_reader_analytics(DATE) TO service_role;

-- ------------------------------------------------------------------------------
-- 6. Function: Retention Cleanup (Preserving 12-Month Historical Data)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.purge_expired_reader_events(
  p_retention_days INTEGER DEFAULT 365
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_cutoff TIMESTAMPTZ := now() - (p_retention_days || ' days')::INTERVAL;
  v_deleted_count INTEGER := 0;
BEGIN
  -- Delete raw events older than retention cutoff ONLY IF the date has been rolled up into daily_book_analytics
  -- NOTE: public.reader_book_progress is NEVER deleted by this purge, preserving exact lifetime unique counts.
  DELETE FROM public.reader_events
  WHERE received_at < v_cutoff
    AND DATE(received_at) IN (SELECT DISTINCT date FROM public.daily_book_analytics);

  GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
  RETURN v_deleted_count;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_expired_reader_events(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_expired_reader_events(INTEGER) TO service_role;

-- ------------------------------------------------------------------------------
-- 7. Function: Author & Admin Analytics Aggregation RPC
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_author_book_analytics(
  p_book_id UUID,
  p_timeframe TEXT DEFAULT '30d'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_is_admin BOOLEAN := false;
  v_book RECORD;
  v_cutoff TIMESTAMPTZ;
  v_now TIMESTAMPTZ := now();
  v_interval_count INTEGER := 6;
  v_interval_step INTERVAL;

  -- Metric accumulators
  v_total_downloads BIGINT := 0;
  v_unique_readers BIGINT := 0;
  v_reading_starts BIGINT := 0;
  v_completed_readers BIGINT := 0;
  v_completion_rate REAL := 0.0;

  -- Quartile distributions
  v_q1 INTEGER := 0; -- 0-25%
  v_q2 INTEGER := 0; -- 26-50%
  v_q3 INTEGER := 0; -- 51-75%
  v_q4 INTEGER := 0; -- 76-100%

  -- Review & ratings breakdown
  v_reviews RECORD;
  v_trend_points JSONB := '[]'::JSONB;
  v_point_start TIMESTAMPTZ;
  v_point_end TIMESTAMPTZ;
  v_point_label TEXT;
  v_point_readers INTEGER;
  v_point_downloads INTEGER;
  v_point_starts INTEGER;
  v_has_activity BOOLEAN := false;
BEGIN
  -- 1. Authentication check
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to access eBook analytics.' USING ERRCODE = '42501';
  END IF;

  -- Check admin claim in trusted app_metadata
  v_is_admin := COALESCE((auth.jwt()->'app_metadata'->>'role') = 'admin', false);

  -- 2. Verify book exists and is published
  SELECT id, title, author_name, publication_status, author_id
  INTO v_book
  FROM public.books
  WHERE id = p_book_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Book not found.' USING ERRCODE = 'P0002';
  END IF;

  IF v_book.publication_status <> 'published' THEN
    RAISE EXCEPTION 'Analytics are available once your eBook is published.' USING ERRCODE = '42501';
  END IF;

  -- 3. Strict ownership check: Author or trusted Admin only
  IF NOT v_is_admin THEN
    IF v_book.author_id IS NULL THEN
      RAISE EXCEPTION 'Access restricted: This catalogue eBook does not have an assigned author.' USING ERRCODE = '42501';
    END IF;

    IF v_book.author_id <> v_user_id THEN
      RAISE EXCEPTION 'Access restricted: only the verified author can view eBook analytics.' USING ERRCODE = '42501';
    END IF;
  END IF;

  -- 4. Calculate timeframe cutoff and intervals (Authoritative received_at)
  IF p_timeframe = '7d' THEN
    v_cutoff := v_now - INTERVAL '7 days';
    v_interval_count := 7;
    v_interval_step := INTERVAL '1 day';
  ELSIF p_timeframe = '30d' THEN
    v_cutoff := v_now - INTERVAL '30 days';
    v_interval_count := 6;
    v_interval_step := INTERVAL '5 days';
  ELSIF p_timeframe = '90d' THEN
    v_cutoff := v_now - INTERVAL '90 days';
    v_interval_count := 6;
    v_interval_step := INTERVAL '15 days';
  ELSIF p_timeframe = 'all' THEN
    v_cutoff := '1970-01-01 00:00:00+00'::TIMESTAMPTZ;
    v_interval_count := 6;
    v_interval_step := INTERVAL '30 days';
  ELSE
    RAISE EXCEPTION 'Invalid timeframe: %. Allowed values: 7d, 30d, 90d, all.', p_timeframe USING ERRCODE = '22023';
  END IF;

  -- 5. Calculate Metrics based on timeframe
  IF p_timeframe = 'all' THEN
    -- EXACT ALL-TIME UNIQUE READERS:
    -- Derived strictly from reader_book_progress where each installation has exactly one row.
    -- Completely avoids double counting across multiple days, even after raw events are deleted.
    SELECT
      COALESCE(COUNT(*), 0),
      COALESCE(COUNT(*) FILTER (WHERE has_started = true OR first_started_at IS NOT NULL OR furthest_progress > 0.0), 0),
      COALESCE(COUNT(*) FILTER (WHERE is_completed = true OR furthest_progress >= 0.99), 0)
    INTO
      v_unique_readers,
      v_reading_starts,
      v_completed_readers
    FROM public.reader_book_progress
    WHERE book_id = p_book_id;

    -- Total downloads merges raw events with historical rollups beyond 365 days
    SELECT
      COALESCE(SUM(total_downloads), 0)
    INTO v_total_downloads
    FROM public.daily_book_analytics
    WHERE book_id = p_book_id
      AND date < (v_now - INTERVAL '365 days')::DATE;

    v_total_downloads := v_total_downloads + COALESCE((
      SELECT COUNT(event_id)
      FROM public.reader_events
      WHERE book_id = p_book_id AND event_type = 'download'
    ), 0);

    -- Progress distribution for All Time from complete snapshot table
    -- Excludes download-only installations (has_started = true required)
    SELECT
      COALESCE(COUNT(*) FILTER (WHERE furthest_progress < 0.26), 0),
      COALESCE(COUNT(*) FILTER (WHERE furthest_progress >= 0.26 AND furthest_progress < 0.51), 0),
      COALESCE(COUNT(*) FILTER (WHERE furthest_progress >= 0.51 AND furthest_progress < 0.76), 0),
      COALESCE(COUNT(*) FILTER (WHERE furthest_progress >= 0.76), 0)
    INTO
      v_q1, v_q2, v_q3, v_q4
    FROM public.reader_book_progress
    WHERE book_id = p_book_id
      AND has_started = true;

  ELSE
    -- 7d, 30d, 90d: Exact calculations from raw events (retained for 365 days)
    SELECT
      COALESCE(COUNT(event_id) FILTER (WHERE event_type = 'download'), 0),
      COALESCE(COUNT(DISTINCT reader_id), 0),
      COALESCE(COUNT(DISTINCT reader_id) FILTER (WHERE event_type = 'reading_started'), 0),
      COALESCE(COUNT(DISTINCT reader_id) FILTER (WHERE event_type = 'reading_completed' OR (event_type = 'progress_updated' AND progress >= 0.99)), 0)
    INTO
      v_total_downloads,
      v_unique_readers,
      v_reading_starts,
      v_completed_readers
    FROM public.reader_events
    WHERE book_id = p_book_id
      AND received_at >= v_cutoff;

    -- Progress distribution for the active window
    -- Excludes download-only installations (has_started = true required)
    SELECT
      COALESCE(COUNT(*) FILTER (WHERE furthest_progress < 0.26), 0),
      COALESCE(COUNT(*) FILTER (WHERE furthest_progress >= 0.26 AND furthest_progress < 0.51), 0),
      COALESCE(COUNT(*) FILTER (WHERE furthest_progress >= 0.51 AND furthest_progress < 0.76), 0),
      COALESCE(COUNT(*) FILTER (WHERE furthest_progress >= 0.76), 0)
    INTO
      v_q1, v_q2, v_q3, v_q4
    FROM public.reader_book_progress
    WHERE book_id = p_book_id
      AND last_read_at >= v_cutoff
      AND has_started = true;
  END IF;

  -- Completion rate calculation (ratio of completed readers to started readers)
  IF v_reading_starts > 0 THEN
    v_completion_rate := ROUND(((v_completed_readers::NUMERIC / v_reading_starts::NUMERIC) * 100.0)::NUMERIC, 1)::REAL;
    v_completion_rate := LEAST(100.0, GREATEST(0.0, v_completion_rate));
  ELSE
    v_completion_rate := 0.0;
  END IF;

  -- 6. Retrieve ratings & reviews breakdown from existing view public.book_rating_aggregates
  SELECT
    COALESCE(average_rating, 0.0)::REAL AS avg_rating,
    COALESCE(total_reviews, 0)::INTEGER AS total_rev,
    COALESCE(five_star_count, 0)::INTEGER AS c5,
    COALESCE(four_star_count, 0)::INTEGER AS c4,
    COALESCE(three_star_count, 0)::INTEGER AS c3,
    COALESCE(two_star_count, 0)::INTEGER AS c2,
    COALESCE(one_star_count, 0)::INTEGER AS c1
  INTO v_reviews
  FROM public.book_rating_aggregates
  WHERE book_id = p_book_id;

  -- 7. Generate Trend Points using authoritative received_at
  FOR i IN 0..(v_interval_count - 1) LOOP
    v_point_start := v_now - ((v_interval_count - i) * v_interval_step);
    v_point_end := v_point_start + v_interval_step;
    v_point_label := to_char(v_point_start, 'Mon DD');

    SELECT
      COALESCE(COUNT(DISTINCT reader_id), 0),
      COALESCE(COUNT(event_id) FILTER (WHERE event_type = 'download'), 0),
      COALESCE(COUNT(DISTINCT reader_id) FILTER (WHERE event_type = 'reading_started'), 0)
    INTO v_point_readers, v_point_downloads, v_point_starts
    FROM public.reader_events
    WHERE book_id = p_book_id
      AND received_at >= v_point_start
      AND received_at < v_point_end;

    v_trend_points := v_trend_points || jsonb_build_object(
      'label', v_point_label,
      'timestampEpochMs', (EXTRACT(EPOCH FROM v_point_start) * 1000)::BIGINT,
      'readersCount', v_point_readers,
      'downloadsCount', v_point_downloads,
      'startsCount', v_point_starts
    );
  END LOOP;

  v_has_activity := (v_total_downloads > 0 OR v_unique_readers > 0 OR v_reading_starts > 0 OR COALESCE(v_reviews.total_rev, 0) > 0);

  -- 8. Return JSON envelope matching Android BookAnalytics model
  RETURN jsonb_build_object(
    'bookId', p_book_id,
    'timeframe', p_timeframe,
    'totalDownloads', v_total_downloads,
    'uniqueReaders', v_unique_readers,
    'readingStarts', v_reading_starts,
    'completionRatePercent', v_completion_rate,
    'progressDistribution', jsonb_build_object(
      '0-25%', v_q1,
      '26-50%', v_q2,
      '51-75%', v_q3,
      '76-100%', v_q4
    ),
    'ratingBreakdown', jsonb_build_object(
      'averageRating', COALESCE(v_reviews.avg_rating, 0.0),
      'totalReviews', COALESCE(v_reviews.total_rev, 0),
      'fiveStarCount', COALESCE(v_reviews.c5, 0),
      'fourStarCount', COALESCE(v_reviews.c4, 0),
      'threeStarCount', COALESCE(v_reviews.c3, 0),
      'twoStarCount', COALESCE(v_reviews.c2, 0),
      'oneStarCount', COALESCE(v_reviews.c1, 0)
    ),
    'trendPoints', v_trend_points,
    'hasRecordedActivity', v_has_activity
  );
END;
$$;

-- Grant execution to authenticated users (author check enforced inside function)
REVOKE ALL ON FUNCTION public.get_author_book_analytics(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_author_book_analytics(UUID, TEXT) TO authenticated;

-- ------------------------------------------------------------------------------
-- 8. Post-Migration Verification
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_table_count INTEGER;
  v_fn_count INTEGER;
BEGIN
  -- Verify all 5 analytics and abuse tables exist
  SELECT COUNT(*) INTO v_table_count
  FROM information_schema.tables
  WHERE table_schema = 'public'
    AND table_name IN (
      'reader_events',
      'reader_book_progress',
      'daily_book_analytics',
      'reader_ingestion_limits',
      'book_ingestion_velocity'
    );

  IF v_table_count <> 5 THEN
    RAISE EXCEPTION 'Verification Failed: Expected 5 analytics/abuse tables, found %.', v_table_count;
  END IF;

  -- Verify all 4 functions exist
  SELECT COUNT(*) INTO v_fn_count
  FROM pg_proc p
  JOIN pg_namespace n ON p.pronamespace = n.oid
  WHERE n.nspname = 'public'
    AND p.proname IN (
      'process_reader_event_batch',
      'rollup_daily_reader_analytics',
      'purge_expired_reader_events',
      'get_author_book_analytics'
    );

  IF v_fn_count <> 4 THEN
    RAISE EXCEPTION 'Verification Failed: Expected 4 analytics functions, found %.', v_fn_count;
  END IF;

  RAISE NOTICE 'Author Analytics Foundation migration with pre-migration corrections completed successfully.';
END $$;
