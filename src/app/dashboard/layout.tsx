import { getAdminAuth } from "@/lib/auth/admin";
import { redirect } from "next/navigation";
import { UnauthorizedView } from "@/components/dashboard/UnauthorizedView";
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

  // Trusted server-side authorization: verify administrator role
  if (!auth.isAdmin) {
    return <UnauthorizedView user={auth.user} reason={auth.reason} />;
  }

  return (
    <DashboardShell userEmail={auth.user.email} role={auth.role}>
      {children}
    </DashboardShell>
  );
}
