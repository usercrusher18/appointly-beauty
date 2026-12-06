-- 0009_business_branding_and_booking_controls.sql
-- Per-business public booking branding and owner-controlled booking settings.
-- All fields are additive and default to the current booking experience.

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS cover_image_url TEXT,
  ADD COLUMN IF NOT EXISTS brand_primary_color TEXT NOT NULL DEFAULT '#7c3aed',
  ADD COLUMN IF NOT EXISTS booking_notice TEXT,
  ADD COLUMN IF NOT EXISTS cancellation_policy TEXT,
  ADD COLUMN IF NOT EXISTS booking_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS allow_customer_notes BOOLEAN NOT NULL DEFAULT TRUE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'businesses_brand_primary_color_format'
      AND conrelid = 'public.businesses'::regclass
  ) THEN
    ALTER TABLE public.businesses
      ADD CONSTRAINT businesses_brand_primary_color_format
      CHECK (brand_primary_color ~ '^#[0-9A-Fa-f]{6}$');
  END IF;
END $$;

-- The upload route stores each business's assets under its own business UUID.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('salon-assets', 'salon-assets', TRUE, 3145728, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS salon_assets_public_read ON storage.objects;
CREATE POLICY salon_assets_public_read
ON storage.objects FOR SELECT
TO anon, authenticated
USING (bucket_id = 'salon-assets');

DROP POLICY IF EXISTS salon_assets_owner_upload ON storage.objects;
CREATE POLICY salon_assets_owner_upload
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'salon-assets'
  AND (storage.foldername(name))[1] IN (
    SELECT b.id::text
    FROM public.businesses b
    WHERE b.owner_id = (SELECT auth.uid())
  )
);

DROP POLICY IF EXISTS salon_assets_owner_delete ON storage.objects;
CREATE POLICY salon_assets_owner_delete
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'salon-assets'
  AND (storage.foldername(name))[1] IN (
    SELECT b.id::text
    FROM public.businesses b
    WHERE b.owner_id = (SELECT auth.uid())
  )
);

-- Enforce paused public booking at the database boundary as well as in the UI/API.
CREATE OR REPLACE FUNCTION public.prevent_public_booking_when_paused()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.source = 'public_booking'
     AND NOT EXISTS (
       SELECT 1
       FROM public.businesses b
       WHERE b.id = NEW.business_id
         AND b.is_active = TRUE
         AND b.booking_enabled = TRUE
     ) THEN
    RAISE EXCEPTION 'BOOKING_PAUSED';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_public_booking_when_paused ON public.appointments;
CREATE TRIGGER trg_prevent_public_booking_when_paused
BEFORE INSERT ON public.appointments
FOR EACH ROW
EXECUTE FUNCTION public.prevent_public_booking_when_paused();
