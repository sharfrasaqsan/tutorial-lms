"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ListSkeleton } from "@/components/ui";
import type {
  ExamOptionSummary,
  OnlineExamStudentRow,
  OnlineExamSummaryStats,
  PaperClassWithStudents,
  PaperExamGroup,
} from "@/lib/admin/marks-queries";
import { cn } from "@/lib/utils/cn";
import { OnlineResultsSection } from "./OnlineResultsSection";
import { PaperMarksSection } from "./PaperMarksSection";

export function AdminMarksWorkspace({
  activeTab,
  exams,
  selectedExam,
  onlineRows,
  onlineStats,
  classesWithStudents,
  paperGroups,
  paperTotalCount,
  paperPage,
  paperPageSize,
  defaultDate,
}: {
  activeTab: "online" | "paper";
  exams: ExamOptionSummary[];
  selectedExam: ExamOptionSummary | null;
  onlineRows: OnlineExamStudentRow[];
  onlineStats: OnlineExamSummaryStats | null;
  classesWithStudents: PaperClassWithStudents[];
  paperGroups: PaperExamGroup[];
  paperTotalCount: number;
  paperPage: number;
  paperPageSize: number;
  defaultDate: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [pendingTab, setPendingTab] = useState<"online" | "paper" | null>(null);
  const displayTab = isPending && pendingTab ? pendingTab : activeTab;

  function switchTab(nextTab: "online" | "paper") {
    if (nextTab === displayTab) return;
    setPendingTab(nextTab);
    startTransition(() => {
      if (nextTab === "online" && selectedExam) {
        router.push(
          `/admin/marks?tab=online&examId=${encodeURIComponent(selectedExam.id)}`
        );
        return;
      }
      router.push(`/admin/marks?tab=${nextTab}`);
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <div
        role="tablist"
        aria-label="Marks management mode"
        className="grid max-w-md grid-cols-2 gap-1.5 rounded-card border border-line bg-white p-1.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={displayTab === "online"}
          onClick={() => switchTab("online")}
          className={cn(
            "inline-flex min-h-[44px] items-center justify-center rounded-[10px] px-4 py-2 text-sm font-semibold transition-colors",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            displayTab === "online"
              ? "bg-accent text-white"
              : "text-muted hover:bg-bg hover:text-ink"
          )}
        >
          Online exam results
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={displayTab === "paper"}
          onClick={() => switchTab("paper")}
          className={cn(
            "inline-flex min-h-[44px] items-center justify-center rounded-[10px] px-4 py-2 text-sm font-semibold transition-colors",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            displayTab === "paper"
              ? "bg-accent text-white"
              : "text-muted hover:bg-bg hover:text-ink"
          )}
        >
          Paper exam marks
        </button>
      </div>

      {isPending ? (
        <ListSkeleton rows={4} label="Loading marks" />
      ) : activeTab === "online" ? (
        <OnlineResultsSection
          exams={exams}
          selectedExam={selectedExam}
          rows={onlineRows}
          stats={onlineStats}
        />
      ) : (
        <PaperMarksSection
          classesWithStudents={classesWithStudents}
          paperGroups={paperGroups}
          paperTotalCount={paperTotalCount}
          paperPage={paperPage}
          paperPageSize={paperPageSize}
          defaultDate={defaultDate}
        />
      )}
    </div>
  );
}
