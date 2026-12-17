"use client";

import { useState } from "react";
import { NavIcon } from "@/components/layout/NavIcons";
import { Button, EmptyState } from "@/components/ui";
import { cn } from "@/lib/utils/cn";
import { AdminExamsListView } from "./AdminExamsListView";
import { CreateExamCard, type ExamClassOption } from "./CreateExamCard";
import type { AdminExamListItem } from "./ExamListRowCard";

export type AdminExamsTab = "list" | "create";

export function AdminExamsTabs({
  initialTab,
  classes,
  exams,
  totalExams,
  currentPage,
  pageSize,
  defaultOpensLocal,
  defaultClosesLocal,
}: {
  initialTab: AdminExamsTab;
  classes: ExamClassOption[];
  exams: AdminExamListItem[];
  totalExams: number;
  currentPage: number;
  pageSize: number;
  defaultOpensLocal: string;
  defaultClosesLocal: string;
}) {
  const [activeTab, setActiveTab] = useState<AdminExamsTab>(initialTab);

  function handleTabChange(nextTab: AdminExamsTab) {
    setActiveTab(nextTab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", nextTab);
      window.history.replaceState(null, "", url.toString());
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div
        role="tablist"
        aria-label="Exams management sections"
        className="grid grid-cols-2 gap-1.5 rounded-card border border-line bg-white p-1.5 sm:max-w-md"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "list"}
          onClick={() => handleTabChange("list")}
          className={cn(
            "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            activeTab === "list"
              ? "bg-accent text-white"
              : "text-muted hover:bg-bg hover:text-ink"
          )}
        >
          <span>All exams</span>
          <span
            className={cn(
              "inline-flex min-w-[24px] items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-semibold",
              activeTab === "list" ? "bg-white/20 text-white" : "bg-bg text-ink"
            )}
          >
            {totalExams}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "create"}
          onClick={() => handleTabChange("create")}
          className={cn(
            "inline-flex min-h-[44px] items-center justify-center rounded-[10px] px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            activeTab === "create"
              ? "bg-accent text-white"
              : "text-muted hover:bg-bg hover:text-ink"
          )}
        >
          Create exam
        </button>
      </div>

      {activeTab === "list" ? (
        <div role="tabpanel" aria-label="All exams">
          {totalExams === 0 ? (
            <EmptyState
              icon={<NavIcon name="exams" />}
              title="No exams created yet"
              description="Create a draft exam, add or bulk-upload MCQ questions, and publish when ready."
              action={
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => handleTabChange("create")}
                >
                  Create first exam
                </Button>
              }
            />
          ) : (
            <AdminExamsListView
              exams={exams}
              totalExams={totalExams}
              currentPage={currentPage}
              pageSize={pageSize}
            />
          )}
        </div>
      ) : null}

      {activeTab === "create" ? (
        <div role="tabpanel" aria-label="Create exam">
          <CreateExamCard
            classes={classes}
            defaultOpensLocal={defaultOpensLocal}
            defaultClosesLocal={defaultClosesLocal}
          />
        </div>
      ) : null}
    </div>
  );
}
