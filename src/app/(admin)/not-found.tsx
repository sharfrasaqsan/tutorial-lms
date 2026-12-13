import Link from "next/link";
import { EmptyState } from "@/components/ui";

export default function AdminNotFound() {
  return (
    <EmptyState
      title="Record not found"
      description="The requested student or class does not exist or may have been deleted."
      action={
        <Link
          href="/admin"
          className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-line bg-white px-4 py-2.5 text-sm font-medium text-ink hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Back to Dashboard
        </Link>
      }
    />
  );
}
