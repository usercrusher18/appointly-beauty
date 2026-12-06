import "server-only";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { Business } from "@/types/database";

export async function getAuthenticatedBusiness(): Promise<{
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>;
  userId: string;
  business: Business;
} | null> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: business, error: businessError } = await supabase
    .from("businesses")
    .select("*")
    .eq("owner_id", user.id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (businessError) throw new Error("BUSINESS_LOOKUP_FAILED");
  if (!business) return null;

  return {
    supabase,
    userId: user.id,
    business: business as Business,
  };
}
