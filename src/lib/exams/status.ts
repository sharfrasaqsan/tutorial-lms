import type { BadgeVariant } from "@/components/ui";

export type McqOption = "A" | "B" | "C" | "D";
export const MCQ_OPTIONS: readonly McqOption[] = ["A", "B", "C", "D"];

export type ExamLifecycleStatus = "draft" | "scheduled" | "open" | "closed";

export interface ExamStatusInfo {
  status: ExamLifecycleStatus;
  label: "Draft" | "Scheduled" | "Open now" | "Closed";
  badgeVariant: BadgeVariant;
}

export function getExamStatusInfo(
  exam: {
    is_published: boolean;
    opens_at: string;
    closes_at: string;
  },
  nowMs: number
): ExamStatusInfo {
  if (!exam.is_published) {
    return {
      status: "draft",
      label: "Draft",
      badgeVariant: "muted",
    };
  }

  const opensAtMs = new Date(exam.opens_at).getTime();
  const closesAtMs = new Date(exam.closes_at).getTime();

  if (nowMs >= closesAtMs) {
    return {
      status: "closed",
      label: "Closed",
      badgeVariant: "neutral",
    };
  }

  if (nowMs >= opensAtMs) {
    return {
      status: "open",
      label: "Open now",
      badgeVariant: "accent",
    };
  }

  return {
    status: "scheduled",
    label: "Scheduled",
    badgeVariant: "teal",
  };
}

export interface ExamLockState {
  canEditSchedule: boolean;
  scheduleLockReason: string | null;
  canEditQuestions: boolean;
  questionsLockReason: string | null;
  canUnpublish: boolean;
  unpublishLockReason: string | null;
  canDelete: boolean;
  deleteLockReason: string | null;
}

/**
 * Computes UI lock hints for exam forms and buttons.
 * Note: Database RPCs (`admin_update_exam`, `admin_set_exam_published`,
 * `admin_delete_exam`) are authoritative and enforce these rules atomically.
 */
export function getExamLockState(
  exam: {
    is_published: boolean;
    opens_at: string;
    closes_at: string;
  },
  attemptCount: number,
  nowMs: number
): ExamLockState {
  const opensAtMs = new Date(exam.opens_at).getTime();
  const closesAtMs = new Date(exam.closes_at).getTime();
  const isOpenNow =
    exam.is_published && nowMs >= opensAtMs && nowMs < closesAtMs;
  const hasAttempts = attemptCount > 0;
  const attemptsLabel = `${attemptCount} student ${attemptCount === 1 ? "attempt" : "attempts"}`;

  let scheduleLockReason: string | null = null;
  if (hasAttempts) {
    scheduleLockReason = `Exam times and settings are locked because this exam already has ${attemptsLabel}.`;
  } else if (isOpenNow) {
    scheduleLockReason =
      "Exam times and settings are locked while the exam is open.";
  }

  let questionsLockReason: string | null = null;
  if (hasAttempts) {
    questionsLockReason = `Questions are locked because this exam already has ${attemptsLabel}.`;
  } else if (isOpenNow) {
    questionsLockReason = "Questions are locked while the exam is open.";
  } else if (exam.is_published) {
    questionsLockReason =
      "Questions can only be added, edited, or deleted while the exam is a draft. Unpublish the exam first to modify questions.";
  }

  let unpublishLockReason: string | null = null;
  if (hasAttempts) {
    unpublishLockReason = `Cannot unpublish because this exam already has ${attemptsLabel}.`;
  }

  let deleteLockReason: string | null = null;
  if (hasAttempts) {
    deleteLockReason = `Cannot delete an exam that has ${attemptsLabel}.`;
  } else if (exam.is_published) {
    deleteLockReason = "Only draft exams with no attempts can be deleted.";
  }

  return {
    canEditSchedule: scheduleLockReason === null,
    scheduleLockReason,
    canEditQuestions: questionsLockReason === null,
    questionsLockReason,
    canUnpublish: unpublishLockReason === null,
    unpublishLockReason,
    canDelete: deleteLockReason === null,
    deleteLockReason,
  };
}

export function formatMarksPerQuestion(questionCount: number): string {
  if (questionCount <= 0) {
    return "—";
  }
  return (100 / questionCount).toFixed(1);
}
