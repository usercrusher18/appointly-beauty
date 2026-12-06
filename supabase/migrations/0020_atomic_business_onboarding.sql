-- 0020_atomic_business_onboarding.sql
-- Create the business, default weekly hours and Free subscription in one
-- transaction. Prevent accidental duplicate businesses for a single owner.

CREATE OR REPLACE FUNCTION public.create_business_onboarding(
  p_name TEXT,
  p_slug TEXT,
  p_phone TEXT DEFAULT NULL,
  p_category TEXT DEFAULT 'beauty_salon',
  p_default_language TEXT DEFAULT 'az'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_business_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  IF length(trim(COALESCE(p_name, ''))) < 2
     OR length(trim(COALESCE(p_name, ''))) > 120
     OR p_slug IS NULL
     OR trim(COALESCE(p_slug, '')) !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
     OR length(trim(p_slug)) > 100
     OR (p_phone IS NOT NULL AND length(trim(p_phone)) > 40)
     OR p_category IS NULL
     OR p_category NOT IN ('beauty_salon', 'barbershop', 'nail_studio', 'makeup_studio', 'lash_brow_studio', 'clinic', 'fitness', 'restaurant', 'other')
     OR p_default_language IS NULL
     OR p_default_language NOT IN ('az', 'en') THEN
    RAISE EXCEPTION 'VALIDATION';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::TEXT, 0));

  IF EXISTS (
    SELECT 1 FROM public.businesses b WHERE b.owner_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'BUSINESS_ALREADY_EXISTS';
  END IF;

  INSERT INTO public.businesses (
    owner_id, name, slug, phone, category, timezone, currency, default_language
  )
  VALUES (
    auth.uid(),
    trim(p_name),
    trim(p_slug),
    NULLIF(trim(COALESCE(p_phone, '')), ''),
    p_category,
    'Asia/Baku',
    'AZN',
    p_default_language
  )
  RETURNING id INTO v_business_id;

  INSERT INTO public.business_working_hours (
    business_id, weekday, is_open, open_time, close_time, break_start, break_end
  )
  SELECT
    v_business_id,
    weekday,
    weekday <> 0,
    '09:00'::TIME,
    '19:00'::TIME,
    CASE WHEN weekday <> 0 THEN '13:00'::TIME ELSE NULL END,
    CASE WHEN weekday <> 0 THEN '14:00'::TIME ELSE NULL END
  FROM generate_series(0, 6) AS d(weekday);

  INSERT INTO public.business_subscriptions (
    business_id, plan_id, status
  )
  VALUES (v_business_id, 'free', 'active');

  RETURN v_business_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_business_onboarding(TEXT, TEXT, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_business_onboarding(TEXT, TEXT, TEXT, TEXT, TEXT)
  TO authenticated;
