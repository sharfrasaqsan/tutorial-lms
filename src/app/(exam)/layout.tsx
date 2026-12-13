import { Suspense, type ReactNode } from "react";
import { Spinner } from "@/components/ui";
import { requireStudent } from "@/lib/auth/session";

async function AuthenticatedExamFrame({ children }: { children: ReactNode }) {
  await requireStudent();
  return <div className="min-h-dvh bg-bg text-ink">{children}</div>;
}

export default function LiveExamLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-bg text-teal">
          <Spinner size="md" label="Loading exam session" />
        </div>
      }
    >
      <AuthenticatedExamFrame>{children}</AuthenticatedExamFrame>
    </Suspense>
  );
}
