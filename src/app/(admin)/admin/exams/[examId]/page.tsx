import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, PageHeader, Spinner } from "@/components/ui";
import { fetchAdminExamDetailData } from "@/lib/admin/exams-queries";
import { requireStaff } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { isValidUuid } from "@/lib/utils/uuid";
import { ExamDetailTabs, type ExamDetailTab } from "./ExamDetailTabs";

export const metadata: Metadata = {
  title: `Exam Details — ${COLLEGE_NAME}`,
};

async function ExamDetailContent({
  params,
  searchParams,
}: {
  params: Promise<{ examId: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  await requireStaff();
  const [{ examId }, resolvedSearchParams] = await Promise.all([
    params,
    searchParams,
  ]);
  const rawTab = resolvedSearchParams.tab;
  const initialTab: ExamDetailTab =
    rawTab === "questions" || rawTab === "upload" ? rawTab : "overview";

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
    submittedAttemptCount,
    keyCorrections,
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
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/admin/exams/${exam.id}/live`}
                className="inline-flex min-h-[44px] items-center rounded-xl border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Live monitor
              </Link>
              <Link
                href={`/admin/analytics?examId=${exam.id}`}
                className="inline-flex min-h-[44px] items-center rounded-xl border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Analytics
              </Link>
              <Badge variant={statusInfo.badgeVariant}>{statusInfo.label}</Badge>
            </div>
          }
        />
      </div>

      <ExamDetailTabs
        initialTab={initialTab}
        overviewProps={{
          examId: exam.id,
          initialClassId: exam.class_id,
          initialTitle: exam.title,
          initialOpensLocal: initialOpensLocal,
          initialClosesLocal: initialClosesLocal,
          initialDurationMinutes: exam.duration_minutes,
          isPublished: exam.is_published,
          statusLabel: statusInfo.label,
          statusBadgeVariant: statusInfo.badgeVariant,
          questionCount: questions.length,
          marksPerQuestionLabel: marksPerQuestionLabel,
          attemptCount: attemptCount,
          lockState: lockState,
          classes: classes,
        }}
        questions={questions}
        submittedAttemptCount={submittedAttemptCount}
        keyCorrections={keyCorrections}
      />
    </div>
  );
}

export default function AdminExamDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ examId: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[40vh] items-center justify-center text-teal">
          <Spinner size="md" label="Loading exam details" />
        </div>
      }
    >
      <ExamDetailContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
