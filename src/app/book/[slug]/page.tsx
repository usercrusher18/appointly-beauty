import { notFound } from "next/navigation";
import Image from "next/image";
import { isNextImageOptimizableUrl } from "@/lib/images";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { PublicBookingFlow } from "@/components/PublicBookingFlow";
import type { PublicBookingBusiness, PublicBookingService, PublicBookingStaff } from "@/components/PublicBookingFlow";

export default async function PublicBookingPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  // Public business data is fetched server-side with the service role so anon
  // never needs direct SELECT access to the businesses table (which contains PII).
  const supabase = createAdminSupabaseClient();

  const { data: business, error: businessError } = await supabase
    .from("businesses")
    .select("id, slug, name, description, logo_url, cover_image_url, brand_primary_color, booking_notice, cancellation_policy, booking_enabled, allow_customer_notes, phone, address, timezone, currency, default_language, max_advance_days")
    .eq("slug", slug)
    .eq("is_active", true)
    .maybeSingle();

  if (businessError) {
    console.error("[PUBLIC BOOKING] Business lookup failed:", businessError.message);
    throw new Error("Booking page is temporarily unavailable.");
  }

  if (!business) notFound();

  if (!business.booking_enabled) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[var(--bg-page)] p-6">
        <section className="w-full max-w-lg rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
          {business.logo_url && <Image src={business.logo_url} alt="" width={64} height={64} unoptimized={!isNextImageOptimizableUrl(business.logo_url)} className="mx-auto mb-4 h-16 w-16 rounded-2xl object-cover" />}
          <h1 className="text-xl font-semibold">{business.name}</h1>
          <p className="mt-3 text-sm text-[var(--text-secondary)]">Onlayn rezervasiyalar müvəqqəti dayandırılıb. Please contact the salon directly.</p>
          {business.phone && <a className="mt-5 inline-flex rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-medium text-white" href={`tel:${business.phone}`}>{business.phone}</a>}
        </section>
      </main>
    );
  }

  const [
    { data: services, error: servicesError },
    { data: staff, error: staffError },
    { data: staffServices, error: staffServicesError },
  ] = await Promise.all([
    supabase
      .from("services")
      .select("id, name")
      .eq("business_id", business.id)
      .eq("is_active", true)
      .order("display_order", { ascending: true }),
    supabase
      .from("public_staff_profiles")
      .select("id, display_name, bio, avatar_url")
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
      business={{
        slug: business.slug,
        name: business.name,
        description: business.description,
        booking_notice: business.booking_notice,
        cancellation_policy: business.cancellation_policy,
        logo_url: business.logo_url,
        cover_image_url: business.cover_image_url,
        brand_primary_color: business.brand_primary_color,
        address: business.address,
        timezone: business.timezone,
        allow_customer_notes: business.allow_customer_notes,
      } satisfies PublicBookingBusiness}
      services={(services || []) as PublicBookingService[]}
      staff={(staff || []) as PublicBookingStaff[]}
      staffServices={(staffServices || []).map(({ staff_id, service_id }) => ({ staff_id, service_id }))}
    />
  );
}
