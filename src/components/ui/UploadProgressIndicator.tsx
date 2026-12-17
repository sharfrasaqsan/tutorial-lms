"use client";

import { cn } from "@/lib/utils/cn";

export interface UploadProgressIndicatorProps {
  label: string;
  detail?: string | null;
  className?: string;
}

export function UploadProgressIndicator({
  label,
  detail,
  className,
}: UploadProgressIndicatorProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex flex-col gap-3 rounded-[10px] border border-accent/30 bg-bg p-4",
        className
      )}
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent/10 text-accent"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="animate-upload-arrow h-5 w-5"
          >
            <path d="M12 16V4" />
            <path d="m7 9 5-5 5 5" />
            <path d="M4 20h16" />
          </svg>
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">{label}</p>
          {detail ? (
            <p className="truncate text-xs text-muted">{detail}</p>
          ) : null}
        </div>
      </div>

      <div
        aria-hidden="true"
        className="h-1.5 w-full overflow-hidden rounded-full bg-line"
      >
        <div className="animate-upload-bar h-full w-1/3 rounded-full bg-accent" />
      </div>
    </div>
  );
}
