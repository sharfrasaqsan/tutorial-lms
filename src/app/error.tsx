"use client";

import { Button, Card } from "@/components/ui";

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-lg items-center px-4 py-12">
      <Card className="w-full">
        <h1 className="text-xl font-semibold text-ink">Something went wrong</h1>
        <p className="mt-2 text-sm text-muted">
          {error.message || "An unexpected error occurred while loading this page."}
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
