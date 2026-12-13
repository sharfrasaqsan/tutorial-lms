import { Suspense } from "react";
import type { Metadata } from "next";
import { NavIcon } from "@/components/layout/NavIcons";
import { Badge, EmptyState, ListSkeleton, PageHeader } from "@/components/ui";
import { requireStudent } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { createClient } from "@/lib/supabase/server";
import { formatColomboDate } from "@/lib/utils/datetime";
import { formatFileSize } from "@/lib/utils/format";
import {
  StudentNoteButton,
  type StudentNoteItem,
} from "./StudentNoteButton";

export const metadata: Metadata = {
  title: `Notes — ${COLLEGE_NAME}`,
};

interface StudentClassRow {
  id: string;
  name: string;
  academic_year: number;
}

interface StudentNoteRow {
  id: string;
  class_id: string;
  title: string;
  file_size: number;
  created_at: string;
}

async function StudentNotesContent() {
  await requireStudent();
  const supabase = await createClient();

  // RLS limits both queries to classes the student is enrolled in.
  // file_path is intentionally excluded so storage paths never reach the client.
  const [classesRes, notesRes] = await Promise.all([
    supabase
      .from("classes")
      .select("id, name, academic_year")
      .order("academic_year", { ascending: false })
      .order("name", { ascending: true }),
    supabase
      .from("notes")
      .select("id, class_id, title, file_size, created_at")
      .order("created_at", { ascending: false }),
  ]);

  if (classesRes.error || notesRes.error) {
    throw new Error("Failed to load class notes.");
  }

  const classes: StudentClassRow[] = classesRes.data ?? [];
  const rawNotes: StudentNoteRow[] = notesRes.data ?? [];

  if (classes.length === 0) {
    return (
      <EmptyState
        icon={<NavIcon name="notes" />}
        title="Not enrolled in any classes yet"
        description="Once your teacher enrolls you in a class, PDF study notes for that class will appear here."
      />
    );
  }

  const notesByClass = new Map<string, StudentNoteItem[]>();
  for (const row of rawNotes) {
    const list = notesByClass.get(row.class_id) ?? [];
    list.push({
      id: row.id,
      title: row.title,
      fileSizeLabel: formatFileSize(row.file_size),
      uploadedDateLabel: formatColomboDate(row.created_at),
    });
    notesByClass.set(row.class_id, list);
  }

  const groupsWithNotes = classes
    .map((cls) => ({
      cls,
      notes: notesByClass.get(cls.id) ?? [],
    }))
    .filter((group) => group.notes.length > 0);

  if (groupsWithNotes.length === 0) {
    return (
      <EmptyState
        icon={<NavIcon name="notes" />}
        title="No class notes yet"
        description="Your teacher has not uploaded any PDF notes for your enrolled classes yet."
      />
    );
  }

  return (
    <div className="flex flex-col gap-7">
      {groupsWithNotes.map(({ cls, notes }) => (
        <section key={cls.id} aria-labelledby={`class-heading-${cls.id}`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id={`class-heading-${cls.id}`}
                className="text-lg font-semibold text-ink"
              >
                {cls.name}
              </h2>
              <Badge variant="neutral">{cls.academic_year}</Badge>
            </div>
            <span className="text-xs font-medium text-muted">
              {notes.length} {notes.length === 1 ? "PDF" : "PDFs"}
            </span>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {notes.map((note) => (
              <StudentNoteButton key={note.id} note={note} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export default function StudentNotesPage() {
  return (
    <>
      <PageHeader
        title="Notes"
        description="Tap any study note to open the PDF."
      />
      <Suspense fallback={<ListSkeleton rows={4} label="Loading class notes" />}>
        <StudentNotesContent />
      </Suspense>
    </>
  );
}
