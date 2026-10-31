import { getAdminAuth } from "@/lib/auth/admin";
import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/dashboard/DashboardShell";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const auth = await getAdminAuth();

  // If unauthenticated, redirect to login page
  if (!auth.user) {
    redirect("/login");
  }

  return (
    <DashboardShell userEmail={auth.user.email} role={auth.role}>
      {children}
    </DashboardShell>
  );
}
