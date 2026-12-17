"use client";

import { useRef } from "react";
import { Button, Card } from "@/components/ui";
import { useFocusTrap } from "@/lib/utils/use-focus-trap";

export function SubmitExamDialog({
  totalQuestions,
  unansweredCount,
  unsavedCount,
  isSubmitting,
  error,
  onConfirm,
  onCancel,
}: {
  totalQuestions: number;
  unansweredCount: number;
  unsavedCount: number;
  isSubmitting: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, isSubmitting ? undefined : onCancel);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="submit-exam-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4"
    >
      <div ref={dialogRef} className="w-full max-w-md">
        <Card className="w-full">
          <h2
            id="submit-exam-dialog-title"
            className="text-xl font-semibold text-ink"
          >
            Submit exam?
          </h2>

          <p className="mt-2 text-sm leading-relaxed text-ink">
            {unansweredCount > 0 ? (
              <>
                You have{" "}
                <strong className="text-accent">
                  {unansweredCount} unanswered{" "}
                  {unansweredCount === 1 ? "question" : "questions"}
                </strong>{" "}
                out of {totalQuestions}. Unanswered questions receive 0 marks.
              </>
            ) : (
              <>
                All <strong>{totalQuestions}</strong> questions have been
                answered.
              </>
            )}
          </p>

          <p className="mt-1.5 text-sm text-muted">
            Once you submit, you cannot change your answers.
          </p>

          {unsavedCount > 0 ? (
            <p className="mt-3 rounded-[10px] border border-accent bg-bg px-3 py-2 text-xs font-medium text-accent">
              {unsavedCount} {unsavedCount === 1 ? "answer is" : "answers are"}{" "}
              still syncing—we will retry saving before finalizing.
            </p>
          ) : null}

          {error ? (
            <p role="alert" className="mt-3 text-sm font-medium text-accent">
              {error}
            </p>
          ) : null}

          <div className="mt-5 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
            <Button
              variant="secondary"
              disabled={isSubmitting}
              onClick={onCancel}
            >
              Keep working
            </Button>
            <Button
              variant="primary"
              isLoading={isSubmitting}
              onClick={onConfirm}
            >
              {error ? "Try again" : "Submit final answers"}
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}

export function LeaveExamDialog({
  unsavedCount,
  onStay,
  onLeave,
}: {
  unsavedCount: number;
  onStay: () => void;
  onLeave: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, onStay);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="leave-exam-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4"
    >
      <div ref={dialogRef} className="w-full max-w-md">
        <Card className="w-full">
          <h2
            id="leave-exam-dialog-title"
            className="text-xl font-semibold text-ink"
          >
            Leave exam screen?
          </h2>

          <p className="mt-2 text-sm leading-relaxed text-muted">
            Your countdown timer continues running on the server even while you
            are away. Saved answers will remain saved.
          </p>

          {unsavedCount > 0 ? (
            <p className="mt-3 rounded-[10px] border border-accent bg-bg px-3 py-2 text-xs font-semibold text-accent">
              Warning: {unsavedCount}{" "}
              {unsavedCount === 1 ? "answer has" : "answers have"} not finished
              saving yet and would be lost if you leave now.
            </p>
          ) : null}

          <div className="mt-5 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={onLeave}>
              Leave to Exams
            </Button>
            <Button variant="primary" onClick={onStay}>
              Stay in exam
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
