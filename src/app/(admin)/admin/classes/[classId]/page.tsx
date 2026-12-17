import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, PageHeader, Spinner } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { createClient } from "@/lib/supabase/server";
import { isValidUuid } from "@/lib/utils/uuid";
import type { CandidateStudent } from "./AddStudentsToClassCard";
import { ClassDetailTabs, type ClassDetailTab } from "./ClassDetailTabs";
import type { EnrolledStudentRow } from "./EnrolledStudentsCard";

export const metadata: Metadata = {
  title: `Class Details — ${COLLEGE_NAME}`,
};

interface ClassDetailRow {
  id: string;
  name: string;
  academic_year: number;
  is_archived: boolean;
}

interface EnrollmentJoinRow {
  student_id: string;
  profiles: {
    id: string;
    full_name: string;
    student_code: string | null;
    is_active: boolean;
  } | null;
}

async function ClassDetailContent({
  params,
  searchParams,
}: {
  params: Promise<{ classId: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  await requireAdmin();
  const [{ classId }, resolvedSearchParams] = await Promise.all([
    params,
    searchParams,
  ]);
  const rawTab = resolvedSearchParams.tab;
  const initialTab: ClassDetailTab =
    rawTab === "add" || rawTab === "settings" ? rawTab : "enrolled";

  if (!isValidUuid(classId)) {
    notFound();
  }

  const supabase = await createClient();

  const [classRes, enrolledRes, activeStudentsRes] = await Promise.all([
    supabase
      .from("classes")
      .select("id, name, academic_year, is_archived")
      .eq("id", classId)
      .maybeSingle<ClassDetailRow>(),
    supabase
      .from("enrollments")
      .select("student_id, profiles(id, full_name, student_code, is_active)")
      .eq("class_id", classId),
    supabase
      .from("profiles")
      .select("id, full_name, student_code")
      .eq("role", "student")
      .eq("is_active", true)
      .order("student_code", { ascending: true }),
  ]);

  if (classRes.error) {
    throw new Error("Failed to load class details.");
  }

  if (!classRes.data) {
    notFound();
  }

  if (enrolledRes.error || activeStudentsRes.error) {
    throw new Error("Failed to load student enrollments.");
  }

  const cls = classRes.data;
  const rawEnrollments = (enrolledRes.data ??
    []) as unknown as EnrollmentJoinRow[];

  const enrolledStudents: EnrolledStudentRow[] = rawEnrollments
    .map((row) => row.profiles)
    .filter((p): p is EnrolledStudentRow => p !== null)
    .sort((a, b) =>
      (a.student_code ?? "").localeCompare(b.student_code ?? "")
    );

  const enrolledIdSet = new Set(enrolledStudents.map((s) => s.id));
  const availableStudents: CandidateStudent[] = (
    activeStudentsRes.data ?? []
  ).filter((s) => !enrolledIdSet.has(s.id));

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href="/admin/classes"
          className="inline-flex min-h-[44px] items-center text-sm font-medium text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          &larr; Back to Classes
        </Link>

        <PageHeader
          className="mt-1 mb-0"
          eyebrow="Class"
          title={cls.name}
          actions={
            <div className="flex items-center gap-2">
              <Badge variant="ink">{cls.academic_year}</Badge>
              {cls.is_archived ? <Badge variant="muted">Archived</Badge> : null}
            </div>
          }
        />
      </div>

      <ClassDetailTabs
        initialTab={initialTab}
        classId={cls.id}
        className={cls.name}
        academicYear={cls.academic_year}
        isArchived={cls.is_archived}
        enrolledStudents={enrolledStudents}
        availableStudents={availableStudents}
      />
    </div>
  );
}

export default function AdminClassDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ classId: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[40vh] items-center justify-center text-teal">
          <Spinner size="md" label="Loading class details" />
        </div>
      }
    >
      <ClassDetailContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
