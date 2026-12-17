"use client";

import { useState, useTransition } from "react";
import { NavIcon } from "@/components/layout/NavIcons";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  paginateItems,
  Pagination,
  RichMathText,
} from "@/components/ui";
import { deleteSingleQuestionAction } from "@/lib/admin/exams-actions";
import type { McqOption } from "@/lib/exams/status";
import { cn } from "@/lib/utils/cn";
import { QuestionEditorForm } from "./QuestionEditorForm";

const QUESTIONS_PAGE_SIZE = 20;

export interface AdminExamQuestionItem {
  id: string;
  position: number;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  question_image_path?: string | null;
  option_a_image_path?: string | null;
  option_b_image_path?: string | null;
  option_c_image_path?: string | null;
  option_d_image_path?: string | null;
  question_image_url?: string | null;
  option_a_image_url?: string | null;
  option_b_image_url?: string | null;
  option_c_image_url?: string | null;
  option_d_image_url?: string | null;
  correct_option: McqOption;
  void_policy?: "award_all" | "exclude" | null;
}

export function ExamQuestionsSection({
  examId,
  questions,
  canEditQuestions,
  questionsLockReason,
}: {
  examId: string;
  questions: AdminExamQuestionItem[];
  canEditQuestions: boolean;
  questionsLockReason: string | null;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [isPending, startTransition] = useTransition();

  const pagedQuestions = paginateItems(questions, page, QUESTIONS_PAGE_SIZE);

  function handleDeleteQuestion(questionId: string) {
    setError(null);
    setDeletingId(questionId);

    startTransition(async () => {
      const result = await deleteSingleQuestionAction(examId, questionId);
      if (!result.ok) {
        setError(result.error);
      }
      setConfirmDeleteId(null);
      setDeletingId(null);
    });
  }

  return (
    <div className="flex flex-col gap-5">
      {canEditQuestions ? (
        <Card>
          <h2 className="text-lg font-semibold text-ink">
            Add question manually
          </h2>
          <p className="mt-1 mb-4 text-sm text-muted">
            Single-answer MCQ (options A–D). Inline LaTeX via <code>$...$</code> and optional JPEG/PNG/WebP images (up to 2 MB) are supported.
          </p>
          <QuestionEditorForm examId={examId} submitLabel="Add question" />
        </Card>
      ) : questionsLockReason ? (
        <Card className="bg-bg">
          <h2 className="text-base font-semibold text-ink">
            Question bank locked
          </h2>
          <p className="mt-1 text-sm text-muted">{questionsLockReason}</p>
        </Card>
      ) : null}

      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-ink">
          Questions ({questions.length})
        </h2>

        {error ? (
          <p role="alert" className="text-sm font-medium text-accent">
            {error}
          </p>
        ) : null}

        {questions.length === 0 ? (
          <EmptyState
            icon={<NavIcon name="exams" />}
            title="No questions in this exam yet"
            description="Add questions manually above or bulk upload an Excel (.xlsx) or CSV (.csv) spreadsheet."
          />
        ) : (
          <>
            {pagedQuestions.map((q) => {
            const isEditingThis = canEditQuestions && editingId === q.id;
            const options: Array<{
              key: McqOption;
              text: string;
              imageUrl: string | null;
            }> = [
              { key: "A", text: q.option_a, imageUrl: q.option_a_image_url ?? null },
              { key: "B", text: q.option_b, imageUrl: q.option_b_image_url ?? null },
              { key: "C", text: q.option_c, imageUrl: q.option_c_image_url ?? null },
              { key: "D", text: q.option_d, imageUrl: q.option_d_image_url ?? null },
            ];

            return (
              <Card key={q.id} className="flex flex-col gap-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Badge variant="ink">Q{q.position}</Badge>
                    <Badge variant="teal">Correct: {q.correct_option}</Badge>
                  </div>

                  {canEditQuestions && !isEditingThis ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="secondary"
                        disabled={isPending}
                        onClick={() => {
                          setConfirmDeleteId(null);
                          setError(null);
                          setEditingId(q.id);
                        }}
                      >
                        Edit
                      </Button>

                      {confirmDeleteId === q.id ? (
                        <>
                          <Button
                            variant="primary"
                            isLoading={isPending && deletingId === q.id}
                            disabled={isPending}
                            onClick={() => handleDeleteQuestion(q.id)}
                          >
                            Confirm delete
                          </Button>
                          <Button
                            variant="secondary"
                            disabled={isPending}
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancel
                          </Button>
                        </>
                      ) : (
                        <Button
                          variant="secondary"
                          disabled={isPending}
                          onClick={() => {
                            setError(null);
                            setConfirmDeleteId(q.id);
                          }}
                        >
                          Delete
                        </Button>
                      )}
                    </div>
                  ) : null}
                </div>

                {isEditingThis ? (
                  <QuestionEditorForm
                    examId={examId}
                    questionId={q.id}
                    initialValues={{
                      question_text: q.question_text,
                      option_a: q.option_a,
                      option_b: q.option_b,
                      option_c: q.option_c,
                      option_d: q.option_d,
                      correct_option: q.correct_option,
                      question_image_path: q.question_image_path ?? null,
                      option_a_image_path: q.option_a_image_path ?? null,
                      option_b_image_path: q.option_b_image_path ?? null,
                      option_c_image_path: q.option_c_image_path ?? null,
                      option_d_image_path: q.option_d_image_path ?? null,
                      question_image_url: q.question_image_url ?? null,
                      option_a_image_url: q.option_a_image_url ?? null,
                      option_b_image_url: q.option_b_image_url ?? null,
                      option_c_image_url: q.option_c_image_url ?? null,
                      option_d_image_url: q.option_d_image_url ?? null,
                    }}
                    submitLabel="Save question"
                    onCancel={() => setEditingId(null)}
                    onSaved={() => setEditingId(null)}
                  />
                ) : (
                  <>
                    <div className="whitespace-pre-wrap text-base font-medium text-ink">
                      <RichMathText text={q.question_text} />
                    </div>
                    {q.question_image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={q.question_image_url}
                        alt={`Question ${q.position} figure`}
                        className="max-h-56 w-auto rounded-lg border border-line object-contain bg-bg"
                      />
                    ) : null}

                    <div className="grid gap-2 sm:grid-cols-2">
                      {options.map((opt) => {
                        const isCorrect = opt.key === q.correct_option;
                        return (
                          <div
                            key={opt.key}
                            className={cn(
                              "flex flex-col gap-2 rounded-[10px] border px-3.5 py-2.5 text-sm",
                              isCorrect
                                ? "border-teal bg-teal/5 text-ink"
                                : "border-line bg-white text-ink"
                            )}
                          >
                            <div className="flex items-start gap-2.5">
                              <span
                                className={cn(
                                  "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-display text-xs font-bold",
                                  isCorrect
                                    ? "bg-teal text-white"
                                    : "bg-bg text-ink"
                                )}
                              >
                                {opt.key}
                              </span>
                              <span className="pt-0.5">
                                <RichMathText text={opt.text} />
                              </span>
                            </div>
                            {opt.imageUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={opt.imageUrl}
                                alt={`Option ${opt.key} figure`}
                                className="max-h-32 w-auto rounded border border-line object-contain bg-white"
                              />
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </Card>
            );
          })}
            {questions.length > QUESTIONS_PAGE_SIZE ? (
              <Card className="overflow-hidden p-0">
                <Pagination
                  currentPage={page}
                  totalItems={questions.length}
                  pageSize={QUESTIONS_PAGE_SIZE}
                  onPageChange={setPage}
                  itemLabel="questions"
                />
              </Card>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
