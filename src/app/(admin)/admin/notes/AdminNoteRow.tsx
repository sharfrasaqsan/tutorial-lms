"use client";

import { useState, useTransition } from "react";
import { Button, Input, useToast } from "@/components/ui";
import {
  deleteNoteAction,
  getNoteSignedUrlAction,
  renameNoteAction,
} from "@/lib/notes/actions";

export interface AdminNoteItem {
  id: string;
  title: string;
  fileSizeLabel: string;
  uploadedDateLabel: string;
}

export function AdminNoteRow({ note }: { note: AdminNoteItem }) {
  const { showToast } = useToast();
  const [isEditing, setIsEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [title, setTitle] = useState(note.title);
  const [isOpening, setIsOpening] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  async function handleCopyLink() {
    const shareUrl = `${window.location.origin}/notes/${note.id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      showToast("Note link copied to clipboard.", "success");
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      showToast("Could not copy note link.", "error");
    }
  }

  async function handleOpenPdf() {
    setError(null);
    setIsOpening(true);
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
        setError(result.error ?? "Unable to open PDF.");
        return;
      }

      if (previewTab && !previewTab.closed) {
        previewTab.location.replace(result.signedUrl);
      } else {
        window.location.assign(result.signedUrl);
      }
    } finally {
      setIsOpening(false);
    }
  }

  function handleSaveRename(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    startTransition(async () => {
      const result = await renameNoteAction(note.id, title);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setIsEditing(false);
    });
  }

  function handleDelete() {
    setError(null);

    startTransition(async () => {
      const result = await deleteNoteAction(note.id);
      if (!result.ok) {
        setError(result.error);
        setConfirmDelete(false);
      }
    });
  }

  return (
    <li className="px-5 py-4 sm:px-6">
      {isEditing ? (
        <form
          onSubmit={handleSaveRename}
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          noValidate
        >
          <div className="min-w-0 flex-1">
            <Input
              label="Note title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={isPending}
              required
            />
          </div>
          <div className="flex items-center gap-2">
            <Button type="submit" variant="primary" isLoading={isPending}>
              Save
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={isPending}
              onClick={() => {
                setIsEditing(false);
                setTitle(note.title);
                setError(null);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="font-medium text-ink">{note.title}</p>
            <p className="mt-0.5 text-xs text-muted">
              PDF · {note.fileSizeLabel} · Uploaded {note.uploadedDateLabel}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              disabled={isPending || isOpening}
              onClick={handleCopyLink}
            >
              {copiedLink ? "Copied" : "Copy link"}
            </Button>
            <Button
              variant="secondary"
              isLoading={isOpening}
              disabled={isPending || isOpening}
              onClick={handleOpenPdf}
            >
              Open PDF
            </Button>
            <Button
              variant="secondary"
              disabled={isPending || isOpening}
              onClick={() => {
                setTitle(note.title);
                setError(null);
                setConfirmDelete(false);
                setIsEditing(true);
              }}
            >
              Rename
            </Button>

            {confirmDelete ? (
              <>
                <Button
                  variant="primary"
                  isLoading={isPending}
                  onClick={handleDelete}
                >
                  Confirm delete
                </Button>
                <Button
                  variant="secondary"
                  disabled={isPending}
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </Button>
              </>
            ) : (
              <Button
                variant="secondary"
                disabled={isPending || isOpening}
                onClick={() => {
                  setError(null);
                  setConfirmDelete(true);
                }}
              >
                Delete
              </Button>
            )}
          </div>
        </div>
      )}

      {error ? (
        <p role="alert" className="mt-2 text-sm font-medium text-accent">
          {error}
        </p>
      ) : null}
    </li>
  );
}
