-- 0001_initial_schema.sql
-- Core Appointly schema: profiles, businesses, services, customers, business_working_hours, appointments

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. User Profiles (mirrors auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT,
  email TEXT,
  preferred_language TEXT NOT NULL DEFAULT 'az' CHECK (preferred_language IN ('az', 'en')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Businesses
CREATE TABLE IF NOT EXISTS public.businesses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  logo_url TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  timezone TEXT NOT NULL DEFAULT 'Asia/Baku',
  currency TEXT NOT NULL DEFAULT 'AZN',
  default_language TEXT NOT NULL DEFAULT 'az' CHECK (default_language IN ('az', 'en')),
  slot_interval_minutes INTEGER NOT NULL DEFAULT 30 CHECK (slot_interval_minutes BETWEEN 5 AND 120),
  booking_lead_time_minutes INTEGER NOT NULL DEFAULT 60 CHECK (booking_lead_time_minutes >= 0),
  max_advance_days INTEGER NOT NULL DEFAULT 30 CHECK (max_advance_days BETWEEN 1 AND 365),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_businesses_owner_id ON public.businesses(owner_id);
CREATE INDEX IF NOT EXISTS idx_businesses_slug ON public.businesses(slug);

-- 3. Services (prices stored as integer minor currency units, e.g., qəpik for AZN)
CREATE TABLE IF NOT EXISTS public.services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes BETWEEN 5 AND 480),
  price_minor INTEGER NOT NULL DEFAULT 0 CHECK (price_minor >= 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, business_id)
);

CREATE INDEX IF NOT EXISTS idx_services_business_id ON public.services(business_id);

-- 4. Customers
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (business_id, phone),
  UNIQUE (id, business_id)
);

CREATE INDEX IF NOT EXISTS idx_customers_business_id ON public.customers(business_id);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON public.customers(business_id, phone);

-- 5. Business Working Hours (0 = Sunday .. 6 = Saturday)
CREATE TABLE IF NOT EXISTS public.business_working_hours (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  is_open BOOLEAN NOT NULL DEFAULT true,
  open_time TIME NOT NULL DEFAULT '09:00',
  close_time TIME NOT NULL DEFAULT '18:00',
  break_start TIME,
  break_end TIME,
  UNIQUE (business_id, weekday),
  CHECK (
    (NOT is_open) OR (close_time > open_time)
  ),
  CHECK (
    (break_start IS NULL AND break_end IS NULL)
    OR (break_start IS NOT NULL AND break_end IS NOT NULL AND break_end > break_start AND break_start >= open_time AND break_end <= close_time)
  )
);

-- 6. Appointments
CREATE TABLE IF NOT EXISTS public.appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  service_id UUID NOT NULL,
  customer_id UUID NOT NULL,
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('pending', 'confirmed', 'completed', 'cancelled', 'no_show')),
  price_minor INTEGER NOT NULL DEFAULT 0 CHECK (price_minor >= 0),
  notes TEXT,
  source TEXT NOT NULL DEFAULT 'dashboard' CHECK (source IN ('dashboard', 'public_booking')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_at > start_at),
  FOREIGN KEY (service_id, business_id) REFERENCES public.services(id, business_id) ON DELETE RESTRICT,
  FOREIGN KEY (customer_id, business_id) REFERENCES public.customers(id, business_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_appointments_business_start ON public.appointments(business_id, start_at);
CREATE INDEX IF NOT EXISTS idx_appointments_customer_id ON public.appointments(customer_id);
CREATE INDEX IF NOT EXISTS idx_appointments_status ON public.appointments(business_id, status);

-- Enable Row Level Security
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_working_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;

-- Profiles RLS
CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT USING (auth.uid() = id);
CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- Businesses RLS
CREATE POLICY "businesses_owner_all" ON public.businesses
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "businesses_public_read_active" ON public.businesses
  FOR SELECT USING (is_active = true);

-- Services RLS
CREATE POLICY "services_owner_all" ON public.services
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = services.business_id AND b.owner_id = auth.uid()
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = services.business_id AND b.owner_id = auth.uid()
    )
  );
CREATE POLICY "services_public_read_active" ON public.services
  FOR SELECT USING (
    is_active = true AND EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = services.business_id AND b.is_active = true
    )
  );

-- Customers RLS (strictly private to business owner)
CREATE POLICY "customers_owner_all" ON public.customers
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = customers.business_id AND b.owner_id = auth.uid()
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = customers.business_id AND b.owner_id = auth.uid()
    )
  );

-- Business Working Hours RLS
CREATE POLICY "business_working_hours_owner_all" ON public.business_working_hours
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = business_working_hours.business_id AND b.owner_id = auth.uid()
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = business_working_hours.business_id AND b.owner_id = auth.uid()
    )
  );
CREATE POLICY "business_working_hours_public_read" ON public.business_working_hours
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = business_working_hours.business_id AND b.is_active = true
    )
  );

-- Appointments RLS (strictly private to business owner)
CREATE POLICY "appointments_owner_all" ON public.appointments
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = appointments.business_id AND b.owner_id = auth.uid()
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = appointments.business_id AND b.owner_id = auth.uid()
    )
  );
