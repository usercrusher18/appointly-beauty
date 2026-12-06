import { redirect } from "next/navigation";
import { getAuthenticatedStaff } from "@/lib/auth-staff";
import { StaffPortalInbox } from "@/components/StaffPortalInbox";

export default async function StaffPortalPage() {
  const staff = await getAuthenticatedStaff();
  if (!staff) redirect("/dashboard");
  return <StaffPortalInbox />;
}
