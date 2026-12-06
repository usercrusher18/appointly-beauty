import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export async function GET() {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const admin = createAdminSupabaseClient();
  const [
    { data: business, error: businessError },
    { data: staff, error: staffError },
  ] = await Promise.all([
    admin.from("businesses").select("id").eq("owner_id", user.id).limit(1).maybeSingle(),
    admin.from("staff").select("id").eq("auth_user_id", user.id).eq("is_active", true).maybeSingle(),
  ]);
  if (businessError || staffError) {\n    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 503, headers: { "Cache-Control": "no-store" } });\n  }\n  return NextResponse.json({ destination: business ? "/dashboard" : staff ? "/staff-portal" : "/onboarding" }, { headers: { "Cache-Control": "no-store" } });
}
