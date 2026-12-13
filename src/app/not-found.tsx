import Link from "next/link";
import { Card } from "@/components/ui";

export default function RootNotFound() {
  return (
    <main className="mx-auto flex min-h-[70vh] w-full max-w-md items-center px-4 py-12">
      <Card className="w-full text-center">
        <p className="font-display text-xs font-semibold uppercase tracking-[0.14em] text-accent">
          404
        </p>
        <h1 className="mt-2 text-2xl font-semibold text-ink">Page not found</h1>
        <p className="mt-2 text-sm text-muted">
          The page you requested does not exist or has been moved.
        </p>
        <div className="mt-5">
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-accent bg-accent px-4 py-2.5 text-sm font-medium text-white hover:opacity-92 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Go home
          </Link>
        </div>
      </Card>
    </main>
  );
}
