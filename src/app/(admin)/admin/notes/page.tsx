import { Suspense } from "react";
import type { Metadata } from "next";
import { ListSkeleton, PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { createClient } from "@/lib/supabase/server";
import { formatColomboDate } from "@/lib/utils/datetime";
import { formatFileSize } from "@/lib/utils/format";
import { parsePaginationParams } from "@/lib/utils/pagination";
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
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireStaff();
  const [resolvedParams, supabase] = await Promise.all([
    searchParams,
    createClient(),
  ]);
  const rawTab = Array.isArray(resolvedParams.tab)
    ? resolvedParams.tab[0]
    : resolvedParams.tab;
  const initialTab: AdminNotesTab = rawTab === "upload" ? "upload" : "library";
  const { page, pageSize, from, to } = parsePaginationParams(resolvedParams, 25);

  // Do not select file_path so storage paths are never sent to the browser
  const [classesRes, notesRes] = await Promise.all([
    supabase
      .from("classes")
      .select("id, name, academic_year, is_archived")
      .order("academic_year", { ascending: false })
      .order("name", { ascending: true }),
    supabase
      .from("notes")
      .select("id, class_id, title, file_size, created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(from, to),
  ]);

  if (classesRes.error || notesRes.error) {
    throw new Error("Failed to load notes or classes.");
  }

  const allClasses = (classesRes.data ?? []) as Array<
    NoteClassOption & { is_archived: boolean }
  >;
  const activeClasses: NoteClassOption[] = allClasses
    .filter((c) => !c.is_archived)
    .map(({ id, name, academic_year }) => ({ id, name, academic_year }));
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

  const classGroups = allClasses
    .map((cls) => ({
      cls: { id: cls.id, name: cls.name, academic_year: cls.academic_year },
      notes: notesByClass.get(cls.id) ?? [],
    }))
    .filter((group) => group.notes.length > 0);

  const totalNotesCount = notesRes.count ?? rawNotes.length;

  return (
    <AdminNotesTabs
      initialTab={initialTab}
      classes={activeClasses}
      classGroups={classGroups}
      totalNotesCount={totalNotesCount}
      currentPage={page}
      pageSize={pageSize}
    />
  );
}

export default function AdminNotesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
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
