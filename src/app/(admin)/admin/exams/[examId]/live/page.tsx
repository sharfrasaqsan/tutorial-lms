import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, ListSkeleton, PageHeader } from "@/components/ui";
import { fetchAdminExamLiveMonitorData } from "@/lib/admin/exams-queries";
import { requireStaff } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { isValidUuid } from "@/lib/utils/uuid";
import { LiveExamMonitor } from "./LiveExamMonitor";

export const metadata: Metadata = {
  title: `Live Exam Monitor — ${COLLEGE_NAME}`,
};

async function LiveExamMonitorContent({
  params,
}: {
  params: Promise<{ examId: string }>;
}) {
  await requireStaff();
  const { examId } = await params;

  if (!isValidUuid(examId)) {
    notFound();
  }

  const data = await fetchAdminExamLiveMonitorData(examId);
  if (!data) {
    notFound();
  }

  const { exam, rows, serverNowMs } = data;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href={`/admin/exams/${exam.id}`}
          className="inline-flex min-h-[44px] items-center text-sm font-medium text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          &larr; Back to Exam Details
        </Link>

        <PageHeader
          className="mt-1 mb-0"
          eyebrow={`${exam.className} (${exam.academicYear})`}
          title={`${exam.title} — Live Monitor`}
          description={`Window: ${exam.opensLabel} to ${exam.closesLabel} · Duration: ${exam.durationMinutes} min`}
          actions={<Badge variant={exam.badgeVariant}>{exam.statusLabel}</Badge>}
        />
      </div>

      <LiveExamMonitor
        examId={exam.id}
        initialRows={rows}
        initialServerNowMs={serverNowMs}
      />
    </div>
  );
}

export default function AdminExamLivePage({
  params,
}: {
  params: Promise<{ examId: string }>;
}) {
  return (
    <Suspense fallback={<ListSkeleton rows={6} />}>
      <LiveExamMonitorContent params={params} />
    </Suspense>
  );
}
