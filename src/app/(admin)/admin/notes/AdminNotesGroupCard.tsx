"use client";

import { useState } from "react";
import { Badge, Card, paginateItems, Pagination } from "@/components/ui";
import { AdminNoteRow, type AdminNoteItem } from "./AdminNoteRow";

const ADMIN_NOTES_PAGE_SIZE = 10;

export function AdminNotesGroupCard({
  className,
  academicYear,
  notes,
}: {
  className: string;
  academicYear: number;
  notes: AdminNoteItem[];
}) {
  const [page, setPage] = useState(1);
  const pagedNotes = paginateItems(notes, page, ADMIN_NOTES_PAGE_SIZE);

  return (
    <Card className="overflow-hidden p-0">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-bg px-5 py-3.5 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-semibold text-ink">{className}</h2>
          <Badge variant="neutral">{academicYear}</Badge>
        </div>
        <span className="text-xs font-medium text-muted">
          {notes.length} {notes.length === 1 ? "note" : "notes"}
        </span>
      </div>

      <ul className="divide-y divide-line">
        {pagedNotes.map((note) => (
          <AdminNoteRow key={note.id} note={note} />
        ))}
      </ul>

      <Pagination
        currentPage={page}
        totalItems={notes.length}
        pageSize={ADMIN_NOTES_PAGE_SIZE}
        onPageChange={setPage}
        itemLabel="notes"
      />
    </Card>
  );
}
