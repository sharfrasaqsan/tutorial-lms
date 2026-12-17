import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, PageHeader, Spinner } from "@/components/ui";
import { requireStudent } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { createClient } from "@/lib/supabase/server";
import { formatColomboDate } from "@/lib/utils/datetime";
import { formatFileSize } from "@/lib/utils/format";
import { isValidUuid } from "@/lib/utils/uuid";
import { StudentNoteButton } from "../StudentNoteButton";

export const metadata: Metadata = {
  title: `Note — ${COLLEGE_NAME}`,
};

interface NoteDetailRow {
  id: string;
  title: string;
  file_size: number;
  created_at: string;
  classes: {
    name: string;
    academic_year: number;
  } | null;
}

async function StudentNoteDetailContent({
  params,
}: {
  params: Promise<{ noteId: string }>;
}) {
  await requireStudent();
  const { noteId } = await params;

  if (!isValidUuid(noteId)) {
    notFound();
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notes")
    .select("id, title, file_size, created_at, classes(name, academic_year)")
    .eq("id", noteId)
    .maybeSingle();

  if (error) {
    throw new Error("Failed to load note details.");
  }

  const note = data as unknown as NoteDetailRow | null;

  if (!note) {
    return (
      <div className="flex flex-col gap-5">
        <Link
          href="/notes"
          className="inline-flex min-h-[44px] items-center text-sm font-medium text-muted hover:text-ink"
        >
          &larr; Back to Notes
        </Link>
        <Card>
          <h1 className="text-xl font-semibold text-ink">Note unavailable</h1>
          <p className="mt-2 text-sm text-muted">
            This note could not be found, or you are not enrolled in the class
            it belongs to.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <Link
        href="/notes"
        className="inline-flex min-h-[44px] items-center text-sm font-medium text-muted hover:text-ink"
      >
        &larr; All Notes
      </Link>

      <PageHeader
        className="mb-0"
        eyebrow={
          note.classes
            ? `${note.classes.name} (${note.classes.academic_year})`
            : "Study Note"
        }
        title={note.title}
        actions={<Badge variant="teal">PDF</Badge>}
      />

      <Card className="flex flex-col gap-4">
        <p className="text-sm text-muted">
          Tap below to open the PDF in a secure viewer. The link expires
          automatically after 5 minutes.
        </p>

        <StudentNoteButton
          note={{
            id: note.id,
            title: note.title,
            fileSizeLabel: formatFileSize(note.file_size),
            uploadedDateLabel: formatColomboDate(note.created_at),
          }}
        />
      </Card>
    </div>
  );
}

export default function StudentNoteDetailPage({
  params,
}: {
  params: Promise<{ noteId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[40vh] items-center justify-center text-teal">
          <Spinner size="md" label="Loading note" />
        </div>
      }
    >
      <StudentNoteDetailContent params={params} />
    </Suspense>
  );
}
