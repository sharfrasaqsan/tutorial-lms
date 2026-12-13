"use client";

import { Button, Card } from "@/components/ui";

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Card className="mx-auto max-w-lg">
      <h2 className="text-lg font-semibold text-ink">Unable to load page</h2>
      <p className="mt-1.5 text-sm text-muted">
        {error.message || "Something went wrong while loading this admin screen."}
      </p>
      <div className="mt-4">
        <Button variant="primary" onClick={reset}>
          Try again
        </Button>
      </div>
    </Card>
  );
}
