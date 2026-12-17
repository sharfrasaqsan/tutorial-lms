"use client";

import { useState } from "react";
import { Card, paginateItems, Pagination } from "@/components/ui";
import {
  ExamListRowCard,
  type AdminExamListItem,
} from "./ExamListRowCard";

const ADMIN_EXAMS_PAGE_SIZE = 10;

export function AdminExamsListView({ exams }: { exams: AdminExamListItem[] }) {
  const [page, setPage] = useState(1);
  const pagedExams = paginateItems(exams, page, ADMIN_EXAMS_PAGE_SIZE);

  return (
    <div className="flex flex-col gap-3">
      {pagedExams.map((exam) => (
        <ExamListRowCard key={exam.id} exam={exam} />
      ))}

      {exams.length > ADMIN_EXAMS_PAGE_SIZE ? (
        <Card className="overflow-hidden p-0">
          <Pagination
            currentPage={page}
            totalItems={exams.length}
            pageSize={ADMIN_EXAMS_PAGE_SIZE}
            onPageChange={setPage}
            itemLabel="exams"
          />
        </Card>
      ) : null}
    </div>
  );
}
