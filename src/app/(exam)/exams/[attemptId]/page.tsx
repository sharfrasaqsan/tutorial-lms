import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Spinner } from "@/components/ui";
import { requireStudent } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { fetchLiveAttemptSessionData } from "@/lib/student/exams-queries";
import { isValidUuid } from "@/lib/utils/uuid";
import { ExamRunner } from "./ExamRunner";

export const metadata: Metadata = {
  title: `Exam in Progress — ${COLLEGE_NAME}`,
};

async function LiveExamSessionContent({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  await requireStudent();
  const { attemptId } = await params;

  if (!isValidUuid(attemptId)) {
    notFound();
  }

  const state = await fetchLiveAttemptSessionData(attemptId);

  if (state.kind === "not_found") {
    notFound();
  }

  if (state.kind === "redirect_result") {
    redirect(`/exams/${attemptId}/result`);
  }

  return (
    <ExamRunner
      attemptId={state.attemptId}
      examTitle={state.examTitle}
      className={state.className}
      shuffleSeed={state.shuffleSeed}
      deadlineAtIso={state.deadlineAtIso}
      serverNowMs={state.serverNowMs}
      initialViolationCount={state.initialViolationCount}
      questions={state.questions}
    />
  );
}

export default function LiveExamPage({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-bg text-teal">
          <Spinner size="md" label="Loading exam questions" />
        </div>
      }
    >
      <LiveExamSessionContent params={params} />
    </Suspense>
  );
}
