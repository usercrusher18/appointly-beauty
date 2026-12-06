-- 0016_enforce_minute_precision.sql
-- Appointments are selected by minute in the product. Reject hidden seconds
-- at the database boundary so alternate callers cannot create off-grid times.

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'appointments_minute_precision'
      AND conrelid = 'public.appointments'::regclass
  ) THEN
    ALTER TABLE public.appointments
      ADD CONSTRAINT appointments_minute_precision
      CHECK (
        date_trunc('minute', start_at) = start_at
        AND date_trunc('minute', end_at) = end_at
      );
  END IF;
END;
$migration$;
