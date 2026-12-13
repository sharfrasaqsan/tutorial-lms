import Link from "next/link";
import { EmptyState } from "@/components/ui";

export default function StudentNotFound() {
  return (
    <EmptyState
      title="Page not found"
      description="The exam or page you requested could not be found."
      action={
        <Link
          href="/exams"
          className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-line bg-white px-4 py-2.5 text-sm font-medium text-ink hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Back to Exams
        </Link>
      }
    />
  );
}
