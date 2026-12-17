"use client";

import {
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import {
  Button,
  Card,
  Input,
  UploadProgressIndicator,
  useToast,
} from "@/components/ui";
import {
  uploadNoteAction,
  type NoteActionResult,
} from "@/lib/notes/actions";
import { formatFileSize } from "@/lib/utils/format";

const MAX_BYTES = 10 * 1024 * 1024;

export interface NoteClassOption {
  id: string;
  name: string;
  academic_year: number;
}

const initialState: NoteActionResult = {
  ok: false,
  error: null,
};

const emptySubscribe = () => () => {};

export function UploadNoteCard({ classes }: { classes: NoteClassOption[] }) {
  const { showToast } = useToast();
  const origin = useSyncExternalStore(
    emptySubscribe,
    () => window.location.origin,
    () => ""
  );
  const [state, formAction, isPending] = useActionState(
    uploadNoteAction,
    initialState
  );
  const [clientError, setClientError] = useState<string | null>(null);
  const [selectedFileInfo, setSelectedFileInfo] = useState<string | null>(null);
  const [copiedUploadedLink, setCopiedUploadedLink] = useState(false);
  const [title, setTitle] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const classSelectId = useId();
  const fileInputId = useId();

  useEffect(() => {
    if (state.ok) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTitle("");
      setSelectedFileInfo(null);
      setClientError(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }, [state]);

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    setClientError(null);
    const file = event.target.files?.[0];
    if (!file) {
      setSelectedFileInfo(null);
      return;
    }

    const isPdf =
      file.type === "application/pdf" ||
      file.name.toLowerCase().endsWith(".pdf");

    if (!isPdf) {
      setClientError("Only PDF files (.pdf) are accepted.");
      setSelectedFileInfo(null);
      event.target.value = "";
      return;
    }

    if (file.size > MAX_BYTES) {
      setClientError(
        `PDF file cannot exceed 10 MB (selected file is ${formatFileSize(file.size)}).`
      );
      setSelectedFileInfo(null);
      event.target.value = "";
      return;
    }

    setSelectedFileInfo(`${file.name} (${formatFileSize(file.size)})`);
  }

  if (classes.length === 0) {
    return (
      <Card>
        <h2 className="text-lg font-semibold text-ink">Upload PDF note</h2>
        <p className="mt-1.5 text-sm text-muted">
          Create a class first in{" "}
          <Link
            href="/admin/classes"
            className="font-medium text-accent hover:underline"
          >
            Classes
          </Link>{" "}
          before uploading study notes.
        </p>
      </Card>
    );
  }

  const displayError = clientError ?? state.error;
  const uploadedShareUrl =
    state.ok && state.noteId ? `${origin}/notes/${state.noteId}` : null;

  async function handleCopyUploadedLink() {
    if (!state.noteId) return;
    const shareUrl = `${window.location.origin}/notes/${state.noteId}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedUploadedLink(true);
      showToast("Note link copied to clipboard.", "success");
      window.setTimeout(() => setCopiedUploadedLink(false), 2500);
    } catch {
      showToast("Could not copy note link.", "error");
    }
  }

  return (
    <Card>
      <h2 className="text-lg font-semibold text-ink">Upload PDF note</h2>
      <p className="mt-1 text-sm text-muted">
        PDF only, maximum 10 MB. Stored privately and accessible only to
        students enrolled in the selected class.
      </p>

      <form
        action={formAction}
        onSubmit={(event) => {
          const file = fileInputRef.current?.files?.[0];
          if (!title.trim() || title.trim().length < 2) {
            event.preventDefault();
            setClientError("Title must be at least 2 characters.");
            return;
          }
          if (!file) {
            event.preventDefault();
            setClientError("Choose a PDF file to upload.");
            return;
          }
          if (file.size > MAX_BYTES) {
            event.preventDefault();
            setClientError("PDF file cannot exceed 10 MB.");
            return;
          }
          setClientError(null);
        }}
        className="mt-4 grid gap-4 md:grid-cols-2"
        noValidate
      >
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={classSelectId}
            className="text-sm font-medium text-ink"
          >
            Class
          </label>
          <select
            id={classSelectId}
            name="classId"
            disabled={isPending}
            defaultValue={classes[0]?.id}
            className="min-h-[44px] w-full rounded-[10px] border border-line bg-white px-3.5 py-2.5 text-base text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 disabled:bg-bg disabled:text-muted"
          >
            {classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name} ({cls.academic_year})
              </option>
            ))}
          </select>
        </div>

        <Input
          label="Note title"
          name="title"
          placeholder="Unit 03 — Mechanics Summary"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          disabled={isPending}
          required
        />

        <div className="flex flex-col gap-1.5 md:col-span-2">
          <label htmlFor={fileInputId} className="text-sm font-medium text-ink">
            PDF file (maximum 10 MB)
          </label>
          <input
            ref={fileInputRef}
            id={fileInputId}
            name="file"
            type="file"
            accept="application/pdf,.pdf"
            disabled={isPending}
            onChange={handleFileChange}
            className="min-h-[44px] w-full rounded-[10px] border border-line bg-white px-3.5 py-2 text-sm text-ink file:mr-3 file:rounded-md file:border file:border-line file:bg-bg file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-ink hover:file:bg-line/50 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
            required
          />
          {selectedFileInfo ? (
            <p className="text-xs text-muted">Selected: {selectedFileInfo}</p>
          ) : null}
        </div>

        {isPending ? (
          <div className="md:col-span-2">
            <UploadProgressIndicator
              label="Uploading PDF note..."
              detail={selectedFileInfo}
            />
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 md:col-span-2">
          <div>
            {displayError ? (
              <p role="alert" className="text-sm font-medium text-accent">
                {displayError}
              </p>
            ) : state.ok && state.message ? (
              <div className="flex flex-col gap-2">
                <p role="status" className="text-sm font-medium text-teal">
                  {state.message}
                </p>
                {uploadedShareUrl ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="rounded-md border border-line bg-bg px-2.5 py-1 text-xs text-ink">
                      {uploadedShareUrl}
                    </code>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={handleCopyUploadedLink}
                    >
                      {copiedUploadedLink ? "Copied" : "Copy link"}
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          <Button type="submit" variant="primary" isLoading={isPending}>
            Upload PDF
          </Button>
        </div>
      </form>
    </Card>
  );
}
