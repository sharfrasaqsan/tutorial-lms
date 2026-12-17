"use client";

import * as Sentry from "@sentry/nextjs";
import Link from "next/link";
import { useEffect } from "react";
import { Button, Card } from "@/components/ui";

export default function LiveExamError({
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
    <main className="mx-auto flex min-h-dvh max-w-lg items-center px-4 py-12">
      <Card className="w-full">
        <h1 className="text-xl font-semibold text-ink">
          Unable to load exam screen
        </h1>
        <p className="mt-2 text-sm text-muted">
          {error.message ||
            "A temporary error occurred. Your saved answers and remaining time are preserved on the server."}
        </p>
        <div className="mt-5 flex flex-wrap gap-2.5">
          <Button variant="primary" onClick={reset}>
            Retry loading exam
          </Button>
          <Link
            href="/exams"
            className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-line bg-white px-4 py-2.5 text-sm font-medium text-ink hover:bg-bg"
          >
            Back to Exams
          </Link>
        </div>
      </Card>
    </main>
  );
}
