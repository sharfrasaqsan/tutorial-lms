import { Suspense } from "react";
import type { Metadata } from "next";
import { ListSkeleton, PageHeader } from "@/components/ui";
import { fetchAdminMarksOverviewData } from "@/lib/admin/marks-queries";
import { requireAdmin } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { getCurrentColomboDateInput } from "@/lib/utils/datetime";
import { isValidUuid } from "@/lib/utils/uuid";
import { AdminMarksWorkspace } from "./AdminMarksWorkspace";

export const metadata: Metadata = {
  title: `Marks — ${COLLEGE_NAME}`,
};

async function AdminMarksContent({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; examId?: string }>;
}) {
  await requireAdmin();
  const params = await searchParams;
  const activeTab = params.tab === "paper" ? "paper" : "online";
  const requestedExamId =
    params.examId && isValidUuid(params.examId) ? params.examId : undefined;

  const data = await fetchAdminMarksOverviewData(activeTab, requestedExamId);
  const defaultDate = getCurrentColomboDateInput();

  return (
    <AdminMarksWorkspace
      activeTab={activeTab}
      exams={data.exams}
      selectedExam={data.selectedExam}
      onlineRows={data.onlineRows}
      onlineStats={data.onlineStats}
      classesWithStudents={data.classesWithStudents}
      paperGroups={data.paperGroups}
      defaultDate={defaultDate}
    />
  );
}

export default function AdminMarksPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; examId?: string }>;
}) {
  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Marks"
        description="Inspect online MCQ results, reopen student attempts, export CSVs, and enter paper-exam marks."
      />
      <Suspense fallback={<ListSkeleton rows={3} label="Loading marks" />}>
        <AdminMarksContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}
