import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { StudentNoteButton } from "@/app/(student)/notes/StudentNoteButton";
import { NextExamCountdown } from "@/app/(student)/home/NextExamCountdown";
import { Badge, Button, Card, HomeDashboardSkeleton, PageHeader } from "@/components/ui";
import { requireStudent } from "@/lib/auth/session";
import { COLLEGE_NAME } from "@/lib/constants";
import { fetchStudentHomeData } from "@/lib/student/dashboard-queries";

export const metadata: Metadata = {
  title: `Home — ${COLLEGE_NAME}`,
};

async function StudentHomeContent() {
  const profile = await requireStudent();
  const homeData = await fetchStudentHomeData();

  const firstName =
    profile.full_name.trim().split(/\s+/)[0] || profile.full_name;
  const { nextExam, latestMarks, recentNotes } = homeData;

  return (
    <>
      <PageHeader
        eyebrow={profile.student_code ?? "Student"}
        title={`Welcome, ${firstName}`}
        description="Your next scheduled exam, latest marks, and newest class notes."
      />

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-[1.4fr_1fr]">
        {/* Next Exam Card — full width across all breakpoints */}
        <Card className="border-l-[3px] border-l-accent md:col-span-2">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Next exam
                </p>
                {nextExam ? (
                  <>
                    <Badge variant="neutral">
                      {nextExam.className} ({nextExam.academicYear})
                    </Badge>
                    {nextExam.actionKind === "continue" ? (
                      <Badge variant="accent">In progress</Badge>
                    ) : nextExam.actionKind === "start" ? (
                      <Badge variant="accent">Open now</Badge>
                    ) : (
                      <Badge variant="teal">Upcoming</Badge>
                    )}
                  </>
                ) : null}
              </div>

              {nextExam ? (
                <>
                  <h2 className="mt-1.5 text-lg font-semibold text-ink sm:text-xl">
                    {nextExam.title}
                  </h2>
                  <p className="mt-1 text-[13px] text-muted">
                    {nextExam.actionKind === "upcoming"
                      ? `Opens ${nextExam.opensLabel} · ${nextExam.durationMinutes} min`
                      : `Closes ${nextExam.closesLabel} · ${nextExam.durationMinutes} min`}
                  </p>
                  <NextExamCountdown
                    targetIso={
                      nextExam.actionKind === "upcoming"
                        ? nextExam.opensAt
                        : nextExam.closesAt
                    }
                    initialServerNowMs={homeData.serverNowMs}
                    mode={nextExam.actionKind === "upcoming" ? "upcoming" : "open"}
                  />
                </>
              ) : (
                <>
                  <h2 className="mt-2 text-xl font-semibold text-ink">
                    No upcoming or open exams
                  </h2>
                  <p className="mt-1 text-sm text-muted">
                    Published exams for your classes will appear here.
                  </p>
                </>
              )}
            </div>

            <div className="shrink-0">
              {nextExam ? (
                nextExam.actionKind === "continue" ? (
                  <Link
                    href={`/exams/${nextExam.attemptId}`}
                    className="inline-flex min-h-[44px] w-full items-center justify-center rounded-[10px] border border-accent bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:opacity-92 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:w-auto"
                  >
                    Continue
                  </Link>
                ) : nextExam.actionKind === "start" ? (
                  <Link
                    href={`/exams/start/${nextExam.examId}`}
                    className="inline-flex min-h-[44px] w-full items-center justify-center rounded-[10px] border border-accent bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:opacity-92 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:w-auto"
                  >
                    Start exam
                  </Link>
                ) : (
                  <Button
                    variant="secondary"
                    disabled
                    className="w-full sm:w-auto"
                  >
                    Opens {nextExam.opensLabel}
                  </Button>
                )
              ) : (
                <Link
                  href="/exams"
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-[10px] border border-line bg-white px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:w-auto"
                >
                  View all exams
                </Link>
              )}
            </div>
          </div>
        </Card>

        {/* Latest Marks Card (1.4fr on desktop) */}
        <Card className="flex flex-col gap-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold text-ink">Latest marks</h2>
            <Link
              href="/marks"
              className="inline-flex min-h-[44px] items-center text-sm font-medium text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              View all
            </Link>
          </div>

          {latestMarks.length === 0 ? (
            <p className="rounded-[10px] border border-line bg-bg px-4 py-5 text-sm text-muted">
              Your online MCQ results and paper-exam marks will appear here once
              recorded.
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {latestMarks.map((item) => {
                const inner = (
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant={item.type === "Online" ? "teal" : "neutral"}
                        >
                          {item.type}
                        </Badge>
                        <span className="text-xs text-muted">
                          {item.shortDateLabel}
                        </span>
                      </div>
                      <p className="mt-1.5 truncate font-medium text-ink">
                        {item.title}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-muted">
                        {item.className}
                      </p>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="font-display text-2xl font-bold text-ink">
                        {item.isAbsent ? "Absent" : `${item.percentageLabel}%`}
                      </p>
                      <p className="text-xs text-muted">{item.detailLabel}</p>
                    </div>
                  </div>
                );

                return (
                  <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                    {item.type === "Online" && item.attemptId ? (
                      <Link
                        href={`/exams/${item.attemptId}/result`}
                        className="block rounded-[10px] p-1.5 -m-1.5 transition-colors hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        {inner}
                      </Link>
                    ) : (
                      inner
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {/* New Notes Card (1fr on desktop) */}
        <Card className="flex flex-col gap-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold text-ink">New notes</h2>
            <Link
              href="/notes"
              className="inline-flex min-h-[44px] items-center text-sm font-medium text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              View all
            </Link>
          </div>

          {recentNotes.length === 0 ? (
            <p className="rounded-[10px] border border-line bg-bg px-4 py-5 text-sm text-muted">
              PDF notes uploaded by your teacher for your classes will appear
              here.
            </p>
          ) : (
            <div className="flex flex-col gap-2.5">
              {recentNotes.map((note) => (
                <StudentNoteButton
                  key={note.id}
                  note={{
                    id: note.id,
                    title: note.title,
                    fileSizeLabel: note.fileSizeLabel,
                    uploadedDateLabel: `${note.className} · ${note.uploadedDateLabel}`,
                  }}
                />
              ))}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}

export default function StudentHomePage() {
  return (
    <Suspense fallback={<HomeDashboardSkeleton />}>
      <StudentHomeContent />
    </Suspense>
  );
}
