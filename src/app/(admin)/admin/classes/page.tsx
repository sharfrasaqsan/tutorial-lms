import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ListSkeleton, PageHeader } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { createClient } from "@/lib/supabase/server";
import { getCurrentColomboYear } from "@/lib/utils/datetime";
import { parsePaginationParams } from "@/lib/utils/pagination";
import { ClassesTabs, type ClassesTab } from "./ClassesTabs";
import type { ClassListItem } from "./ClassRowCard";

export const metadata: Metadata = {
  title: `Classes — ${COLLEGE_NAME}`,
};

interface RawClassRow {
  id: string;
  name: string;
  academic_year: number;
  is_archived: boolean;
  enrollments: Array<{ count: number }> | null;
  exams: Array<{ count: number }> | null;
}

async function ClassesContent({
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
  const initialTab: ClassesTab = rawTab === "create" ? "create" : "list";
  const rawShowArchived = Array.isArray(resolvedParams.showArchived)
    ? resolvedParams.showArchived[0]
    : resolvedParams.showArchived;
  const showArchived = rawShowArchived === "1";

  const { page, pageSize, from, to } = parsePaginationParams(resolvedParams, 25);

  let classesQuery = supabase
    .from("classes")
    .select(
      "id, name, academic_year, is_archived, enrollments(count), exams(count)",
      { count: "exact" }
    );

  if (!showArchived) {
    classesQuery = classesQuery.eq("is_archived", false);
  }

  const [classesRes, archivedCountRes] = await Promise.all([
    classesQuery
      .order("academic_year", { ascending: false })
      .order("name", { ascending: true })
      .range(from, to),
    supabase
      .from("classes")
      .select("id", { count: "exact", head: true })
      .eq("is_archived", true),
  ]);

  const defaultYear = getCurrentColomboYear();

  if (classesRes.error) {
    throw new Error("Failed to load classes.");
  }

  const rows = (classesRes.data ?? []) as unknown as RawClassRow[];
  const classes: ClassListItem[] = rows.map((row) => ({
    id: row.id,
    name: row.name,
    academic_year: row.academic_year,
    is_archived: row.is_archived,
    enrolledCount: row.enrollments?.[0]?.count ?? 0,
    examCount: row.exams?.[0]?.count ?? 0,
  }));

  return (
    <ClassesTabs
      initialTab={initialTab}
      classes={classes}
      totalClasses={classesRes.count ?? classes.length}
      archivedCount={archivedCountRes.count ?? 0}
      showArchived={showArchived}
      currentPage={page}
      pageSize={pageSize}
      defaultYear={defaultYear}
    />
  );
}

export default function AdminClassesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Classes"
        description="Create, rename, and organize classes by academic year, and manage student enrollments."
        actions={
          <Link
            href="/admin/classes/rollover"
            className="inline-flex min-h-[44px] items-center rounded-xl border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Academic-year rollover
          </Link>
        }
      />
      <Suspense fallback={<ListSkeleton rows={3} label="Loading classes" />}>
        <ClassesContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}
