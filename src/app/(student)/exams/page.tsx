import { Suspense } from "react";
import type { Metadata } from "next";
import { NavIcon } from "@/components/layout/NavIcons";
import { EmptyState, ListSkeleton, PageHeader } from "@/components/ui";
import { requireStudent } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { fetchStudentExamsSections } from "@/lib/student/exams-queries";
import { StudentExamsTabs } from "./StudentExamsTabs";

export const metadata: Metadata = {
  title: `Exams — ${COLLEGE_NAME}`,
};

async function StudentExamsContent() {
  await requireStudent();
  const { openNow, upcoming, past } = await fetchStudentExamsSections();

  const totalCount = openNow.length + upcoming.length + past.length;
  if (totalCount === 0) {
    return (
      <EmptyState
        icon={<NavIcon name="exams" />}
        title="No exams published yet"
        description="Scheduled online MCQ exams for your enrolled classes will appear here with Asia/Colombo opening and closing times."
      />
    );
  }

  return (
    <StudentExamsTabs
      openNow={openNow}
      upcoming={upcoming}
      past={past}
    />
  );
}

export default function StudentExamsPage() {
  return (
    <>
      <PageHeader
        title="Exams"
        description="All dates and times are shown in Sri Lanka time (Asia/Colombo)."
      />
      <Suspense fallback={<ListSkeleton rows={3} label="Loading exams" />}>
        <StudentExamsContent />
      </Suspense>
    </>
  );
}
