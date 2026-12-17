import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Badge, Card, PageHeader, RichMathText, Spinner } from "@/components/ui";
import { requireStudent } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { buildShuffledOptions } from "@/lib/exams/option-shuffle";
import { fetchAttemptResultPageData } from "@/lib/student/exams-queries";
import { cn } from "@/lib/utils/cn";
import { isValidUuid } from "@/lib/utils/uuid";

export const metadata: Metadata = {
  title: `Exam Result — ${COLLEGE_NAME}`,
};

async function AttemptResultContent({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  await requireStudent();
  const { attemptId } = await params;

  if (!isValidUuid(attemptId)) {
    notFound();
  }

  const state = await fetchAttemptResultPageData(attemptId);

  if (state.kind === "not_found") {
    notFound();
  }

  if (state.kind === "redirect_live") {
    redirect(`/exams/${attemptId}`);
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href="/exams"
          className="inline-flex min-h-[44px] items-center text-sm font-medium text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          &larr; Back to Exams
        </Link>

        <PageHeader
          className="mt-1 mb-0"
          eyebrow={`${state.className} (${state.academicYear})`}
          title={state.examTitle}
          actions={<Badge variant="teal">Submitted</Badge>}
        />
      </div>

      {/* Score Summary Card */}
      <Card className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">
            Your score
          </p>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="font-display text-5xl font-bold tracking-tight text-ink sm:text-6xl">
              {state.percentageLabel}
            </span>
            <span className="font-display text-2xl font-semibold text-muted">
              / 100
            </span>
          </div>
          <p className="mt-2 text-base font-medium text-ink">
            {state.correctCount} of {state.totalQuestions} questions correct
          </p>
        </div>

        <div className="rounded-[10px] border border-line bg-bg px-4 py-3 sm:text-right">
          <p className="text-xs font-medium text-muted">Submitted at</p>
          <p className="mt-0.5 text-sm font-semibold text-ink">
            {state.submittedAtLabel}
          </p>
          <p className="mt-0.5 text-xs text-muted">Asia/Colombo</p>
        </div>
      </Card>

      {/* Answer Review Gated Strictly After Exam closes_at */}
      {!state.canViewReview ? (
        <Card className="bg-bg">
          <h2 className="text-base font-semibold text-ink">
            Answer review locked until exam closes
          </h2>
          <p className="mt-1 text-sm text-muted">
            Correct answers will be shown after the exam closes at{" "}
            <strong className="text-ink">{state.closesAtLabel}</strong>.
          </p>
        </Card>
      ) : (
        <section className="flex flex-col gap-4" aria-label="Question review">
          <h2 className="text-xl font-semibold text-ink">
            Answer review ({state.reviewRows.length})
          </h2>

          {state.reviewRows.map((row) => {
            const shuffledOptions = buildShuffledOptions(
              state.shuffleSeed,
              row.question_id,
              {
                option_a: row.option_a,
                option_b: row.option_b,
                option_c: row.option_c,
                option_d: row.option_d,
                option_a_image_url: row.option_a_image_url,
                option_b_image_url: row.option_b_image_url,
                option_c_image_url: row.option_c_image_url,
                option_d_image_url: row.option_d_image_url,
              }
            );

            const yourDisplay = shuffledOptions.find(
              (o) => o.originalKey === row.selected_option
            );
            const correctDisplay = shuffledOptions.find(
              (o) => o.originalKey === row.correct_option
            );

            return (
              <Card key={row.question_id} className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="ink">Question {row.display_order}</Badge>

                  {row.is_correct ? (
                    <Badge variant="teal">Correct</Badge>
                  ) : row.selected_option === null ? (
                    <Badge variant="muted">Not answered</Badge>
                  ) : (
                    <Badge variant="accent">Incorrect</Badge>
                  )}
                </div>

                <div className="whitespace-pre-wrap text-base font-medium text-ink">
                  <RichMathText text={row.question_text} />
                </div>
                {row.question_image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={row.question_image_url}
                    alt={`Question ${row.display_order} figure`}
                    className="max-h-60 w-auto rounded-lg border border-line object-contain bg-bg"
                  />
                ) : null}

                <div className="grid gap-2 sm:grid-cols-2">
                  {shuffledOptions.map((opt) => {
                    const isStudentPick =
                      opt.originalKey === row.selected_option;
                    const isCorrectOpt = opt.originalKey === row.correct_option;

                    return (
                      <div
                        key={opt.originalKey}
                        className={cn(
                          "flex items-start gap-2.5 rounded-[10px] border px-3.5 py-2.5 text-sm",
                          isCorrectOpt
                            ? "border-teal bg-teal/5 text-ink"
                            : isStudentPick
                              ? "border-accent bg-accent/5 text-ink"
                              : "border-line bg-white text-ink"
                        )}
                      >
                        <span
                          className={cn(
                            "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-display text-xs font-bold",
                            isCorrectOpt
                              ? "bg-teal text-white"
                              : isStudentPick
                                ? "bg-accent text-white"
                                : "bg-bg text-ink"
                          )}
                        >
                          {opt.displayLetter}
                        </span>
                        <span className="flex flex-col gap-2 pt-0.5">
                          <RichMathText text={opt.text} />
                          {opt.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={opt.imageUrl}
                              alt={`Option ${opt.displayLetter} figure`}
                              className="max-h-32 w-auto rounded border border-line object-contain bg-white"
                            />
                          ) : null}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <dl className="grid gap-2 rounded-[10px] border border-line bg-bg px-3.5 py-2.5 text-xs sm:grid-cols-2 sm:text-sm">
                  <div>
                    <dt className="font-medium text-muted">Your answer</dt>
                    <dd className="mt-0.5 font-semibold text-ink">
                      {yourDisplay
                        ? `${yourDisplay.displayLetter} — ${yourDisplay.text}`
                        : "Not answered"}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium text-muted">Correct answer</dt>
                    <dd className="mt-0.5 font-semibold text-teal">
                      {correctDisplay
                        ? `${correctDisplay.displayLetter} — ${correctDisplay.text}`
                        : row.correct_option}
                    </dd>
                  </div>
                </dl>
              </Card>
            );
          })}
        </section>
      )}
    </div>
  );
}

export default function AttemptResultPage({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[40vh] items-center justify-center text-teal">
          <Spinner size="md" label="Loading exam result" />
        </div>
      }
    >
      <AttemptResultContent params={params} />
    </Suspense>
  );
}
