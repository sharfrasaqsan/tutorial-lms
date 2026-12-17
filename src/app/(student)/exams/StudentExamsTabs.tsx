"use client";

import { useState } from "react";
import Link from "next/link";
import { NavIcon } from "@/components/layout/NavIcons";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  paginateItems,
  Pagination,
} from "@/components/ui";
import type { StudentExamCardItem } from "@/lib/student/exams-queries";
import { cn } from "@/lib/utils/cn";

type ExamTabKey = "open" | "upcoming" | "past";
const STUDENT_EXAMS_PAGE_SIZE = 10;

function ExamActionControl({ item }: { item: StudentExamCardItem }) {
  switch (item.actionKind) {
    case "upcoming":
      return (
        <Button variant="secondary" disabled className="w-full">
          Opens {item.opensLabel}
        </Button>
      );

    case "start":
      return (
        <Link
          href={`/exams/start/${item.id}`}
          className="inline-flex min-h-[44px] w-full items-center justify-center rounded-[10px] border border-accent bg-accent px-4 py-2.5 text-sm font-medium text-white transition-colors hover:opacity-92 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Start exam
        </Link>
      );

    case "continue":
      return (
        <Link
          href={`/exams/${item.attemptId}`}
          className="inline-flex min-h-[44px] w-full items-center justify-center rounded-[10px] border border-accent bg-accent px-4 py-2.5 text-sm font-medium text-white transition-colors hover:opacity-92 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Continue
        </Link>
      );

    case "result":
      return (
        <Link
          href={`/exams/${item.attemptId}/result`}
          className="inline-flex min-h-[44px] w-full items-center justify-center rounded-[10px] border border-line bg-white px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          View result
        </Link>
      );

    case "missed":
      return (
        <Button variant="secondary" disabled className="w-full">
          Missed
        </Button>
      );
  }
}

export function StudentExamsTabs({
  openNow,
  upcoming,
  past,
}: {
  openNow: StudentExamCardItem[];
  upcoming: StudentExamCardItem[];
  past: StudentExamCardItem[];
}) {
  const defaultTab: ExamTabKey =
    openNow.length > 0 ? "open" : upcoming.length > 0 ? "upcoming" : "past";

  const [activeTab, setActiveTab] = useState<ExamTabKey>(defaultTab);
  const [page, setPage] = useState(1);

  const tabs: Array<{
    key: ExamTabKey;
    label: string;
    count: number;
    items: StudentExamCardItem[];
    emptyTitle: string;
    emptyDescription: string;
  }> = [
    {
      key: "open",
      label: "Open now",
      count: openNow.length,
      items: openNow,
      emptyTitle: "No exams open right now",
      emptyDescription:
        "Check Upcoming for scheduled exam times or Past for completed exams.",
    },
    {
      key: "upcoming",
      label: "Upcoming",
      count: upcoming.length,
      items: upcoming,
      emptyTitle: "No upcoming exams",
      emptyDescription:
        "New scheduled exams published by your teacher will appear here.",
    },
    {
      key: "past",
      label: "Past",
      count: past.length,
      items: past,
      emptyTitle: "No past exams yet",
      emptyDescription:
        "Closed exams and your submitted results will be listed here.",
    },
  ];

  const currentTab = tabs.find((t) => t.key === activeTab) ?? tabs[0];
  if (!currentTab) return null;
  const pagedItems = paginateItems(
    currentTab.items,
    page,
    STUDENT_EXAMS_PAGE_SIZE
  );

  return (
    <div className="flex flex-col gap-5">
      <div
        role="tablist"
        aria-label="Exam status tabs"
        className="grid grid-cols-3 gap-1.5 rounded-card border border-line bg-white p-1.5"
      >
        {tabs.map((tab) => {
          const active = tab.key === activeTab;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setActiveTab(tab.key);
                setPage(1);
              }}
              className={cn(
                "inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[10px] px-2.5 py-2 text-xs font-semibold transition-colors sm:text-sm",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                active
                  ? "bg-accent text-white"
                  : "text-muted hover:bg-bg hover:text-ink"
              )}
            >
              <span>{tab.label}</span>
              <span
                className={cn(
                  "inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-0.5 text-[11px]",
                  active ? "bg-white/20 text-white" : "bg-bg text-ink"
                )}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {currentTab.items.length === 0 ? (
        <EmptyState
          icon={<NavIcon name="exams" />}
          title={currentTab.emptyTitle}
          description={currentTab.emptyDescription}
        />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid gap-4 md:grid-cols-2">
            {pagedItems.map((exam) => (
            <Card
              key={exam.id}
              className="flex flex-col justify-between gap-5"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="neutral">
                    {exam.className} ({exam.academicYear})
                  </Badge>
                  {exam.actionKind === "continue" ? (
                    <Badge variant="accent">In progress</Badge>
                  ) : exam.actionKind === "result" ? (
                    <Badge variant="teal">Submitted</Badge>
                  ) : exam.actionKind === "missed" ? (
                    <Badge variant="muted">Missed</Badge>
                  ) : null}
                </div>

                <h2 className="mt-2.5 text-xl font-semibold text-ink">
                  {exam.title}
                </h2>

                <dl className="mt-3 space-y-1.5 text-sm text-muted">
                  <div className="flex justify-between gap-2">
                    <dt>Opens</dt>
                    <dd className="font-medium text-ink">{exam.opensLabel}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>Closes</dt>
                    <dd className="font-medium text-ink">{exam.closesLabel}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>Duration</dt>
                    <dd className="font-medium text-ink">
                      {exam.durationMinutes} min
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>Questions</dt>
                    <dd className="font-medium text-ink">
                      {exam.questionCount}
                    </dd>
                  </div>
                  {exam.scoreLabel ? (
                    <div className="flex justify-between gap-2 border-t border-line pt-1.5">
                      <dt>Result</dt>
                      <dd className="font-display font-semibold text-teal">
                        {exam.scoreLabel}
                      </dd>
                    </div>
                  ) : null}
                </dl>
              </div>

              <ExamActionControl item={exam} />
            </Card>
          ))}
          </div>
          {currentTab.items.length > STUDENT_EXAMS_PAGE_SIZE ? (
            <Card className="overflow-hidden p-0">
              <Pagination
                currentPage={page}
                totalItems={currentTab.items.length}
                pageSize={STUDENT_EXAMS_PAGE_SIZE}
                onPageChange={setPage}
                itemLabel="exams"
              />
            </Card>
          ) : null}
        </div>
      )}
    </div>
  );
}
