import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ListSkeleton, PageHeader } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { logError } from "@/lib/log";
import { createClient } from "@/lib/supabase/server";
import { getCurrentColomboYear } from "@/lib/utils/datetime";
import {
  RolloverWizard,
  type RolloverSourceClass,
} from "./RolloverWizard";

export const metadata: Metadata = {
  title: `Academic-Year Rollover — ${COLLEGE_NAME}`,
};

async function RolloverContent() {
  await requireAdmin();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("classes")
    .select(
      "id, name, academic_year, enrollments(profiles(id, full_name, student_code, role, is_active))"
    )
    .eq("is_archived", false)
    .order("academic_year", { ascending: false })
    .order("name", { ascending: true });

  if (error) {
    await logError("admin.classes.rollover.load", error);
    throw new Error("Failed to load active classes for rollover.");
  }

  const raw = (data ?? []) as unknown as Array<{
    id: string;
    name: string;
    academic_year: number;
    enrollments: Array<{
      profiles: {
        id: string;
        full_name: string;
        student_code: string | null;
        role: string;
        is_active: boolean;
      } | null;
    }>;
  }>;

  const classes: RolloverSourceClass[] = raw.map((c) => ({
    id: c.id,
    name: c.name,
    academicYear: c.academic_year,
    students: (c.enrollments ?? [])
      .map((e) => e.profiles)
      .filter(
        (
          p
        ): p is {
          id: string;
          full_name: string;
          student_code: string | null;
          role: string;
          is_active: boolean;
        } => p !== null && p.role === "student" && p.is_active
      )
      .map((p) => ({
        id: p.id,
        fullName: p.full_name,
        studentCode: p.student_code ?? "—",
      })),
  }));

  return (
    <RolloverWizard
      classes={classes}
      defaultTargetYear={getCurrentColomboYear() + 1}
    />
  );
}

export default function AdminClassesRolloverPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href="/admin/classes"
          className="inline-flex min-h-[44px] items-center text-sm font-medium text-muted hover:text-ink"
        >
          &larr; Back to Classes
        </Link>
        <PageHeader
          className="mt-1 mb-0"
          eyebrow="Administration"
          title="Academic-Year Rollover"
          description="Archive completed classes, create next-year classes, and bulk-enrol active students in one atomic transaction."
        />
      </div>
      <Suspense fallback={<ListSkeleton rows={4} />}>
        <RolloverContent />
      </Suspense>
    </div>
  );
}
