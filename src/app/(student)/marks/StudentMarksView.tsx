"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { NavIcon } from "@/components/layout/NavIcons";
import {
  Badge,
  Card,
  EmptyState,
  paginateItems,
  Pagination,
} from "@/components/ui";
import type {
  StudentClassRef,
  StudentMarkListItem,
  StudentTrendComparisonItem,
} from "@/lib/student/dashboard-queries";
import { MarksProgressChart } from "./MarksProgressChart";

const STUDENT_MARKS_PAGE_SIZE = 15;

export function StudentMarksView({
  classes,
  marks,
  trendPoints = [],
}: {
  classes: StudentClassRef[];
  marks: StudentMarkListItem[];
  trendPoints?: StudentTrendComparisonItem[];
}) {
  const [selectedClassId, setSelectedClassId] = useState("all");
  const [page, setPage] = useState(1);
  const selectId = useId();

  const filteredMarks = useMemo(() => {
    if (selectedClassId === "all") return marks;
    return marks.filter((m) => m.classId === selectedClassId);
  }, [marks, selectedClassId]);

  const filteredTrend = useMemo(() => {
    if (selectedClassId === "all") return trendPoints;
    return trendPoints.filter((t) => t.classId === selectedClassId);
  }, [trendPoints, selectedClassId]);

  const pagedMarks = useMemo(
    () => paginateItems(filteredMarks, page, STUDENT_MARKS_PAGE_SIZE),
    [filteredMarks, page]
  );

  if (marks.length === 0) {
    return (
      <EmptyState
        icon={<NavIcon name="marks" />}
        title="No marks recorded yet"
        description="Your completed online MCQ exam scores and paper-exam marks will appear here."
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {classes.length > 0 ? (
        <Card className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="w-full sm:max-w-xs">
            <label
              htmlFor={selectId}
              className="mb-1.5 block text-sm font-medium text-ink"
            >
              Filter by class
            </label>
            <select
              id={selectId}
              value={selectedClassId}
              onChange={(e) => {
                setSelectedClassId(e.target.value);
                setPage(1);
              }}
              className="min-h-[44px] w-full rounded-[10px] border border-line bg-white px-3.5 py-2.5 text-base text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
            >
              <option value="all">All classes ({marks.length})</option>
              {classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name} ({cls.academicYear})
                </option>
              ))}
            </select>
          </div>

          <p className="text-sm text-muted">
            Showing {filteredMarks.length}{" "}
            {filteredMarks.length === 1 ? "result" : "results"}
          </p>
        </Card>
      ) : null}

      <MarksProgressChart marks={filteredMarks} trendPoints={filteredTrend} />

      {filteredMarks.length === 0 ? (
        <EmptyState
          icon={<NavIcon name="marks" />}
          title="No marks for this class yet"
          description="Select All classes above to view your other results."
          action={
            <button
              type="button"
              onClick={() => {
                setSelectedClassId("all");
                setPage(1);
              }}
              className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-line bg-white px-4 py-2 text-sm font-medium text-ink hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Show all classes
            </button>
          }
        />
      ) : (
        <Card className="overflow-hidden p-0">
          <ul className="divide-y divide-line">
            {pagedMarks.map((item) => {
              const content = (
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={item.type === "Online" ? "teal" : "neutral"}
                      >
                        {item.type}
                      </Badge>
                      <span className="text-xs text-muted">
                        {item.dateLabel}
                      </span>
                    </div>
                    <p className="mt-1.5 font-medium text-ink">{item.title}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      {item.className} ({item.academicYear})
                    </p>
                  </div>

                  <div className="shrink-0 text-right">
                    {item.isAbsent ? (
                      <p className="font-display text-lg font-bold text-muted">
                        Absent
                      </p>
                    ) : (
                      <p className="font-display text-2xl font-bold text-ink">
                        {item.percentageLabel}
                        <span className="text-sm font-semibold text-muted">
                          {" "}
                          / 100
                        </span>
                      </p>
                    )}
                    <p className="mt-0.5 text-xs text-muted">
                      {item.type === "Online"
                        ? `${item.detailLabel} · View result`
                        : item.detailLabel}
                    </p>
                  </div>
                </div>
              );

              return (
                <li key={item.id}>
                  {item.type === "Online" && item.attemptId ? (
                    <Link
                      href={`/exams/${item.attemptId}/result`}
                      className="block px-5 py-4 transition-colors hover:bg-bg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:px-6"
                    >
                      {content}
                    </Link>
                  ) : (
                    <div className="px-5 py-4 sm:px-6">{content}</div>
                  )}
                </li>
              );
            })}
          </ul>
          <Pagination
            currentPage={page}
            totalItems={filteredMarks.length}
            pageSize={STUDENT_MARKS_PAGE_SIZE}
            onPageChange={setPage}
            itemLabel="results"
          />
        </Card>
      )}
    </div>
  );
}
