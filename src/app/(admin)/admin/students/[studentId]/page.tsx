import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, PageHeader, Spinner } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { fetchStudentCombinedMarksForAdmin } from "@/lib/admin/marks-queries";
import { createClient } from "@/lib/supabase/server";
import { formatColomboDate } from "@/lib/utils/datetime";
import { isValidUuid } from "@/lib/utils/uuid";
import type { ClassOption } from "../CreateStudentCard";
import { StudentEnrollmentsCard } from "./StudentEnrollmentsCard";
import { StudentMarksHistoryCard } from "./StudentMarksHistoryCard";
import { StudentPasswordResetCard } from "./StudentPasswordResetCard";
import { StudentProfileNameCard } from "./StudentProfileNameCard";
import { StudentStatusCard } from "./StudentStatusCard";

export const metadata: Metadata = {
  title: `Student Details — ${COLLEGE_NAME}`,
};

interface StudentDetailRow {
  id: string;
  role: "admin" | "student";
  full_name: string;
  student_code: string | null;
  is_active: boolean;
  created_at: string;
}

interface EnrollmentClassJoin {
  class_id: string;
  classes: ClassOption | null;
}

async function StudentDetailContent({
  params,
}: {
  params: Promise<{ studentId: string }>;
}) {
  await requireAdmin();
  const { studentId } = await params;

  if (!isValidUuid(studentId)) {
    notFound();
  }

  const supabase = await createClient();

  const [studentRes, enrollmentsRes, allClassesRes, combinedMarks] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("id, role, full_name, student_code, is_active, created_at")
        .eq("id", studentId)
        .eq("role", "student")
        .maybeSingle<StudentDetailRow>(),
      supabase
        .from("enrollments")
        .select("class_id, classes(id, name, academic_year)")
        .eq("student_id", studentId),
      supabase
        .from("classes")
        .select("id, name, academic_year")
        .order("academic_year", { ascending: false })
        .order("name", { ascending: true }),
      fetchStudentCombinedMarksForAdmin(studentId),
    ]);

  if (studentRes.error) {
    throw new Error("Failed to load student profile.");
  }

  if (!studentRes.data) {
    notFound();
  }

  if (enrollmentsRes.error || allClassesRes.error) {
    throw new Error("Failed to load student class enrollments.");
  }

  const student = studentRes.data;
  const rawEnrollments = (enrollmentsRes.data ??
    []) as unknown as EnrollmentClassJoin[];

  const enrolledClasses: ClassOption[] = rawEnrollments
    .map((en) => en.classes)
    .filter((cls): cls is ClassOption => cls !== null)
    .sort((a, b) => b.academic_year - a.academic_year || a.name.localeCompare(b.name));

  const enrolledIds = new Set(enrolledClasses.map((c) => c.id));
  const availableClasses: ClassOption[] = (allClassesRes.data ?? []).filter(
    (cls) => !enrolledIds.has(cls.id)
  );

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href="/admin/students"
          className="inline-flex min-h-[44px] items-center text-sm font-medium text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          &larr; Back to Students
        </Link>

        <PageHeader
          className="mt-1 mb-0"
          eyebrow={student.student_code ?? "Student"}
          title={student.full_name}
          actions={
            <Badge variant={student.is_active ? "teal" : "muted"}>
              {student.is_active ? "Active" : "Inactive"}
            </Badge>
          }
        />
      </div>

      <StudentProfileNameCard
        studentId={student.id}
        initialFullName={student.full_name}
        studentCode={student.student_code ?? "—"}
        createdDateLabel={formatColomboDate(student.created_at)}
      />

      <StudentEnrollmentsCard
        studentId={student.id}
        enrolledClasses={enrolledClasses}
        availableClasses={availableClasses}
      />

      <StudentMarksHistoryCard marks={combinedMarks} />

      <StudentPasswordResetCard studentId={student.id} />

      <StudentStatusCard
        studentId={student.id}
        isActive={student.is_active}
      />
    </div>
  );
}

export default function AdminStudentDetailPage({
  params,
}: {
  params: Promise<{ studentId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[40vh] items-center justify-center text-teal">
          <Spinner size="md" label="Loading student details" />
        </div>
      }
    >
      <StudentDetailContent params={params} />
    </Suspense>
  );
}
