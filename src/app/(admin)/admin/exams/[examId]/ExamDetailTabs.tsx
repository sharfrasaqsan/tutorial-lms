"use client";

import { useState } from "react";
import { Card } from "@/components/ui";
import type { KeyCorrectionHistoryItem } from "@/lib/admin/exams-queries";
import { cn } from "@/lib/utils/cn";
import { BulkQuestionUploadCard } from "./BulkQuestionUploadCard";
import {
  ExamOverviewAndScheduleCard,
  type ExamOverviewAndScheduleProps,
} from "./ExamOverviewAndScheduleCard";
import {
  ExamQuestionsSection,
  type AdminExamQuestionItem,
} from "./ExamQuestionsSection";
import { KeyCorrectionsPanel } from "./KeyCorrectionsPanel";

export type ExamDetailTab = "overview" | "questions" | "upload";

export function ExamDetailTabs({
  initialTab,
  overviewProps,
  questions,
  submittedAttemptCount,
  keyCorrections,
}: {
  initialTab: ExamDetailTab;
  overviewProps: ExamOverviewAndScheduleProps;
  questions: AdminExamQuestionItem[];
  submittedAttemptCount: number;
  keyCorrections: KeyCorrectionHistoryItem[];
}) {
  const [activeTab, setActiveTab] = useState<ExamDetailTab>(initialTab);
  const { examId, attemptCount, lockState } = overviewProps;

  function handleTabChange(nextTab: ExamDetailTab) {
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
        aria-label="Exam management sections"
        className="grid grid-cols-1 gap-1.5 rounded-card border border-line bg-white p-1.5 sm:inline-grid sm:max-w-xl sm:grid-cols-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "overview"}
          onClick={() => handleTabChange("overview")}
          className={cn(
            "inline-flex min-h-[44px] items-center justify-center rounded-[10px] px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            activeTab === "overview"
              ? "bg-accent text-white"
              : "text-muted hover:bg-bg hover:text-ink"
          )}
        >
          Overview &amp; Schedule
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "questions"}
          onClick={() => handleTabChange("questions")}
          className={cn(
            "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            activeTab === "questions"
              ? "bg-accent text-white"
              : "text-muted hover:bg-bg hover:text-ink"
          )}
        >
          <span>Questions</span>
          <span
            className={cn(
              "inline-flex min-w-[24px] items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-semibold",
              activeTab === "questions"
                ? "bg-white/20 text-white"
                : "bg-bg text-ink"
            )}
          >
            {questions.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "upload"}
          onClick={() => handleTabChange("upload")}
          className={cn(
            "inline-flex min-h-[44px] items-center justify-center rounded-[10px] px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            activeTab === "upload"
              ? "bg-accent text-white"
              : "text-muted hover:bg-bg hover:text-ink"
          )}
        >
          Bulk Upload
        </button>
      </div>

      {activeTab === "overview" ? (
        <div role="tabpanel" aria-label="Overview and Schedule">
          <ExamOverviewAndScheduleCard {...overviewProps} />
        </div>
      ) : null}

      {activeTab === "questions" ? (
        <div role="tabpanel" aria-label="Questions" className="flex flex-col gap-5">
          {attemptCount > 0 ? (
            <KeyCorrectionsPanel
              examId={examId}
              questions={questions}
              submittedAttemptCount={submittedAttemptCount}
              history={keyCorrections}
            />
          ) : null}
          <ExamQuestionsSection
            examId={examId}
            questions={questions}
            canEditQuestions={lockState.canEditQuestions}
            questionsLockReason={lockState.questionsLockReason}
          />
        </div>
      ) : null}

      {activeTab === "upload" ? (
        <div role="tabpanel" aria-label="Bulk Upload">
          {lockState.canEditQuestions ? (
            <BulkQuestionUploadCard
              examId={examId}
              existingQuestionCount={questions.length}
            />
          ) : (
            <Card>
              <h2 className="text-lg font-semibold text-ink">
                Bulk upload locked
              </h2>
              <p className="mt-1.5 text-sm text-muted">
                {lockState.questionsLockReason ??
                  "Questions cannot be bulk-uploaded once an exam is open or has student attempts."}
              </p>
            </Card>
          )}
        </div>
      ) : null}
    </div>
  );
}
