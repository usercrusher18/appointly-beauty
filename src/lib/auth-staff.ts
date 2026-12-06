import "server-only";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export async function getAuthenticatedStaff() {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const admin = createAdminSupabaseClient();
  const { data: staff, error: staffError } = await admin.from("staff")
    .select("id, business_id, display_name, email, is_active")
    .eq("auth_user_id", user.id)
    .eq("is_active", true)
    .maybeSingle();
  if (staffError) throw new Error("STAFF_LOOKUP_FAILED");
  if (!staff) return null;

  const { data: business, error: businessError } = await admin.from("businesses")
    .select("id, name, timezone")
    .eq("id", staff.business_id)
    .eq("is_active", true)
    .maybeSingle();
  if (businessError) throw new Error("STAFF_BUSINESS_LOOKUP_FAILED");
  if (!business) return null;

  return { userId: user.id, staff, business };
}
