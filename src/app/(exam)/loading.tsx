import { Spinner } from "@/components/ui";

export default function LiveExamLoading() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg text-teal">
      <div className="flex items-center gap-3">
        <Spinner size="md" label="Loading exam questions" />
        <span className="text-sm font-medium text-muted">
          Loading exam...
        </span>
      </div>
    </div>
  );
}
