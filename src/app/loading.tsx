import { Spinner } from "@/components/ui";

export default function RootLoading() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 text-teal">
      <div className="flex items-center gap-3">
        <Spinner size="md" label="Loading page" />
        <span className="text-sm font-medium text-muted">Loading...</span>
      </div>
    </div>
  );
}
