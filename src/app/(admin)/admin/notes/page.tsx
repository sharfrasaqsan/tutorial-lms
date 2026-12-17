import { Suspense } from "react";
import type { Metadata } from "next";
import { ListSkeleton, PageHeader } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { createClient } from "@/lib/supabase/server";
import { formatColomboDate } from "@/lib/utils/datetime";
import { formatFileSize } from "@/lib/utils/format";
import type { AdminNoteItem } from "./AdminNoteRow";
import {
  AdminNotesTabs,
  type AdminNotesTab,
} from "./AdminNotesTabs";
import type { NoteClassOption } from "./UploadNoteCard";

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

async function AdminNotesContent({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  await requireAdmin();
  const [{ tab }, supabase] = await Promise.all([searchParams, createClient()]);
  const initialTab: AdminNotesTab = tab === "upload" ? "upload" : "library";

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
    <AdminNotesTabs
      initialTab={initialTab}
      classes={classes}
      classGroups={classGroups}
      totalNotesCount={rawNotes.length}
    />
  );
}

export default function AdminNotesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Notes"
        description="Upload PDF notes per class, rename titles, or remove outdated files."
      />
      <Suspense fallback={<ListSkeleton rows={3} label="Loading notes" />}>
        <AdminNotesContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}
