import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, PageHeader, Spinner } from "@/components/ui";
import { fetchAdminExamDetailData } from "@/lib/admin/exams-queries";
import { requireAdmin } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { isValidUuid } from "@/lib/utils/uuid";
import { BulkQuestionUploadCard } from "./BulkQuestionUploadCard";
import { ExamOverviewAndScheduleCard } from "./ExamOverviewAndScheduleCard";
import { ExamQuestionsSection } from "./ExamQuestionsSection";

export const metadata: Metadata = {
  title: `Exam Details — ${COLLEGE_NAME}`,
};

async function ExamDetailContent({
  params,
}: {
  params: Promise<{ examId: string }>;
}) {
  await requireAdmin();
  const { examId } = await params;

  if (!isValidUuid(examId)) {
    notFound();
  }

  const data = await fetchAdminExamDetailData(examId);
  if (!data) {
    notFound();
  }

  const {
    exam,
    classes,
    questions,
    attemptCount,
    statusInfo,
    lockState,
    marksPerQuestionLabel,
    initialOpensLocal,
    initialClosesLocal,
  } = data;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href="/admin/exams"
          className="inline-flex min-h-[44px] items-center text-sm font-medium text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          &larr; Back to Exams
        </Link>

        <PageHeader
          className="mt-1 mb-0"
          eyebrow={
            exam.classes
              ? `${exam.classes.name} (${exam.classes.academic_year})`
              : "Exam"
          }
          title={exam.title}
          actions={
            <Badge variant={statusInfo.badgeVariant}>{statusInfo.label}</Badge>
          }
        />
      </div>

      <ExamOverviewAndScheduleCard
        examId={exam.id}
        initialClassId={exam.class_id}
        initialTitle={exam.title}
        initialOpensLocal={initialOpensLocal}
        initialClosesLocal={initialClosesLocal}
        initialDurationMinutes={exam.duration_minutes}
        isPublished={exam.is_published}
        statusLabel={statusInfo.label}
        statusBadgeVariant={statusInfo.badgeVariant}
        questionCount={questions.length}
        marksPerQuestionLabel={marksPerQuestionLabel}
        attemptCount={attemptCount}
        lockState={lockState}
        classes={classes}
      />

      {lockState.canEditQuestions ? (
        <BulkQuestionUploadCard
          examId={exam.id}
          existingQuestionCount={questions.length}
        />
      ) : null}

      <ExamQuestionsSection
        examId={exam.id}
        questions={questions}
        canEditQuestions={lockState.canEditQuestions}
        questionsLockReason={lockState.questionsLockReason}
      />
    </div>
  );
}

export default function AdminExamDetailPage({
  params,
}: {
  params: Promise<{ examId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[40vh] items-center justify-center text-teal">
          <Spinner size="md" label="Loading exam details" />
        </div>
      }
    >
      <ExamDetailContent params={params} />
    </Suspense>
  );
}
