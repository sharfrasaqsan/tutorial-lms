import { Suspense } from "react";
import type { Metadata } from "next";
import { ListSkeleton, PageHeader } from "@/components/ui";
import { requireStudent } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import {
  fetchStudentMarksAndClasses,
  fetchStudentMarksTrend,
} from "@/lib/student/dashboard-queries";
import { StudentMarksView } from "./StudentMarksView";

export const metadata: Metadata = {
  title: `Marks — ${COLLEGE_NAME}`,
};

async function StudentMarksContent() {
  await requireStudent();
  const [{ classes, marks }, trendPoints] = await Promise.all([
    fetchStudentMarksAndClasses(),
    fetchStudentMarksTrend(),
  ]);

  return (
    <StudentMarksView
      classes={classes}
      marks={marks}
      trendPoints={trendPoints}
    />
  );
}

export default function StudentMarksPage() {
  return (
    <>
      <PageHeader
        title="Marks"
        description="Online MCQ exam results and paper-exam marks across your classes."
      />
      <Suspense fallback={<ListSkeleton rows={3} label="Loading marks" />}>
        <StudentMarksContent />
      </Suspense>
    </>
  );
}
