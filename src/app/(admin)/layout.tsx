import { Suspense, type ReactNode } from "react";
import { RoleShell } from "@/components/layout/RoleShell";
import {
  ADMIN_NAV_ITEMS,
  ASSISTANT_NAV_ITEMS,
} from "@/components/layout/nav-items";
import { Spinner } from "@/components/ui";
import { requireStaff } from "@/lib/auth/session";

async function AuthenticatedAdminShell({
  children,
}: {
  children: ReactNode;
}) {
  const profile = await requireStaff();
  const isAssistant = profile.role === "assistant";

  return (
    <RoleShell
      items={isAssistant ? ASSISTANT_NAV_ITEMS : ADMIN_NAV_ITEMS}
      fullName={profile.full_name}
      subtitle={isAssistant ? "Teacher Assistant" : "Administrator"}
      navLabel="Admin navigation"
      maxPrimaryMobileTabs={4}
      containerClassName="max-w-6xl"
    >
      {children}
    </RoleShell>
  );
}

export default function AdminLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-bg text-teal">
          <Spinner size="md" label="Loading admin workspace" />
        </div>
      }
    >
      <AuthenticatedAdminShell>{children}</AuthenticatedAdminShell>
    </Suspense>
  );
}
