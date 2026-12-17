"use client";

import { useId } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Badge, Card, EmptyState, RichMathText } from "@/components/ui";
import type {
  AnalyticsClassOption,
  AnalyticsExamOption,
  AtRiskStudentItem,
  ExamAnalyticsData,
  ExamTrendPoint,
  HistogramBucket,
} from "@/lib/admin/analytics-queries";

function ClassTrendChart({ points }: { points: ExamTrendPoint[] }) {
  if (points.length < 2) {
    return (
      <Card>
        <h2 className="text-lg font-semibold text-ink">
          Class average trend across exams
        </h2>
        <p className="mt-1.5 text-sm text-muted">
          At least 2 exams with submitted attempts are needed to plot the class
          average trend.
        </p>
      </Card>
    );
  }

  const width = 680;
  const height = 220;
  const padLeft = 42;
  const padRight = 20;
  const padTop = 18;
  const padBottom = 34;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;

  const coords = points.map((pt, idx) => {
    const x =
      points.length === 1
        ? padLeft + plotWidth / 2
        : padLeft + (idx / (points.length - 1)) * plotWidth;
    const clamped = Math.max(0, Math.min(100, Number(pt.avg_percent)));
    const y = padTop + ((100 - clamped) / 100) * plotHeight;
    return { x, y, pt };
  });

  const polyline = coords
    .map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(" ");

  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold text-ink">
          Class average trend across exams
        </h2>
        <span className="text-xs font-medium text-muted">
          {points.length} exams (average %)
        </span>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`Class average trend across ${points.length} exams`}
          className="h-auto w-full min-w-[340px]"
        >
          {[0, 50, 100].map((tick) => {
            const y = padTop + ((100 - tick) / 100) * plotHeight;
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#DDE1E8"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="#566274"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          <polyline
            fill="none"
            stroke="#1F6F78"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={polyline}
          />

          {coords.map(({ x, y, pt }) => (
            <g key={pt.exam_id}>
              <circle
                cx={x}
                cy={y}
                r="4.5"
                fill="#1F6F78"
                stroke="#FFFFFF"
                strokeWidth="1.5"
              >
                <title>
                  {`${pt.title} (${pt.opensLabel}): ${Number(pt.avg_percent).toFixed(1)}% avg (${pt.submitted_count} submitted)`}
                </title>
              </circle>
            </g>
          ))}

          <text
            x={padLeft}
            y={height - 10}
            textAnchor="start"
            fontSize="11"
            fill="#566274"
          >
            {points[0]?.opensLabel}
          </text>
          <text
            x={width - padRight}
            y={height - 10}
            textAnchor="end"
            fontSize="11"
            fill="#566274"
          >
            {points[points.length - 1]?.opensLabel}
          </text>
        </svg>
      </div>
    </Card>
  );
}

function ScoreHistogramChart({ buckets }: { buckets: HistogramBucket[] }) {
  const maxCount = Math.max(1, ...buckets.map((b) => b.count));
  const width = 680;
  const height = 210;
  const padLeft = 36;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 32;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;
  const slotWidth = plotWidth / Math.max(1, buckets.length);
  const barWidth = Math.max(16, slotWidth * 0.62);

  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold text-ink">
          Score distribution histogram
        </h3>
        <span className="text-xs font-medium text-muted">
          10-point percentage bands
        </span>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Score distribution histogram"
          className="h-auto w-full min-w-[340px]"
        >
          <line
            x1={padLeft}
            y1={padTop + plotHeight}
            x2={width - padRight}
            y2={padTop + plotHeight}
            stroke="#DDE1E8"
            strokeWidth="1"
          />
          {buckets.map((b, idx) => {
            const barHeight = (b.count / maxCount) * plotHeight;
            const x = padLeft + idx * slotWidth + (slotWidth - barWidth) / 2;
            const y = padTop + plotHeight - barHeight;
            return (
              <g key={b.bucket}>
                <rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={Math.max(2, barHeight)}
                  rx="4"
                  fill={b.count > 0 ? "#C23B1E" : "#DDE1E8"}
                >
                  <title>{`${b.bucket}%: ${b.count} students`}</title>
                </rect>
                {b.count > 0 && (
                  <text
                    x={x + barWidth / 2}
                    y={Math.max(padTop + 10, y - 4)}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight="600"
                    fill="#0F1B2D"
                  >
                    {b.count}
                  </text>
                )}
                <text
                  x={x + barWidth / 2}
                  y={height - 10}
                  textAnchor="middle"
                  fontSize="10.5"
                  fill="#566274"
                >
                  {b.bucket}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </Card>
  );
}

export function AdminAnalyticsView({
  classes,
  exams,
  selectedClassId,
  selectedExamId,
  examTrend,
  atRiskStudents,
  examAnalytics,
}: {
  classes: AnalyticsClassOption[];
  exams: AnalyticsExamOption[];
  selectedClassId: string | null;
  selectedExamId: string | null;
  examTrend: ExamTrendPoint[];
  atRiskStudents: AtRiskStudentItem[];
  examAnalytics: ExamAnalyticsData | null;
}) {
  const classSelectId = useId();
  const examSelectId = useId();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function updateQuery(nextClassId: string | null, nextExamId: string | null) {
    const params = new URLSearchParams(searchParams.toString());
    if (nextClassId) {
      params.set("classId", nextClassId);
    } else {
      params.delete("classId");
    }
    if (nextExamId) {
      params.set("examId", nextExamId);
    } else {
      params.delete("examId");
    }
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor={classSelectId}
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted"
            >
              Filter by class
            </label>
            <select
              id={classSelectId}
              value={selectedClassId ?? ""}
              onChange={(e) => updateQuery(e.target.value || null, null)}
              className="min-h-[44px] w-full rounded-[10px] border border-line bg-white px-3.5 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
            >
              <option value="">All active classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.academicYear})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor={examSelectId}
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted"
            >
              Exam item analysis
            </label>
            <select
              id={examSelectId}
              value={selectedExamId ?? ""}
              onChange={(e) =>
                updateQuery(selectedClassId, e.target.value || null)
              }
              className="min-h-[44px] w-full rounded-[10px] border border-line bg-white px-3.5 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
            >
              {exams.length === 0 ? (
                <option value="">No exams available</option>
              ) : (
                exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.title} — {ex.className} ({ex.opensLabel})
                  </option>
                ))
              )}
            </select>
          </div>
        </div>
      </Card>

      <ClassTrendChart points={examTrend} />

      <Card className="overflow-hidden p-0">
        <div className="border-b border-line px-4 py-3.5 sm:px-6">
          <h2 className="text-lg font-semibold text-ink">
            Students with &gt;15 point score drop
          </h2>
          <p className="text-xs text-muted">
            Latest submitted exam score compared against each student&apos;s own
            average (requires at least 2 submitted exams).
          </p>
        </div>

        {atRiskStudents.length === 0 ? (
          <div className="px-4 py-6 text-sm text-muted sm:px-6">
            No students currently show a drop greater than 15 percentage points.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-bg text-xs font-semibold uppercase tracking-wide text-muted">
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Class</th>
                  <th className="px-4 py-3">Latest exam</th>
                  <th className="px-4 py-3">Latest</th>
                  <th className="px-4 py-3">Average</th>
                  <th className="px-4 py-3 text-right">Drop</th>
                </tr>
              </thead>
              <tbody>
                {atRiskStudents.map((st) => (
                  <tr
                    key={`${st.student_id}-${st.latest_exam_title}`}
                    className="border-b border-line last:border-b-0"
                  >
                    <td className="px-4 py-3">
                      <Link
                        href={`/admin/students/${st.student_id}`}
                        className="font-medium text-ink hover:text-accent hover:underline"
                      >
                        {st.full_name}
                      </Link>
                      <div className="text-xs text-muted">
                        {st.student_code ?? "—"}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-muted">{st.class_name}</td>
                    <td className="px-4 py-3 text-ink">
                      {st.latest_exam_title}
                    </td>
                    <td className="px-4 py-3 font-medium text-ink">
                      {Number(st.latest_percent).toFixed(1)}%
                    </td>
                    <td className="px-4 py-3 text-muted">
                      {Number(st.average_percent).toFixed(1)}%
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Badge variant="accent">
                        -{Number(st.drop_points).toFixed(1)} pts
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {examAnalytics ? (
        <div className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <Card>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                Submitted
              </p>
              <p className="mt-1 font-heading text-2xl font-bold text-ink">
                {examAnalytics.summary.submitted_count}
              </p>
            </Card>
            <Card>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                Average
              </p>
              <p className="mt-1 font-heading text-2xl font-bold text-ink">
                {Number(examAnalytics.summary.avg_percent).toFixed(1)}%
              </p>
            </Card>
            <Card>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                Highest
              </p>
              <p className="mt-1 font-heading text-2xl font-bold text-teal">
                {Number(examAnalytics.summary.highest_percent).toFixed(1)}%
              </p>
            </Card>
            <Card>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                Lowest
              </p>
              <p className="mt-1 font-heading text-2xl font-bold text-accent">
                {Number(examAnalytics.summary.lowest_percent).toFixed(1)}%
              </p>
            </Card>
          </div>

          <ScoreHistogramChart buckets={examAnalytics.histogram} />

          <Card className="overflow-hidden p-0">
            <div className="border-b border-line px-4 py-3.5 sm:px-6">
              <h3 className="text-base font-semibold text-ink">
                Per-question item analysis
              </h3>
              <p className="text-xs text-muted">
                Discrimination index compares top 27% vs bottom 27% of
                submitted attempts (shown when 4 or more attempts are submitted).
              </p>
            </div>

            {examAnalytics.questions.length === 0 ? (
              <div className="px-4 py-6 text-sm text-muted sm:px-6">
                No active questions found for this exam.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-line bg-bg text-xs font-semibold uppercase tracking-wide text-muted">
                      <th className="px-4 py-3">Q#</th>
                      <th className="px-4 py-3">Question</th>
                      <th className="px-4 py-3">Difficulty (% correct)</th>
                      <th className="px-4 py-3">Most chosen wrong</th>
                      <th className="px-4 py-3 text-right">
                        Discrimination (27%)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {examAnalytics.questions.map((q) => (
                      <tr
                        key={q.question_id}
                        className="border-b border-line last:border-b-0"
                      >
                        <td className="px-4 py-3 font-medium text-ink">
                          Q{q.position}
                        </td>
                        <td className="max-w-md px-4 py-3 text-ink">
                          <div className="line-clamp-2">
                            <RichMathText text={q.question_text} />
                          </div>
                          <div className="mt-0.5 text-xs text-muted">
                            Key: {q.correct_option}
                            {q.void_policy === "award_all"
                              ? " (Awarded to all)"
                              : ""}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-medium text-ink">
                          {Number(q.difficulty_pct).toFixed(1)}%
                          <span className="ml-1.5 text-xs font-normal text-muted">
                            ({q.correct_count}/{q.total_responses})
                          </span>
                        </td>
                        <td className="px-4 py-3 text-muted">
                          {q.most_chosen_wrong_option ? (
                            <span>
                              Option{" "}
                              <strong className="text-ink">
                                {q.most_chosen_wrong_option}
                              </strong>{" "}
                              ({q.most_chosen_wrong_count})
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs">
                          {q.discrimination_index === null ? (
                            <span className="text-muted">N/A</span>
                          ) : (
                            <Badge
                              variant={
                                Number(q.discrimination_index) >= 0.3
                                  ? "teal"
                                  : Number(q.discrimination_index) < 0.1
                                    ? "accent"
                                    : "neutral"
                              }
                            >
                              {Number(q.discrimination_index).toFixed(2)}
                            </Badge>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      ) : (
        <EmptyState
          title="No exam selected"
          description="Create an exam to view score distributions and per-question item analysis."
        />
      )}
    </div>
  );
}
