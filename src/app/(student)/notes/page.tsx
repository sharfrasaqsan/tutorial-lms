import { Suspense } from "react";
import type { Metadata } from "next";
import { NavIcon } from "@/components/layout/NavIcons";
import {
  Card,
  EmptyState,
  ListSkeleton,
  PageHeader,
  Pagination,
} from "@/components/ui";
import { requireStudent } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { createClient } from "@/lib/supabase/server";
import { formatColomboDate } from "@/lib/utils/datetime";
import { formatFileSize } from "@/lib/utils/format";
import { parsePaginationParams } from "@/lib/utils/pagination";
import type { StudentNoteItem } from "./StudentNoteButton";
import { StudentNotesGroup } from "./StudentNotesGroup";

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

async function StudentNotesContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireStudent();
  const [resolvedParams, supabase] = await Promise.all([
    searchParams,
    createClient(),
  ]);
  const { page, pageSize, from, to } = parsePaginationParams(resolvedParams, 25);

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
      .select("id, class_id, title, file_size, created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(from, to),
  ]);

  if (classesRes.error || notesRes.error) {
    throw new Error("Failed to load class notes.");
  }

  const classes: StudentClassRow[] = classesRes.data ?? [];
  const rawNotes: StudentNoteRow[] = notesRes.data ?? [];
  const totalNotes = notesRes.count ?? rawNotes.length;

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

  if (totalNotes === 0 || groupsWithNotes.length === 0) {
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
        <StudentNotesGroup
          key={cls.id}
          classId={cls.id}
          className={cls.name}
          academicYear={cls.academic_year}
          notes={notes}
        />
      ))}

      {totalNotes > pageSize ? (
        <Card className="overflow-hidden p-0">
          <Pagination
            currentPage={page}
            totalItems={totalNotes}
            pageSize={pageSize}
            itemLabel="notes"
          />
        </Card>
      ) : null}
    </div>
  );
}

export default function StudentNotesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <>
      <PageHeader
        title="Notes"
        description="Tap any study note to open the PDF."
      />
      <Suspense fallback={<ListSkeleton rows={4} label="Loading class notes" />}>
        <StudentNotesContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}
