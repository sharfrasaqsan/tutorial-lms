"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
      Sentry.captureException(error);
    }
  }, [error]);

  return (
    <html lang="en">
      <body className="flex min-h-dvh items-center justify-center bg-[#F2F4F7] px-4 py-12 font-sans text-[#0F1B2D]">
        <main className="w-full max-w-md rounded-[14px] border border-[#DDE1E8] bg-white p-6">
          <h1 className="text-xl font-semibold">Application error</h1>
          <p className="mt-2 text-sm text-[#566274]">
            {error.message || "A critical error occurred. Please try again."}
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-[#C23B1E] bg-[#C23B1E] px-4 py-2.5 text-sm font-medium text-white"
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
