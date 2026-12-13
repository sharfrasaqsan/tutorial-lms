"use client";

import { Button, Card } from "@/components/ui";
import type { McqOption } from "@/lib/exams/status";
import { cn } from "@/lib/utils/cn";

export interface QuestionNavigatorProps {
  questionIds: string[];
  currentIndex: number;
  selectedByQuestion: Record<string, McqOption | undefined>;
  onSelectIndex: (index: number) => void;
  onRequestSubmit?: () => void;
  isSubmitting?: boolean;
}

export function QuestionNavigatorGrid({
  questionIds,
  currentIndex,
  selectedByQuestion,
  onSelectIndex,
  onRequestSubmit,
  isSubmitting = false,
}: QuestionNavigatorProps) {
  const answeredCount = questionIds.filter((id) =>
    Boolean(selectedByQuestion[id])
  ).length;

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-ink">Question navigator</h2>
        <span className="text-xs font-medium text-muted">
          {answeredCount} / {questionIds.length} answered
        </span>
      </div>

      <div className="grid grid-cols-6 gap-2 sm:grid-cols-8 lg:grid-cols-5">
        {questionIds.map((qId, index) => {
          const isCurrent = index === currentIndex;
          const isAnswered = Boolean(selectedByQuestion[qId]);

          return (
            <button
              key={qId}
              type="button"
              aria-label={`Question ${index + 1}${isCurrent ? " (current)" : isAnswered ? " (answered)" : " (unanswered)"}`}
              aria-current={isCurrent ? "step" : undefined}
              onClick={() => onSelectIndex(index)}
              className={cn(
                "inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[10px] border font-display text-sm font-semibold transition-colors",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                isCurrent
                  ? "border-accent bg-accent text-white"
                  : isAnswered
                    ? "border-ink bg-ink text-white hover:opacity-90"
                    : "border-line bg-white text-ink hover:bg-bg"
              )}
            >
              {index + 1}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-4 border-t border-line pt-3 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-accent" aria-hidden="true" />
          <span>Current</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-ink" aria-hidden="true" />
          <span>Answered</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-3 w-3 rounded-sm border border-line bg-white"
            aria-hidden="true"
          />
          <span>Unanswered</span>
        </span>
      </div>

      {onRequestSubmit ? (
        <Button
          variant="primary"
          isLoading={isSubmitting}
          onClick={onRequestSubmit}
          className="w-full"
        >
          Submit exam
        </Button>
      ) : null}
    </Card>
  );
}
