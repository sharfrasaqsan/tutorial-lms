import { Suspense } from "react";
import type { Metadata } from "next";
import { ListSkeleton, PageHeader } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { createClient } from "@/lib/supabase/server";
import { getCurrentColomboYear } from "@/lib/utils/datetime";
import { ClassesTabs, type ClassesTab } from "./ClassesTabs";
import type { ClassListItem } from "./ClassRowCard";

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

async function ClassesContent({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  await requireAdmin();
  const [{ tab }, supabase] = await Promise.all([searchParams, createClient()]);
  const initialTab: ClassesTab = tab === "create" ? "create" : "list";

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
    <ClassesTabs
      initialTab={initialTab}
      classes={classes}
      defaultYear={defaultYear}
    />
  );
}

export default function AdminClassesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Classes"
        description="Create, rename, and organize classes by academic year, and manage student enrollments."
      />
      <Suspense fallback={<ListSkeleton rows={3} label="Loading classes" />}>
        <ClassesContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}
