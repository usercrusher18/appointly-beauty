export type LanguageCode = "az" | "en";

export type BusinessCategory =
  | "beauty_salon"
  | "barbershop"
  | "nail_studio"
  | "makeup_studio"
  | "lash_brow_studio"
  | "clinic"
  | "fitness"
  | "restaurant"
  | "other";

export type AppointmentStatus =
  | "pending"
  | "confirmed"
  | "completed"
  | "cancelled"
  | "no_show";

export interface Business {
  id: string;
  owner_id: string;
  slug: string;
  name: string;
  category: BusinessCategory;
  description: string | null;
  logo_url: string | null;
  cover_image_url: string | null;
  brand_primary_color: string;
  booking_notice: string | null;
  cancellation_policy: string | null;
  booking_enabled: boolean;
  allow_customer_notes: boolean;
  email_reminders_enabled: boolean;
  reminder_hours_before: number;
  phone: string | null;
  email: string | null;
  address: string | null;
  timezone: string;
  currency: string;
  default_language: LanguageCode;
  slot_interval_minutes: number;
  booking_lead_time_minutes: number;
  max_advance_days: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Service {
  id: string;
  business_id: string;
  name: string;
  description: string | null;
  duration_minutes: number;
  price_minor: number;
  is_active: boolean;
  display_order: number;
  created_at: string;
  updated_at: string;
}

export interface Staff {
  id: string;
  business_id: string;
  full_name: string;
  display_name: string;
  phone: string | null;
  email: string | null;
  bio: string | null;
  avatar_url: string | null;
  is_active: boolean;
  display_order: number;
  auth_user_id?: string | null;
  created_at: string;
}

export interface PublicStaffProfile {
  id: string;
  business_id: string;
  display_name: string;
  bio: string | null;
  avatar_url: string | null;
  display_order: number;
}

export interface WorkingHours {
  id: string;
  business_id: string;
  staff_id?: string;
  weekday: number;
  is_open: boolean;
  open_time: string;
  close_time: string;
  break_start: string | null;
  break_end: string | null;
}

export interface Customer {
  id: string;
  business_id: string;
  full_name: string;
  phone: string;
  email: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface Appointment {
  id: string;
  business_id: string;
  service_id: string;
  customer_id: string;
  staff_id: string | null;
  start_at: string;
  end_at: string;
  status: AppointmentStatus;
  price_minor: number;
  notes: string | null;
  source: "dashboard" | "public_booking";
  created_at: string;
  updated_at: string;
}

export interface SubscriptionPlan {
  id: "free" | "pro";
  name_az: string;
  name_en: string;
  price_minor: number;
  currency: string;
  monthly_appointment_limit: number | null;
  max_staff_members: number | null;
  features: Record<string, boolean>;
}
