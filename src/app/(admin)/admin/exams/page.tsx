import { Suspense } from "react";
import type { Metadata } from "next";
import { ListSkeleton, PageHeader } from "@/components/ui";
import { fetchAdminExamsListData } from "@/lib/admin/exams-queries";
import { requireAdmin } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { AdminExamsTabs, type AdminExamsTab } from "./AdminExamsTabs";

export const metadata: Metadata = {
  title: `Exams — ${COLLEGE_NAME}`,
};

async function AdminExamsContent({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  await requireAdmin();
  const [{ tab }, { classes, exams, defaultOpensLocal, defaultClosesLocal }] =
    await Promise.all([searchParams, fetchAdminExamsListData()]);
  const initialTab: AdminExamsTab = tab === "create" ? "create" : "list";

  return (
    <AdminExamsTabs
      initialTab={initialTab}
      classes={classes}
      exams={exams}
      defaultOpensLocal={defaultOpensLocal}
      defaultClosesLocal={defaultClosesLocal}
    />
  );
}

export default function AdminExamsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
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
