import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export async function GET() {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const admin = createAdminSupabaseClient();
  const [{ data: business }, { data: staff }] = await Promise.all([
    admin.from("businesses").select("id").eq("owner_id", user.id).limit(1).maybeSingle(),
    admin.from("staff").select("id").eq("auth_user_id", user.id).eq("is_active", true).maybeSingle(),
  ]);
  return NextResponse.json({ destination: business ? "/dashboard" : staff ? "/staff-portal" : "/onboarding" });
}
