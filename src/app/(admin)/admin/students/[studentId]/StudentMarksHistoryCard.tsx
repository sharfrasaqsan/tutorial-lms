"use client";

import { useState } from "react";
import { Badge, Card, paginateItems, Pagination } from "@/components/ui";
import type { StudentCombinedMarkRow } from "@/lib/admin/marks-queries";

const STUDENT_MARKS_PAGE_SIZE = 15;

export function StudentMarksHistoryCard({
  marks,
}: {
  marks: StudentCombinedMarkRow[];
}) {
  const [page, setPage] = useState(1);
  const pagedMarks = paginateItems(marks, page, STUDENT_MARKS_PAGE_SIZE);

  return (
    <Card className="overflow-hidden p-0">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
        <div>
          <h2 className="text-lg font-semibold text-ink">
            Marks &amp; exam results ({marks.length})
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            All online MCQ attempts and paper-exam marks recorded for this
            student.
          </p>
        </div>
      </div>

      {marks.length === 0 ? (
        <div className="px-5 py-6 text-sm text-muted sm:px-6">
          No online exam attempts or paper-exam marks recorded for this student
          yet.
        </div>
      ) : (
        <>
          {/* Desktop / Tablet Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-bg text-xs font-semibold uppercase tracking-wider text-muted">
                  <th className="px-6 py-3">Type</th>
                  <th className="px-6 py-3">Exam</th>
                  <th className="px-6 py-3">Class</th>
                  <th className="px-6 py-3">Date</th>
                  <th className="px-6 py-3 text-right">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {pagedMarks.map((row) => (
                  <tr key={row.id} className="hover:bg-bg/60">
                    <td className="whitespace-nowrap px-6 py-3.5">
                      <Badge
                        variant={row.type === "Online" ? "teal" : "neutral"}
                      >
                        {row.type}
                      </Badge>
                    </td>
                    <td className="px-6 py-3.5 font-medium text-ink">
                      {row.title}
                    </td>
                    <td className="px-6 py-3.5 text-muted">
                      {row.className} ({row.academicYear})
                    </td>
                    <td className="whitespace-nowrap px-6 py-3.5 text-muted">
                      {row.dateLabel}
                    </td>
                    <td className="whitespace-nowrap px-6 py-3.5 text-right">
                      <span className="font-display font-semibold text-ink">
                        {row.scoreLabel}
                      </span>
                      <span className="ml-2 text-xs text-muted">
                        ({row.detailLabel})
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Phone Stacked List */}
          <ul className="divide-y divide-line md:hidden">
            {pagedMarks.map((row) => (
              <li key={row.id} className="flex items-start justify-between gap-3 p-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={row.type === "Online" ? "teal" : "neutral"}>
                      {row.type}
                    </Badge>
                    <span className="text-xs text-muted">{row.dateLabel}</span>
                  </div>
                  <p className="mt-1 font-medium text-ink">{row.title}</p>
                  <p className="mt-0.5 text-xs text-muted">
                    {row.className} ({row.academicYear})
                  </p>
                </div>

                <div className="shrink-0 text-right">
                  <p className="font-display text-lg font-bold text-ink">
                    {row.scoreLabel}
                  </p>
                  <p className="text-xs text-muted">{row.detailLabel}</p>
                </div>
              </li>
            ))}
          </ul>

          <Pagination
            currentPage={page}
            totalItems={marks.length}
            pageSize={STUDENT_MARKS_PAGE_SIZE}
            onPageChange={setPage}
            itemLabel="results"
          />
        </>
      )}
    </Card>
  );
}
