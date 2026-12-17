"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { startExamAttemptAction } from "@/lib/student/exams-actions";

async function tryEnterFullscreen(): Promise<void> {
  if (typeof document === "undefined") return;
  const el = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  if (document.fullscreenElement) return;

  try {
    if (typeof el.requestFullscreen === "function") {
      await el.requestFullscreen();
    } else if (typeof el.webkitRequestFullscreen === "function") {
      await el.webkitRequestFullscreen();
    }
  } catch {
    // Some mobile browsers (e.g. iOS Safari) do not support Fullscreen API;
    // ExamRunner enforces visibility/focus/copy lockdown regardless.
  }
}

export function StartExamConfirmActions({ examId }: { examId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleStartNow() {
    setError(null);

    startTransition(async () => {
      await tryEnterFullscreen();
      const result = await startExamAttemptAction(examId);

      if (!result.ok || !result.attemptId) {
        setError(result.error ?? "Unable to start exam.");
        return;
      }

      if (result.redirectToResult) {
        router.replace(`/exams/${result.attemptId}/result`);
        return;
      }

      router.replace(`/exams/${result.attemptId}`);
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {error ? (
        <p role="alert" className="text-sm font-medium text-accent">
          {error}
        </p>
      ) : null}

      <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
        <Link
          href="/exams"
          className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-line bg-white px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Cancel
        </Link>

        <Button
          variant="primary"
          isLoading={isPending}
          onClick={handleStartNow}
        >
          Enter fullscreen &amp; start
        </Button>
      </div>
    </div>
  );
}
