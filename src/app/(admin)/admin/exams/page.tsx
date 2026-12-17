import { Suspense } from "react";
import type { Metadata } from "next";
import { ListSkeleton, PageHeader } from "@/components/ui";
import { fetchAdminExamsListData } from "@/lib/admin/exams-queries";
import { requireStaff } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { parsePaginationParams } from "@/lib/utils/pagination";
import { AdminExamsTabs, type AdminExamsTab } from "./AdminExamsTabs";

export const metadata: Metadata = {
  title: `Exams — ${COLLEGE_NAME}`,
};

async function AdminExamsContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireStaff();
  const resolved = await searchParams;
  const rawTab = Array.isArray(resolved.tab) ? resolved.tab[0] : resolved.tab;
  const initialTab: AdminExamsTab = rawTab === "create" ? "create" : "list";
  const { page, pageSize, from, to } = parsePaginationParams(resolved, 25);

  const { classes, exams, totalExams, defaultOpensLocal, defaultClosesLocal } =
    await fetchAdminExamsListData({ from, to });

  return (
    <AdminExamsTabs
      initialTab={initialTab}
      classes={classes}
      exams={exams}
      totalExams={totalExams}
      currentPage={page}
      pageSize={pageSize}
      defaultOpensLocal={defaultOpensLocal}
      defaultClosesLocal={defaultClosesLocal}
    />
  );
}

export default function AdminExamsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Exams"
        description="Schedule online MCQ exams in Asia/Colombo time, manage question banks, and control publishing."
      />
      <Suspense fallback={<ListSkeleton rows={3} label="Loading exams" />}>
        <AdminExamsContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}
