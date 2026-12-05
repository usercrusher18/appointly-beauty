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

  if (businessError || !business) {
    return (
      <pre style={{padding:20,whiteSpace:"pre-wrap"}}>
        {JSON.stringify({slug, businessFound:!!business, error:businessError?.message}, null, 2)}
      </pre>
    );
  }

  if (!business) {
    notFound();
  }

  const [{ data: services }, { data: staff }, { data: staffServices }] = await Promise.all([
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

  console.log("[PUBLIC BOOKING DATA]", { servicesCount: services?.length, staffCount: staff?.length, staffServicesCount: staffServices?.length });

  return (
    <>
      <pre style={{background:"#111",color:"#0f0",padding:12,fontSize:13}}>
        {JSON.stringify({
          servicesCount: services?.length ?? 0,
          staffCount: staff?.length ?? 0,
          staffServicesCount: staffServices?.length ?? 0
        }, null, 2)}
      </pre>
    <PublicBookingFlow
      business={business as Business}
      services={(services || []) as Service[]}
      staff={(staff || []) as PublicStaffProfile[]}
      staffServices={(staffServices || []) as Array<{ staff_id: string; service_id: string }>}
    />
    </>
  );
}
