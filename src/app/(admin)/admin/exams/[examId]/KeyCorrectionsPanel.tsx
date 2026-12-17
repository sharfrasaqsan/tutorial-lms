"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Card, Input, useToast } from "@/components/ui";
import {
  correctAnswerKeyAction,
  voidQuestionAction,
} from "@/lib/admin/exams-actions";
import type { KeyCorrectionHistoryItem } from "@/lib/admin/exams-queries";
import { MCQ_OPTIONS, type McqOption } from "@/lib/exams/status";
import type { AdminExamQuestionItem } from "./ExamQuestionsSection";

type PendingConfirmation =
  | {
      kind: "key_change";
      question: AdminExamQuestionItem;
      newOption: McqOption;
      reason: string;
    }
  | {
      kind: "void";
      question: AdminExamQuestionItem;
      policy: "award_all" | "exclude";
    };

export function KeyCorrectionsPanel({
  examId,
  questions,
  submittedAttemptCount,
  history,
}: {
  examId: string;
  questions: AdminExamQuestionItem[];
  submittedAttemptCount: number;
  history: KeyCorrectionHistoryItem[];
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [selectedQuestionId, setSelectedQuestionId] = useState(
    questions[0]?.id ?? ""
  );
  const selectedQuestion =
    questions.find((q) => q.id === selectedQuestionId) ?? questions[0] ?? null;

  const [newOption, setNewOption] = useState<McqOption>(
    selectedQuestion?.correct_option ?? "A"
  );
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] =
    useState<PendingConfirmation | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleQuestionChange(nextId: string) {
    setSelectedQuestionId(nextId);
    const found = questions.find((q) => q.id === nextId);
    if (found) {
      setNewOption(found.correct_option);
    }
    setError(null);
  }

  function handleRequestKeyChange(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!selectedQuestion) return;

    if (reason.trim().length < 2) {
      setError("Enter a reason for this answer key correction.");
      return;
    }

    setPendingConfirm({
      kind: "key_change",
      question: selectedQuestion,
      newOption,
      reason: reason.trim(),
    });
  }

  function handleConfirm() {
    if (!pendingConfirm) return;
    setError(null);

    startTransition(async () => {
      const res =
        pendingConfirm.kind === "key_change"
          ? await correctAnswerKeyAction(
              examId,
              pendingConfirm.question.id,
              pendingConfirm.newOption,
              pendingConfirm.reason
            )
          : await voidQuestionAction(
              examId,
              pendingConfirm.question.id,
              pendingConfirm.policy
            );

      setPendingConfirm(null);

      if (!res.ok) {
        setError(res.error ?? "Could not apply correction.");
        return;
      }

      const affected = res.attemptsAffected ?? 0;
      const changed = res.resultsChanged ?? 0;
      showToast(
        `Regraded ${affected} submitted ${
          affected === 1 ? "attempt" : "attempts"
        } (${changed} ${changed === 1 ? "score" : "scores"} changed).`,
        "success"
      );
      setReason("");
      router.refresh();
    });
  }

  if (questions.length === 0) return null;

  return (
    <div className="flex flex-col gap-5">
      <Card className="flex flex-col gap-4">
        <div>
          <h2 className="text-lg font-semibold text-ink">Correct answer key</h2>
          <p className="mt-1 text-sm text-muted">
            Fix an answer key or void a question after students have attempted
            this exam. All submitted attempts are regraded atomically in one
            transaction.
          </p>
        </div>

        <form onSubmit={handleRequestKeyChange} className="flex flex-col gap-4">
          <div className="grid gap-4 md:grid-cols-[1fr_140px]">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="correction-question-select"
                className="text-sm font-medium text-ink"
              >
                Question
              </label>
              <select
                id="correction-question-select"
                value={selectedQuestion?.id ?? ""}
                disabled={isPending}
                onChange={(e) => handleQuestionChange(e.target.value)}
                className="min-h-[44px] w-full rounded-[10px] border border-line bg-white px-3.5 py-2.5 text-base text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
              >
                {questions.map((q) => (
                  <option key={q.id} value={q.id}>
                    Q{q.position}: {q.question_text.slice(0, 70)}
                    {q.question_text.length > 70 ? "..." : ""} (Key:{" "}
                    {q.correct_option}
                    {q.void_policy ? `, Voided: ${q.void_policy}` : ""})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="correction-option-select"
                className="text-sm font-medium text-ink"
              >
                New correct key
              </label>
              <select
                id="correction-option-select"
                value={newOption}
                disabled={isPending}
                onChange={(e) => setNewOption(e.target.value as McqOption)}
                className="min-h-[44px] w-full rounded-[10px] border border-line bg-white px-3.5 py-2.5 text-base text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
              >
                {MCQ_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    Option {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {selectedQuestion ? (
            <div className="rounded-[10px] border border-line bg-bg p-3 text-xs text-muted">
              <span className="font-semibold text-ink">
                Current key: {selectedQuestion.correct_option}
              </span>
              {selectedQuestion.void_policy ? (
                <span className="ml-2 font-semibold text-accent">
                  · Status:{" "}
                  {selectedQuestion.void_policy === "award_all"
                    ? "Awarded to all"
                    : "Excluded from total"}
                </span>
              ) : null}
            </div>
          ) : null}

          <Input
            label="Reason for correction"
            placeholder="Option B had a typo; Option C is mathematically correct"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            disabled={isPending}
            required
          />

          {error ? (
            <p role="alert" className="text-sm font-medium text-accent">
              {error}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {selectedQuestion ? (
                <>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={isPending}
                    onClick={() =>
                      setPendingConfirm({
                        kind: "void",
                        question: selectedQuestion,
                        policy: "award_all",
                      })
                    }
                  >
                    Void: award mark to all
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={isPending}
                    onClick={() =>
                      setPendingConfirm({
                        kind: "void",
                        question: selectedQuestion,
                        policy: "exclude",
                      })
                    }
                  >
                    Void: exclude question
                  </Button>
                </>
              ) : null}
            </div>

            <Button type="submit" variant="primary" disabled={isPending}>
              Update answer key &amp; regrade
            </Button>
          </div>
        </form>
      </Card>

      {history.length > 0 ? (
        <Card className="flex flex-col gap-3">
          <h3 className="text-base font-semibold text-ink">
            Key correction history ({history.length})
          </h3>
          <ul className="divide-y divide-line">
            {history.map((item) => (
              <li
                key={item.id}
                className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="neutral">
                      {item.questionPosition ? `Q${item.questionPosition}` : "Q"}
                    </Badge>
                    <span className="text-sm font-semibold text-ink">
                      {item.actionType === "key_change"
                        ? `Key ${item.oldOption ?? "—"} -> ${item.newOption ?? "—"}`
                        : item.actionType === "void_award_all"
                          ? "Voided (award all)"
                          : "Voided (excluded)"}
                    </span>
                    <span className="text-xs text-muted">
                      by {item.correctedByName} · {item.correctedAtLabel}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-muted">{item.reason}</p>
                </div>

                <div className="shrink-0 text-xs font-medium text-ink sm:text-right">
                  {item.attemptsAffected} affected · {item.resultsChanged}{" "}
                  changed
                </div>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {pendingConfirm ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-regrade-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4"
        >
          <Card className="w-full max-w-md">
            <h2
              id="confirm-regrade-title"
              className="text-xl font-semibold text-ink"
            >
              Confirm regrade
            </h2>
            <p className="mt-2 text-sm text-muted">
              {pendingConfirm.kind === "key_change"
                ? `Change Q${pendingConfirm.question.position} answer key from ${pendingConfirm.question.correct_option} to ${pendingConfirm.newOption}?`
                : pendingConfirm.policy === "award_all"
                  ? `Void Q${pendingConfirm.question.position} and award full marks to all students?`
                  : `Void Q${pendingConfirm.question.position} and exclude it from total marks?`}
            </p>
            <p className="mt-2 rounded-[10px] border border-accent bg-bg px-3 py-2 text-sm font-semibold text-accent">
              {submittedAttemptCount} submitted{" "}
              {submittedAttemptCount === 1 ? "attempt" : "attempts"} will be
              regraded.
            </p>

            <div className="mt-5 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="secondary"
                disabled={isPending}
                onClick={() => setPendingConfirm(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                isLoading={isPending}
                onClick={handleConfirm}
              >
                Confirm &amp; regrade
              </Button>
            </div>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
