import { Suspense } from "react";
import type { Metadata } from "next";
import { NavIcon } from "@/components/layout/NavIcons";
import { Badge, Card, EmptyState, ListSkeleton, PageHeader } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { createClient } from "@/lib/supabase/server";
import { formatColomboDate } from "@/lib/utils/datetime";
import { formatFileSize } from "@/lib/utils/format";
import { AdminNoteRow, type AdminNoteItem } from "./AdminNoteRow";
import { UploadNoteCard, type NoteClassOption } from "./UploadNoteCard";

export const metadata: Metadata = {
  title: `Notes — ${COLLEGE_NAME}`,
};

interface RawNoteRow {
  id: string;
  class_id: string;
  title: string;
  file_size: number;
  created_at: string;
}

async function AdminNotesContent() {
  await requireAdmin();
  const supabase = await createClient();

  // Do not select file_path so storage paths are never sent to the browser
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
    throw new Error("Failed to load notes or classes.");
  }

  const classes: NoteClassOption[] = classesRes.data ?? [];
  const rawNotes: RawNoteRow[] = notesRes.data ?? [];

  const notesByClass = new Map<string, AdminNoteItem[]>();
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

  const classGroups = classes
    .map((cls) => ({
      cls,
      notes: notesByClass.get(cls.id) ?? [],
    }))
    .filter((group) => group.notes.length > 0);

  return (
    <div className="flex flex-col gap-6">
      <UploadNoteCard classes={classes} />

      {classGroups.length === 0 ? (
        <EmptyState
          icon={<NavIcon name="notes" />}
          title="No PDF notes uploaded yet"
          description="Uploaded PDF notes will appear here grouped by class."
        />
      ) : (
        <div className="flex flex-col gap-5">
          {classGroups.map(({ cls, notes }) => (
            <Card key={cls.id} className="overflow-hidden p-0">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-bg px-5 py-3.5 sm:px-6">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold text-ink">
                    {cls.name}
                  </h2>
                  <Badge variant="neutral">{cls.academic_year}</Badge>
                </div>
                <span className="text-xs font-medium text-muted">
                  {notes.length} {notes.length === 1 ? "note" : "notes"}
                </span>
              </div>

              <ul className="divide-y divide-line">
                {notes.map((note) => (
                  <AdminNoteRow key={note.id} note={note} />
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AdminNotesPage() {
  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Notes"
        description="Upload PDF notes per class, rename titles, or remove outdated files."
      />
      <Suspense fallback={<ListSkeleton rows={3} label="Loading notes" />}>
        <AdminNotesContent />
      </Suspense>
    </>
  );
}
