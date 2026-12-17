import { Suspense } from "react";
import type { Metadata } from "next";
import { ListSkeleton, PageHeader } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { createClient } from "@/lib/supabase/server";
import type { ClassOption } from "./CreateStudentCard";
import type { StudentDirectoryRow } from "./StudentsDirectoryCard";
import { StudentsTabs, type StudentsTab } from "./StudentsTabs";

export const metadata: Metadata = {
  title: `Students — ${COLLEGE_NAME}`,
};

interface RawStudentRow {
  id: string;
  full_name: string;
  student_code: string | null;
  is_active: boolean;
  enrollments: Array<{
    classes: {
      id: string;
      name: string;
      academic_year: number;
    } | null;
  }> | null;
}

async function StudentsContent({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  await requireAdmin();
  const [{ tab }, supabase] = await Promise.all([searchParams, createClient()]);
  const initialTab: StudentsTab = tab === "create" ? "create" : "directory";

  const [studentsRes, classesRes] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "id, full_name, student_code, is_active, enrollments(classes(id, name, academic_year))"
      )
      .eq("role", "student")
      .order("student_code", { ascending: false }),
    supabase
      .from("classes")
      .select("id, name, academic_year")
      .order("academic_year", { ascending: false })
      .order("name", { ascending: true }),
  ]);

  if (studentsRes.error || classesRes.error) {
    throw new Error("Failed to load students or classes.");
  }

  const classes: ClassOption[] = classesRes.data ?? [];
  const rawStudents = (studentsRes.data ?? []) as unknown as RawStudentRow[];

  const students: StudentDirectoryRow[] = rawStudents.map((row) => ({
    id: row.id,
    full_name: row.full_name,
    student_code: row.student_code,
    is_active: row.is_active,
    classes: (row.enrollments ?? [])
      .map((en) => en.classes)
      .filter(
        (cls): cls is { id: string; name: string; academic_year: number } =>
          cls !== null
      ),
  }));

  return (
    <StudentsTabs
      initialTab={initialTab}
      students={students}
      classes={classes}
    />
  );
}

export default function AdminStudentsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Students"
        description="Create student accounts, print one-time login slips, and manage class enrollments."
      />
      <Suspense fallback={<ListSkeleton rows={4} label="Loading students" />}>
        <StudentsContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}
