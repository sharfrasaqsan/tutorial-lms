import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import {
  Badge,
  Card,
  HomeDashboardSkeleton,
  PageHeader,
} from "@/components/ui";
import { requireAdmin } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { createClient } from "@/lib/supabase/server";
import { formatColomboDateTime } from "@/lib/utils/datetime";

export const metadata: Metadata = {
  title: `Dashboard — ${COLLEGE_NAME}`,
};

interface RecentSubmissionRow {
  id: string;
  exam_id: string;
  submitted_at: string;
  correct_count: number | null;
  total_questions: number | null;
  profiles: {
    full_name: string;
    student_code: string | null;
  } | null;
  exams: {
    title: string;
  } | null;
}

async function AdminDashboardContent() {
  await requireAdmin();
  const supabase = await createClient();
  const nowIso = new Date().toISOString();

  const [
    studentsRes,
    classesRes,
    activeExamsRes,
    notesRes,
    recentAttemptsRes,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "student")
      .eq("is_active", true),
    supabase.from("classes").select("id", { count: "exact", head: true }),
    supabase
      .from("exams")
      .select("id", { count: "exact", head: true })
      .eq("is_published", true)
      .gt("closes_at", nowIso),
    supabase.from("notes").select("id", { count: "exact", head: true }),
    supabase
      .from("attempts")
      .select(
        "id, exam_id, submitted_at, correct_count, total_questions, profiles(full_name, student_code), exams(title)"
      )
      .not("submitted_at", "is", null)
      .order("submitted_at", { ascending: false })
      .limit(5),
  ]);

  if (
    studentsRes.error ||
    classesRes.error ||
    activeExamsRes.error ||
    notesRes.error ||
    recentAttemptsRes.error
  ) {
    throw new Error("Failed to load dashboard overview.");
  }

  const stats = [
    {
      label: "Active students",
      value: studentsRes.count ?? 0,
      href: "/admin/students",
    },
    {
      label: "Classes",
      value: classesRes.count ?? 0,
      href: "/admin/classes",
    },
    {
      label: "Open / scheduled exams",
      value: activeExamsRes.count ?? 0,
      href: "/admin/exams",
    },
    {
      label: "PDF notes",
      value: notesRes.count ?? 0,
      href: "/admin/notes",
    },
  ];

  const recentSubmissions = (recentAttemptsRes.data ??
    []) as unknown as RecentSubmissionRow[];

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((item) => (
          <Link
            key={item.label}
            href={item.href}
            className="group rounded-card border border-line bg-white p-3.5 shadow-[0_1px_2px_rgba(15,27,45,0.03)] transition-colors hover:border-ink/35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:p-4"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
              {item.label}
            </p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums text-ink group-hover:text-accent">
              {item.value}
            </p>
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card className="flex flex-col gap-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold text-ink">
              Recent exam submissions
            </h2>
            <Link
              href="/admin/marks?tab=online"
              className="inline-flex min-h-[44px] items-center text-sm font-medium text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              View all marks
            </Link>
          </div>

          {recentSubmissions.length === 0 ? (
            <p className="rounded-[10px] border border-line bg-bg px-4 py-5 text-sm text-muted">
              No students have submitted an online exam yet.
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {recentSubmissions.map((row) => {
                const correct = row.correct_count ?? 0;
                const total = row.total_questions ?? 0;
                const pct =
                  total > 0 ? ((correct * 100) / total).toFixed(1) : "0.0";

                return (
                  <li key={row.id} className="py-3 first:pt-0 last:pb-0">
                    <Link
                      href={`/admin/marks?tab=online&examId=${encodeURIComponent(row.exam_id)}`}
                      className="-m-1.5 flex items-start justify-between gap-3 rounded-[10px] p-1.5 transition-colors hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="ink">
                            {row.profiles?.student_code ?? "Student"}
                          </Badge>
                          <span className="truncate text-sm font-medium text-ink">
                            {row.profiles?.full_name ?? "Student"}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-sm text-muted">
                          {row.exams?.title ?? "Online Exam"}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          {formatColomboDateTime(row.submitted_at)}
                        </p>
                      </div>

                      <div className="shrink-0 text-right">
                        <p className="font-display text-lg font-bold tabular-nums text-ink">
                          {pct}%
                        </p>
                        <p className="text-[11px] tabular-nums text-muted">
                          {correct} / {total}
                        </p>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card className="flex flex-col gap-2.5">
          <h2 className="text-base font-semibold text-ink">Quick actions</h2>
          <div className="flex flex-col gap-2">
            <Link
              href="/admin/students"
              className="flex min-h-[44px] items-center justify-between rounded-[9px] border border-line bg-white px-3.5 py-2 text-[13px] font-medium text-ink transition-colors hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:min-h-[38px]"
            >
              <span>Create student account</span>
              <span className="text-accent">&rarr;</span>
            </Link>
            <Link
              href="/admin/exams"
              className="flex min-h-[44px] items-center justify-between rounded-[9px] border border-line bg-white px-3.5 py-2 text-[13px] font-medium text-ink transition-colors hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:min-h-[38px]"
            >
              <span>Schedule MCQ exam</span>
              <span className="text-accent">&rarr;</span>
            </Link>
            <Link
              href="/admin/notes"
              className="flex min-h-[44px] items-center justify-between rounded-[9px] border border-line bg-white px-3.5 py-2 text-[13px] font-medium text-ink transition-colors hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:min-h-[38px]"
            >
              <span>Upload PDF notes</span>
              <span className="text-accent">&rarr;</span>
            </Link>
            <Link
              href="/admin/marks?tab=paper"
              className="flex min-h-[44px] items-center justify-between rounded-[9px] border border-line bg-white px-3.5 py-2 text-[13px] font-medium text-ink transition-colors hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:min-h-[38px]"
            >
              <span>Enter paper-exam marks</span>
              <span className="text-accent">&rarr;</span>
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}

export default function AdminDashboardPage() {
  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Dashboard"
        description="Live overview of active students, classes, scheduled exams, and recent submissions."
      />
      <Suspense fallback={<HomeDashboardSkeleton />}>
        <AdminDashboardContent />
      </Suspense>
    </>
  );
}
