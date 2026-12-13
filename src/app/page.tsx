import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Spinner } from "@/components/ui";
import { getCurrentProfile } from "@/lib/auth/session";

async function RootRedirect(): Promise<never> {
  const profile = await getCurrentProfile();

  if (!profile || !profile.is_active) {
    redirect("/login");
  }

  if (profile.role === "admin") {
    redirect("/admin");
  }

  redirect("/home");
}

export default function RootPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-bg text-teal">
          <Spinner size="md" label="Redirecting" />
        </div>
      }
    >
      <RootRedirect />
    </Suspense>
  );
}
