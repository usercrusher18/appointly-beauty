import { notFound } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { PublicBookingFlow } from "@/components/PublicBookingFlow";
import type { Business, PublicStaffProfile, Service } from "@/types/database";

export default async function PublicBookingPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const supabase = await createServerSupabaseClient();

  const { data: business, error: businessError } = await supabase
    .from("businesses")
    .select("id, slug, name, description, logo_url, phone, address, timezone, currency, default_language, max_advance_days")
    .eq("slug", slug)
    .eq("is_active", true)
    .maybeSingle();

  if (businessError) {
    console.error("[PUBLIC BOOKING] Business lookup failed:", businessError.message);
    throw new Error("Booking page is temporarily unavailable.");
  }

  if (!business) notFound();

  const [
    { data: services, error: servicesError },
    { data: staff, error: staffError },
    { data: staffServices, error: staffServicesError },
  ] = await Promise.all([
    supabase
      .from("services")
      .select("id, business_id, name, description, duration_minutes, price_minor, is_active, display_order")
      .eq("business_id", business.id)
      .eq("is_active", true)
      .order("display_order", { ascending: true }),
    supabase
      .from("public_staff_profiles")
      .select("id, business_id, display_name, bio, avatar_url, display_order")
      .eq("business_id", business.id)
      .order("display_order", { ascending: true }),
    supabase
      .from("staff_services")
      .select("staff_id, service_id")
      .eq("business_id", business.id),
  ]);

  if (servicesError || staffError || staffServicesError) {
    console.error("[PUBLIC BOOKING] Booking data lookup failed:", {
      servicesError: servicesError?.message,
      staffError: staffError?.message,
      staffServicesError: staffServicesError?.message,
    });
    throw new Error("Booking information is temporarily unavailable.");
  }

  return (
    <PublicBookingFlow
      business={business as Business}
      services={(services || []) as Service[]}
      staff={(staff || []) as PublicStaffProfile[]}
      staffServices={(staffServices || []) as Array<{ staff_id: string; service_id: string }>}
    />
  );
}
