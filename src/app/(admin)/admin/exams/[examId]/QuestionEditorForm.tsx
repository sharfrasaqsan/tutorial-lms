"use client";

import { useId, useState, useTransition } from "react";
import { Button, Input } from "@/components/ui";
import {
  saveSingleQuestionAction,
  type QuestionDraftInput,
} from "@/lib/admin/exams-actions";
import { MCQ_OPTIONS, type McqOption } from "@/lib/exams/status";
import { cn } from "@/lib/utils/cn";

export interface QuestionEditorFormProps {
  examId: string;
  questionId?: string | null;
  initialValues?: QuestionDraftInput;
  submitLabel?: string;
  onCancel?: () => void;
  onSaved?: () => void;
}

const emptyDraft: QuestionDraftInput = {
  question_text: "",
  option_a: "",
  option_b: "",
  option_c: "",
  option_d: "",
  correct_option: "A",
};

export function QuestionEditorForm({
  examId,
  questionId = null,
  initialValues = emptyDraft,
  submitLabel = "Add question",
  onCancel,
  onSaved,
}: QuestionEditorFormProps) {
  const textareaId = useId();
  const radioGroupName = useId();
  const [questionText, setQuestionText] = useState(
    initialValues.question_text
  );
  const [optionA, setOptionA] = useState(initialValues.option_a);
  const [optionB, setOptionB] = useState(initialValues.option_b);
  const [optionC, setOptionC] = useState(initialValues.option_c);
  const [optionD, setOptionD] = useState(initialValues.option_d);
  const [correctOption, setCorrectOption] = useState<McqOption>(
    initialValues.correct_option
  );
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMessage(null);

    startTransition(async () => {
      const result = await saveSingleQuestionAction(examId, questionId, {
        question_text: questionText,
        option_a: optionA,
        option_b: optionB,
        option_c: optionC,
        option_d: optionD,
        correct_option: correctOption,
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      if (questionId === null) {
        setQuestionText("");
        setOptionA("");
        setOptionB("");
        setOptionC("");
        setOptionD("");
        setCorrectOption("A");
        setMessage(result.message ?? "Question added.");
      }

      onSaved?.();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={textareaId} className="text-sm font-medium text-ink">
          Question text (plain text only)
        </label>
        <textarea
          id={textareaId}
          rows={3}
          value={questionText}
          onChange={(e) => setQuestionText(e.target.value)}
          disabled={isPending}
          placeholder="Enter the multiple-choice question stem..."
          className="w-full rounded-[10px] border border-line bg-white px-3.5 py-2.5 text-base text-ink placeholder:text-muted/80 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 disabled:bg-bg disabled:text-muted"
          required
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          label="Option A"
          value={optionA}
          onChange={(e) => setOptionA(e.target.value)}
          disabled={isPending}
          required
        />
        <Input
          label="Option B"
          value={optionB}
          onChange={(e) => setOptionB(e.target.value)}
          disabled={isPending}
          required
        />
        <Input
          label="Option C"
          value={optionC}
          onChange={(e) => setOptionC(e.target.value)}
          disabled={isPending}
          required
        />
        <Input
          label="Option D"
          value={optionD}
          onChange={(e) => setOptionD(e.target.value)}
          disabled={isPending}
          required
        />
      </div>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="text-sm font-medium text-ink">Correct answer</legend>
        <div className="flex flex-wrap gap-2">
          {MCQ_OPTIONS.map((opt) => {
            const active = correctOption === opt;
            return (
              <label
                key={opt}
                className={cn(
                  "inline-flex min-h-[44px] min-w-[64px] cursor-pointer items-center justify-center gap-2 rounded-[10px] border px-4 py-2 text-sm font-semibold transition-colors",
                  active
                    ? "border-accent bg-accent text-white"
                    : "border-line bg-white text-ink hover:bg-bg"
                )}
              >
                <input
                  type="radio"
                  name={radioGroupName}
                  value={opt}
                  checked={active}
                  disabled={isPending}
                  onChange={() => setCorrectOption(opt)}
                  className="sr-only"
                />
                <span>Option {opt}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {error ? (
        <p role="alert" className="text-sm font-medium text-accent">
          {error}
        </p>
      ) : message ? (
        <p role="status" className="text-sm font-medium text-teal">
          {message}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {onCancel ? (
          <Button
            type="button"
            variant="secondary"
            disabled={isPending}
            onClick={onCancel}
          >
            Cancel
          </Button>
        ) : null}
        <Button type="submit" variant="primary" isLoading={isPending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
