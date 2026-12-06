import { redirect } from "next/navigation";
import { getAuthenticatedStaff } from "@/lib/auth-staff";
import { StaffPortalInbox } from "@/components/StaffPortalInbox";

export default async function StaffPortalPage() {
  const ctx = await getAuthenticatedStaff();
  if (!ctx) redirect("/login");
  return <StaffPortalInbox staffName={ctx.staff.display_name} businessName={ctx.business.name} />;
}
