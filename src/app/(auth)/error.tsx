"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import { Button, Card } from "@/components/ui";

export default function AuthError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg px-4 py-12">
      <Card className="w-full max-w-md">
        <h1 className="text-xl font-semibold text-ink">Unable to load sign in</h1>
        <p className="mt-2 text-sm text-muted">
          {error.message || "Something went wrong. Please try again."}
        </p>
        <div className="mt-5">
          <Button variant="primary" onClick={reset}>
            Try again
          </Button>
        </div>
      </Card>
    </main>
  );
}
