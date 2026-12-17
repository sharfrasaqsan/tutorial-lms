import { Suspense, type ReactNode } from "react";
import { RoleShell } from "@/components/layout/RoleShell";
import { STUDENT_NAV_ITEMS } from "@/components/layout/nav-items";
import { Spinner } from "@/components/ui";
import { requireStudent } from "@/lib/auth/session";

async function AuthenticatedStudentShell({
  children,
}: {
  children: ReactNode;
}) {
  const profile = await requireStudent({ allowMustChangePassword: true });

  return (
    <RoleShell
      items={STUDENT_NAV_ITEMS}
      fullName={profile.full_name}
      subtitle={profile.student_code ?? "Student"}
      navLabel="Student navigation"
      containerClassName="max-w-[960px]"
    >
      {children}
    </RoleShell>
  );
}

export default function StudentLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-bg text-teal">
          <Spinner size="md" label="Loading student portal" />
        </div>
      }
    >
      <AuthenticatedStudentShell>{children}</AuthenticatedStudentShell>
    </Suspense>
  );
}
