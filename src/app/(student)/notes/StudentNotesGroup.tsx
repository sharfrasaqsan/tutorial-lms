"use client";

import { useState } from "react";
import { Badge, Card, paginateItems, Pagination } from "@/components/ui";
import {
  StudentNoteButton,
  type StudentNoteItem,
} from "./StudentNoteButton";

const STUDENT_NOTES_PAGE_SIZE = 12;

export function StudentNotesGroup({
  classId,
  className,
  academicYear,
  notes,
}: {
  classId: string;
  className: string;
  academicYear: number;
  notes: StudentNoteItem[];
}) {
  const [page, setPage] = useState(1);
  const pagedNotes = paginateItems(notes, page, STUDENT_NOTES_PAGE_SIZE);

  return (
    <section aria-labelledby={`class-heading-${classId}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2
            id={`class-heading-${classId}`}
            className="text-lg font-semibold text-ink"
          >
            {className}
          </h2>
          <Badge variant="neutral">{academicYear}</Badge>
        </div>
        <span className="text-xs font-medium text-muted">
          {notes.length} {notes.length === 1 ? "PDF" : "PDFs"}
        </span>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {pagedNotes.map((note) => (
          <StudentNoteButton key={note.id} note={note} />
        ))}
      </div>

      {notes.length > STUDENT_NOTES_PAGE_SIZE ? (
        <Card className="mt-3 overflow-hidden p-0">
          <Pagination
            currentPage={page}
            totalItems={notes.length}
            pageSize={STUDENT_NOTES_PAGE_SIZE}
            onPageChange={setPage}
            itemLabel="notes"
          />
        </Card>
      ) : null}
    </section>
  );
}
