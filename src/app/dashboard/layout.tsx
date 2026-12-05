import { redirect } from "next/navigation";
import { getAuthenticatedBusiness } from "@/lib/auth-business";
import { DashboardShell } from "@/components/DashboardShell";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await getAuthenticatedBusiness();
  if (!ctx) {
    redirect("/onboarding");
  }

  return <DashboardShell business={ctx.business}>{children}</DashboardShell>;
}
