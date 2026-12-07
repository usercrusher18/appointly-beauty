import { redirect } from "next/navigation";
import { getAuthenticatedBusiness } from "@/lib/auth-business";
import { getAuthenticatedStaff } from "@/lib/auth-staff";
import { DashboardShell } from "@/components/DashboardShell";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await getAuthenticatedBusiness();
  if (!ctx) {
    const staff = await getAuthenticatedStaff();
    if (staff) redirect("/staff-portal");
    redirect("/onboarding");
  }

  return <DashboardShell business={ctx.business}>{children}</DashboardShell>;
}
