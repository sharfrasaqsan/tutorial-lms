import Link from "next/link";
import { Card } from "@/components/ui";

export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg px-4 py-12">
      <Card className="w-full max-w-md space-y-4 text-center">
        <p className="font-display text-xs font-semibold uppercase tracking-[0.14em] text-accent">
          Offline
        </p>
        <h1 className="font-heading text-2xl font-bold text-ink">
          No internet connection
        </h1>
        <p className="text-sm leading-relaxed text-muted">
          You appear to be offline. Reconnect to load your classes, notes,
          exams, or marks.
        </p>
        <div className="pt-2">
          <Link
            href="/home"
            className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] bg-accent px-5 py-2.5 text-sm font-semibold text-white hover:bg-accent/90"
          >
            Try again
          </Link>
        </div>
      </Card>
    </main>
  );
}
