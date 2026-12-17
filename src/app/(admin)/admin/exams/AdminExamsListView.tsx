"use client";

import { Card, Pagination } from "@/components/ui";
import {
  ExamListRowCard,
  type AdminExamListItem,
} from "./ExamListRowCard";

export function AdminExamsListView({
  exams,
  totalExams,
  currentPage,
  pageSize,
}: {
  exams: AdminExamListItem[];
  totalExams: number;
  currentPage: number;
  pageSize: number;
}) {
  return (
    <div className="flex flex-col gap-3">
      {exams.map((exam) => (
        <ExamListRowCard key={exam.id} exam={exam} />
      ))}

      {totalExams > pageSize ? (
        <Card className="overflow-hidden p-0">
          <Pagination
            currentPage={currentPage}
            totalItems={totalExams}
            pageSize={pageSize}
            itemLabel="exams"
          />
        </Card>
      ) : null}
    </div>
  );
}
