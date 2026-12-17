import { Suspense } from "react";
import type { Metadata } from "next";
import { ListSkeleton, PageHeader } from "@/components/ui";
import { fetchAdminAnalyticsPageData } from "@/lib/admin/analytics-queries";
import { requireAdmin } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { isValidUuid } from "@/lib/utils/uuid";
import { AdminAnalyticsView } from "./AdminAnalyticsView";

export const metadata: Metadata = {
  title: `Analytics — ${COLLEGE_NAME}`,
};

async function AdminAnalyticsContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdmin();
  const resolved = await searchParams;

  const rawClassId = Array.isArray(resolved.classId)
    ? resolved.classId[0]
    : resolved.classId;
  const classId =
    typeof rawClassId === "string" && isValidUuid(rawClassId)
      ? rawClassId
      : null;

  const rawExamId = Array.isArray(resolved.examId)
    ? resolved.examId[0]
    : resolved.examId;
  const examId =
    typeof rawExamId === "string" && isValidUuid(rawExamId) ? rawExamId : null;

  const data = await fetchAdminAnalyticsPageData({ classId, examId });

  return <AdminAnalyticsView {...data} />;
}

export default function AdminAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics"
        description="Class trends, at-risk student alerts, score distributions, and per-question item analysis."
      />
      <Suspense fallback={<ListSkeleton rows={5} />}>
        <AdminAnalyticsContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
