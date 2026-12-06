-- 0018_distributed_api_rate_limits.sql
-- Atomic shared counters for serverless instances. The raw IP/key is hashed
-- before storage; browser roles cannot inspect or mutate rate-limit state.

CREATE TABLE IF NOT EXISTS public.api_rate_limit_buckets (
  key_hash TEXT PRIMARY KEY,
  window_started_at TIMESTAMPTZ NOT NULL,
  request_count INTEGER NOT NULL CHECK (request_count >= 0),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS api_rate_limit_buckets_expiry_idx
  ON public.api_rate_limit_buckets(expires_at);

ALTER TABLE public.api_rate_limit_buckets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.api_rate_limit_buckets FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.api_rate_limit_buckets TO service_role;

CREATE OR REPLACE FUNCTION public.consume_api_rate_limit(
  p_key TEXT,
  p_max_requests INTEGER,
  p_window_ms INTEGER
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_hash TEXT;
  v_now TIMESTAMPTZ := clock_timestamp();
  v_window INTERVAL;
  v_count INTEGER;
BEGIN
  IF NULLIF(trim(COALESCE(p_key, '')), '') IS NULL
     OR p_max_requests < 1
     OR p_window_ms < 1 THEN
    RAISE EXCEPTION 'INVALID_RATE_LIMIT_ARGUMENTS';
  END IF;

  v_hash := encode(extensions.digest(p_key, 'sha256'), 'hex');
  v_window := make_interval(secs => p_window_ms::DOUBLE PRECISION / 1000.0);

  INSERT INTO public.api_rate_limit_buckets (
    key_hash, window_started_at, request_count, expires_at
  ) VALUES (
    v_hash, v_now, 1, v_now + v_window
  )
  ON CONFLICT (key_hash) DO UPDATE
  SET window_started_at = CASE
        WHEN public.api_rate_limit_buckets.window_started_at <= v_now - v_window
          THEN v_now
        ELSE public.api_rate_limit_buckets.window_started_at
      END,
      request_count = CASE
        WHEN public.api_rate_limit_buckets.window_started_at <= v_now - v_window
          THEN 1
        ELSE public.api_rate_limit_buckets.request_count + 1
      END,
      expires_at = CASE
        WHEN public.api_rate_limit_buckets.window_started_at <= v_now - v_window
          THEN v_now + v_window
        ELSE public.api_rate_limit_buckets.expires_at
      END
  RETURNING request_count INTO v_count;

  -- Opportunistically remove expired keys so the shared counter table
  -- remains bounded without requiring a separate scheduler.
  IF random() < 0.01 THEN
    WITH expired AS (
      SELECT key_hash
      FROM public.api_rate_limit_buckets
      WHERE expires_at <= v_now
      ORDER BY expires_at
      LIMIT 500
    )
    DELETE FROM public.api_rate_limit_buckets b
    USING expired e
    WHERE b.key_hash = e.key_hash;
  END IF;

  RETURN v_count <= p_max_requests;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_api_rate_limit(TEXT, INTEGER, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_api_rate_limit(TEXT, INTEGER, INTEGER)
  TO service_role;
