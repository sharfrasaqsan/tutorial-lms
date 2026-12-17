import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Badge, Card, EmptyState, PageHeader, Spinner } from "@/components/ui";
import { requireStudent } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { fetchExamStartConfirmationData } from "@/lib/student/exams-queries";
import { isValidUuid } from "@/lib/utils/uuid";
import { StartExamConfirmActions } from "./StartExamConfirmActions";

export const metadata: Metadata = {
  title: `Start Exam — ${COLLEGE_NAME}`,
};

async function StartExamContent({
  params,
}: {
  params: Promise<{ examId: string }>;
}) {
  await requireStudent();
  const { examId } = await params;

  if (!isValidUuid(examId)) {
    notFound();
  }

  const state = await fetchExamStartConfirmationData(examId);

  if (state.kind === "not_found") {
    notFound();
  }

  if (state.kind === "redirect_live") {
    redirect(`/exams/${state.attemptId}`);
  }

  if (state.kind === "redirect_result") {
    redirect(`/exams/${state.attemptId}/result`);
  }

  if (state.kind === "closed_or_unopened") {
    return (
      <EmptyState
        title={state.title}
        description={state.message}
        action={
          <Link
            href="/exams"
            className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-line bg-white px-4 py-2.5 text-sm font-medium text-ink hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Back to Exams
          </Link>
        }
      />
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <Link
        href="/exams"
        className="inline-flex min-h-[44px] items-center text-sm font-medium text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        &larr; Back to Exams
      </Link>

      <PageHeader
        className="mt-1"
        eyebrow={`${state.className} (${state.academicYear})`}
        title={state.title}
        description="Read the rules carefully before starting your attempt."
      />

      <Card className="flex flex-col gap-6">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-[10px] border border-line bg-bg p-3.5">
            <p className="text-xs font-medium text-muted">Questions</p>
            <p className="mt-1 font-display text-2xl font-bold text-ink">
              {state.questionCount}
            </p>
          </div>
          <div className="rounded-[10px] border border-line bg-bg p-3.5">
            <p className="text-xs font-medium text-muted">Duration</p>
            <p className="mt-1 font-display text-2xl font-bold text-ink">
              {state.durationMinutes} min
            </p>
          </div>
          <div className="col-span-2 rounded-[10px] border border-line bg-bg p-3.5 sm:col-span-1">
            <p className="text-xs font-medium text-muted">Attempts allowed</p>
            <p className="mt-1 font-display text-2xl font-bold text-ink">1</p>
          </div>
        </div>

        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-ink">Exam rules</h2>
            <Badge variant="accent">Important</Badge>
          </div>

          <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-ink">
            <li className="flex items-start gap-2.5">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
              <span>
                <strong>One attempt only.</strong> Once you press Start now,
                your countdown begins on the server and cannot be paused.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
              <span>
                <strong>Timed duration.</strong> You have up to{" "}
                <strong>{state.durationMinutes} minutes</strong>, and{" "}
                <strong>
                  the exam closes at {state.closesLabel} for everyone
                </strong>{" "}
                (Asia/Colombo).
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
              <span>
                <strong>Answers save automatically</strong> each time you select
                an option. If you reload or switch devices, you can continue
                where you left off until time runs out.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
              <span>
                <strong>Single best answer (A, B, C, or D).</strong> There is no
                negative marking; marks are calculated out of 100.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
              <span>
                <strong>Strict exam mode.</strong> The exam runs in fullscreen
                with copy, paste, right-click, printing, and screenshots
                restricted. Exiting fullscreen or switching tabs/apps is
                recorded and reported to your teacher.
              </span>
            </li>
          </ul>
        </div>

        <div className="border-t border-line pt-4">
          <StartExamConfirmActions examId={state.examId} />
        </div>
      </Card>
    </div>
  );
}

export default function StartExamPage({
  params,
}: {
  params: Promise<{ examId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[40vh] items-center justify-center text-teal">
          <Spinner size="md" label="Loading exam confirmation" />
        </div>
      }
    >
      <StartExamContent params={params} />
    </Suspense>
  );
}
