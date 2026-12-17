import { Suspense } from "react";
import type { Metadata } from "next";
import { ListSkeleton, PageHeader } from "@/components/ui";
import { fetchAdminMarksOverviewData } from "@/lib/admin/marks-queries";
import { requireStaff } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { getCurrentColomboDateInput } from "@/lib/utils/datetime";
import { parsePaginationParams } from "@/lib/utils/pagination";
import { isValidUuid } from "@/lib/utils/uuid";
import { AdminMarksWorkspace } from "./AdminMarksWorkspace";

export const metadata: Metadata = {
  title: `Marks — ${COLLEGE_NAME}`,
};

async function AdminMarksContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireStaff();
  const params = await searchParams;
  const rawTab = Array.isArray(params.tab) ? params.tab[0] : params.tab;
  const activeTab = rawTab === "paper" ? "paper" : "online";
  const rawExamId = Array.isArray(params.examId)
    ? params.examId[0]
    : params.examId;
  const requestedExamId =
    rawExamId && isValidUuid(rawExamId) ? rawExamId : undefined;
  const { page, pageSize, from, to } = parsePaginationParams(params, 25);

  const data = await fetchAdminMarksOverviewData(activeTab, requestedExamId, {
    from,
    to,
  });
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
      paperTotalCount={data.paperTotalCount}
      paperPage={page}
      paperPageSize={pageSize}
      defaultDate={defaultDate}
    />
  );
}

export default function AdminMarksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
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
