import { Suspense } from "react";
import type { Metadata } from "next";
import { NavIcon } from "@/components/layout/NavIcons";
import { EmptyState, ListSkeleton, PageHeader } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { createClient } from "@/lib/supabase/server";
import { getCurrentColomboYear } from "@/lib/utils/datetime";
import { ClassRowCard, type ClassListItem } from "./ClassRowCard";
import { CreateClassForm } from "./CreateClassForm";

export const metadata: Metadata = {
  title: `Classes — ${COLLEGE_NAME}`,
};

interface RawClassRow {
  id: string;
  name: string;
  academic_year: number;
  enrollments: Array<{ count: number }> | null;
  exams: Array<{ count: number }> | null;
}

async function ClassesContent() {
  await requireAdmin();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("classes")
    .select("id, name, academic_year, enrollments(count), exams(count)")
    .order("academic_year", { ascending: false })
    .order("name", { ascending: true });

  const defaultYear = getCurrentColomboYear();

  if (error) {
    throw new Error("Failed to load classes.");
  }

  const rows = (data ?? []) as unknown as RawClassRow[];
  const classes: ClassListItem[] = rows.map((row) => ({
    id: row.id,
    name: row.name,
    academic_year: row.academic_year,
    enrolledCount: row.enrollments?.[0]?.count ?? 0,
    examCount: row.exams?.[0]?.count ?? 0,
  }));

  return (
    <div className="flex flex-col gap-6">
      <CreateClassForm defaultYear={defaultYear} />

      {classes.length === 0 ? (
        <EmptyState
          icon={<NavIcon name="classes" />}
          title="No classes created yet"
          description="Create your first class above (for example, Grade 10 Science) to begin enrolling students."
        />
      ) : (
        <div className="flex flex-col gap-3">
          {classes.map((item) => (
            <ClassRowCard key={item.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function AdminClassesPage() {
  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Classes"
        description="Create, rename, and organize classes by academic year, and manage student enrollments."
      />
      <Suspense fallback={<ListSkeleton rows={3} label="Loading classes" />}>
        <ClassesContent />
      </Suspense>
    </>
  );
}
