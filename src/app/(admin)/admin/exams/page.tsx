import { Suspense } from "react";
import type { Metadata } from "next";
import { NavIcon } from "@/components/layout/NavIcons";
import { EmptyState, ListSkeleton, PageHeader } from "@/components/ui";
import { fetchAdminExamsListData } from "@/lib/admin/exams-queries";
import { requireAdmin } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { CreateExamCard } from "./CreateExamCard";
import { ExamListRowCard } from "./ExamListRowCard";

export const metadata: Metadata = {
  title: `Exams — ${COLLEGE_NAME}`,
};

async function AdminExamsContent() {
  await requireAdmin();
  const { classes, exams, defaultOpensLocal, defaultClosesLocal } =
    await fetchAdminExamsListData();

  return (
    <div className="flex flex-col gap-6">
      <CreateExamCard
        classes={classes}
        defaultOpensLocal={defaultOpensLocal}
        defaultClosesLocal={defaultClosesLocal}
      />

      {exams.length === 0 ? (
        <EmptyState
          icon={<NavIcon name="exams" />}
          title="No exams created yet"
          description="Create a draft exam above, add or bulk-upload MCQ questions, and publish when ready."
        />
      ) : (
        <div className="flex flex-col gap-3">
          {exams.map((exam) => (
            <ExamListRowCard key={exam.id} exam={exam} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function AdminExamsPage() {
  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Exams"
        description="Schedule online MCQ exams in Asia/Colombo time, manage question banks, and control publishing."
      />
      <Suspense fallback={<ListSkeleton rows={3} label="Loading exams" />}>
        <AdminExamsContent />
      </Suspense>
    </>
  );
}
