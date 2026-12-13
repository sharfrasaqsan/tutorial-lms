"use client";

import { useState } from "react";
import { NavIcon } from "@/components/layout/NavIcons";
import { Spinner } from "@/components/ui";
import { getNoteSignedUrlAction } from "@/lib/notes/actions";

export interface StudentNoteItem {
  id: string;
  title: string;
  fileSizeLabel: string;
  uploadedDateLabel: string;
}

export function StudentNoteButton({ note }: { note: StudentNoteItem }) {
  const [isOpening, setIsOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleTap() {
    if (isOpening) return;
    setError(null);
    setIsOpening(true);

    // Open blank tab synchronously during user gesture so mobile browsers allow it
    const previewTab = window.open("", "_blank");
    if (previewTab) {
      previewTab.opener = null;
    }

    try {
      const result = await getNoteSignedUrlAction(note.id);
      if (!result.ok || !result.signedUrl) {
        if (previewTab && !previewTab.closed) {
          previewTab.close();
        }
        setError(result.error ?? "Could not open PDF.");
        return;
      }

      if (previewTab && !previewTab.closed) {
        previewTab.location.replace(result.signedUrl);
      } else {
        window.location.assign(result.signedUrl);
      }
    } catch {
      if (previewTab && !previewTab.closed) {
        previewTab.close();
      }
      setError("Could not open PDF. Check your connection and try again.");
    } finally {
      setIsOpening(false);
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        onClick={handleTap}
        disabled={isOpening}
        className="group flex min-h-[68px] w-full items-center justify-between gap-3.5 rounded-card border border-line bg-white p-4 text-left transition-colors hover:border-ink/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-wait disabled:opacity-75"
      >
        <div className="flex min-w-0 items-start gap-3">
          <span
            aria-hidden="true"
            className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-line bg-bg text-ink group-hover:border-accent group-hover:text-accent"
          >
            <NavIcon name="notes" />
          </span>

          <div className="min-w-0">
            <p className="font-medium text-ink group-hover:text-accent">
              {note.title}
            </p>
            <p className="mt-0.5 text-xs text-muted">
              PDF · {note.fileSizeLabel} · {note.uploadedDateLabel}
            </p>
          </div>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-accent">
          {isOpening ? (
            <>
              <Spinner size="sm" label="Opening PDF" />
              <span>Opening</span>
            </>
          ) : (
            <span>Open PDF</span>
          )}
        </span>
      </button>

      {error ? (
        <p role="alert" className="px-1 text-xs font-medium text-accent">
          {error}
        </p>
      ) : null}
    </div>
  );
}
