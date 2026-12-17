import { Suspense } from "react";
import type { Metadata } from "next";
import { ListSkeleton, PageHeader } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { createClient } from "@/lib/supabase/server";
import { parsePaginationParams } from "@/lib/utils/pagination";
import { isValidUuid } from "@/lib/utils/uuid";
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
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdmin();
  const [resolvedParams, supabase] = await Promise.all([
    searchParams,
    createClient(),
  ]);

  const rawTab = Array.isArray(resolvedParams.tab)
    ? resolvedParams.tab[0]
    : resolvedParams.tab;
  const initialTab: StudentsTab =
    rawTab === "create"
      ? "create"
      : rawTab === "import"
        ? "import"
        : "directory";

  const rawClassId = Array.isArray(resolvedParams.classId)
    ? resolvedParams.classId[0]
    : resolvedParams.classId;
  const classFilter =
    rawClassId && isValidUuid(rawClassId) ? rawClassId : "all";

  const { page, pageSize, q, from, to } = parsePaginationParams(
    resolvedParams,
    25
  );

  // If filtering by class, resolve matching student IDs first via bounded query
  let classStudentIds: string[] | null = null;
  if (classFilter !== "all") {
    const { data: enRows, error: enErr } = await supabase
      .from("enrollments")
      .select("student_id")
      .eq("class_id", classFilter)
      .limit(5000);
    if (enErr) {
      throw new Error("Failed to filter students by class.");
    }
    classStudentIds = (enRows ?? []).map((r) => r.student_id);
  }

  let studentsQuery = supabase
    .from("profiles")
    .select(
      "id, full_name, student_code, is_active, enrollments(classes(id, name, academic_year))",
      { count: "exact" }
    )
    .eq("role", "student");

  if (q) {
    const safeQ = q.replaceAll(",", " ");
    studentsQuery = studentsQuery.or(
      `full_name.ilike.%${safeQ}%,student_code.ilike.%${safeQ}%`
    );
  }

  if (classStudentIds !== null) {
    if (classStudentIds.length === 0) {
      const { data: classesData, error: classesErr } = await supabase
        .from("classes")
        .select("id, name, academic_year")
        .eq("is_archived", false)
        .order("academic_year", { ascending: false })
        .order("name", { ascending: true });
      if (classesErr) {
        throw new Error("Failed to load classes.");
      }
      return (
        <StudentsTabs
          initialTab={initialTab}
          students={[]}
          totalStudents={0}
          currentPage={page}
          pageSize={pageSize}
          classes={classesData ?? []}
        />
      );
    }
    studentsQuery = studentsQuery.in("id", classStudentIds);
  }

  const [studentsRes, classesRes] = await Promise.all([
    studentsQuery
      .order("student_code", { ascending: false })
      .range(from, to),
    supabase
      .from("classes")
      .select("id, name, academic_year")
      .eq("is_archived", false)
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
      totalStudents={studentsRes.count ?? students.length}
      currentPage={page}
      pageSize={pageSize}
      classes={classes}
    />
  );
}

export default function AdminStudentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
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
