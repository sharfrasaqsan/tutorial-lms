import { Suspense } from "react";
import type { Metadata } from "next";
import { ListSkeleton, PageHeader } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { createClient } from "@/lib/supabase/server";
import { CreateStudentCard, type ClassOption } from "./CreateStudentCard";
import {
  StudentsDirectoryCard,
  type StudentDirectoryRow,
} from "./StudentsDirectoryCard";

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

async function StudentsContent() {
  await requireAdmin();
  const supabase = await createClient();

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
    <div className="flex flex-col gap-6">
      <CreateStudentCard classes={classes} />
      <StudentsDirectoryCard students={students} classes={classes} />
    </div>
  );
}

export default function AdminStudentsPage() {
  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Students"
        description="Create student accounts, print one-time login slips, and manage class enrollments."
      />
      <Suspense fallback={<ListSkeleton rows={4} label="Loading students" />}>
        <StudentsContent />
      </Suspense>
    </>
  );
}
