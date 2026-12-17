"use client";

import { useId, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { NavIcon } from "@/components/layout/NavIcons";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  paginateItems,
  Pagination,
  type BadgeVariant,
} from "@/components/ui";
import { reopenAttemptAction } from "@/lib/admin/marks-actions";

const ONLINE_RESULTS_PAGE_SIZE = 25;
import type {
  AttemptStatusLabel,
  ExamOptionSummary,
  OnlineExamStudentRow,
  OnlineExamSummaryStats,
} from "@/lib/admin/marks-queries";

type SortMode = "name_asc" | "score_desc" | "score_asc";

function statusBadgeVariant(status: AttemptStatusLabel): BadgeVariant {
  switch (status) {
    case "Submitted":
      return "teal";
    case "In progress":
      return "accent";
    case "Missed":
      return "muted";
    case "Not started":
      return "neutral";
  }
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

export function OnlineResultsSection({
  exams,
  selectedExam,
  rows,
  stats,
}: {
  exams: ExamOptionSummary[];
  selectedExam: ExamOptionSummary | null;
  rows: OnlineExamStudentRow[];
  stats: OnlineExamSummaryStats | null;
}) {
  const router = useRouter();
  const examSelectId = useId();
  const sortSelectId = useId();
  const [sortMode, setSortMode] = useState<SortMode>("name_asc");
  const [page, setPage] = useState(1);
  const [reopenTarget, setReopenTarget] = useState<OnlineExamStudentRow | null>(
    null
  );
  const [extraMinutes, setExtraMinutes] = useState("15");
  const [reopenError, setReopenError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const sortedRows = useMemo(() => {
    const copy = [...rows];
    if (sortMode === "name_asc") {
      copy.sort((a, b) => a.fullName.localeCompare(b.fullName));
    } else if (sortMode === "score_desc") {
      copy.sort((a, b) => {
        if (a.percentage === null && b.percentage === null) {
          return a.fullName.localeCompare(b.fullName);
        }
        if (a.percentage === null) return 1;
        if (b.percentage === null) return -1;
        if (b.percentage !== a.percentage) return b.percentage - a.percentage;
        return a.fullName.localeCompare(b.fullName);
      });
    } else {
      copy.sort((a, b) => {
        if (a.percentage === null && b.percentage === null) {
          return a.fullName.localeCompare(b.fullName);
        }
        if (a.percentage === null) return 1;
        if (b.percentage === null) return -1;
        if (a.percentage !== b.percentage) return a.percentage - b.percentage;
        return a.fullName.localeCompare(b.fullName);
      });
    }
    return copy;
  }, [rows, sortMode]);

  const pagedRows = useMemo(
    () => paginateItems(sortedRows, page, ONLINE_RESULTS_PAGE_SIZE),
    [sortedRows, page]
  );

  const { rankedList, rankByStudentId, topThree, lastThree } = useMemo(() => {
    const graded = rows
      .filter((row) => row.percentage !== null)
      .sort((a, b) => {
        const diff = (b.percentage ?? 0) - (a.percentage ?? 0);
        if (diff !== 0) return diff;
        return a.fullName.localeCompare(b.fullName);
      });

    let currentRank = 1;
    const list: Array<{ row: OnlineExamStudentRow; rank: number }> = [];
    for (let index = 0; index < graded.length; index += 1) {
      const row = graded[index];
      if (!row) continue;
      if (index > 0) {
        const prev = graded[index - 1];
        if (prev && row.percentage !== prev.percentage) {
          currentRank = index + 1;
        }
      }
      list.push({ row, rank: currentRank });
    }

    const rankMap = new Map<string, number>();
    for (const entry of list) {
      rankMap.set(entry.row.studentId, entry.rank);
    }

    return {
      rankedList: list,
      rankByStudentId: rankMap,
      topThree: list.slice(0, 3),
      lastThree: [...list].reverse().slice(0, 3),
    };
  }, [rows]);

  const topThreeIds = useMemo(
    () => new Set(topThree.map((entry) => entry.row.studentId)),
    [topThree]
  );
  const lastThreeIds = useMemo(
    () => new Set(lastThree.map((entry) => entry.row.studentId)),
    [lastThree]
  );
  const maxRank = rankedList[rankedList.length - 1]?.rank ?? 0;

  function rankBadgeVariant(studentId: string, rank: number): BadgeVariant {
    if (rankedList.length > 3) {
      if (topThreeIds.has(studentId)) return "teal";
      if (lastThreeIds.has(studentId)) return "accent";
      return "neutral";
    }
    if (rank === 1) return "teal";
    if (rankedList.length > 1 && rank === maxRank) return "accent";
    return "neutral";
  }

  function handleExamChange(nextExamId: string) {
    setPage(1);
    setStatusMessage(null);
    router.push(`/admin/marks?tab=online&examId=${encodeURIComponent(nextExamId)}`);
  }

  function handleExportCsv() {
    if (!selectedExam) return;

    const header = [
      "Rank",
      "Student ID",
      "Name",
      "Status",
      "Correct Count",
      "Total Questions",
      "Percentage",
      "Violations",
      "Submitted At (Asia/Colombo)",
    ];

    const lines = [
      header.map(escapeCsvCell).join(","),
      ...sortedRows.map((row) => {
        const rank = rankByStudentId.get(row.studentId);
        return [
          rank !== undefined ? String(rank) : "",
          row.studentCode,
          row.fullName,
          row.status,
          row.correctCount !== null ? String(row.correctCount) : "",
          row.totalQuestions !== null ? String(row.totalQuestions) : "",
          row.percentage !== null ? row.percentage.toFixed(1) : "",
          row.attemptId ? String(row.violationCount) : "",
          row.submittedAtLabel === "—" ? "" : row.submittedAtLabel,
        ]
          .map(escapeCsvCell)
          .join(",");
      }),
    ];

    const csvContent = "\uFEFF" + lines.join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const safeTitle = selectedExam.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    link.href = url;
    link.download = `${safeTitle || "exam"}-results.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function handleConfirmReopen(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reopenTarget?.attemptId) return;
    setReopenError(null);
    setStatusMessage(null);

    const mins = Number(extraMinutes.trim());
    startTransition(async () => {
      const result = await reopenAttemptAction(reopenTarget.attemptId!, mins);
      if (!result.ok) {
        setReopenError(result.error);
        return;
      }

      setReopenTarget(null);
      setStatusMessage(result.message ?? "Attempt reopened.");
      router.refresh();
    });
  }

  if (exams.length === 0) {
    return (
      <EmptyState
        icon={<NavIcon name="exams" />}
        title="No online exams yet"
        description="Create and publish an exam in Exams first to view student results here."
        action={
          <Link
            href="/admin/exams"
            className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-line bg-white px-4 py-2.5 text-sm font-medium text-ink hover:bg-bg"
          >
            Go to Exams
          </Link>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <Card className="flex flex-col gap-4">
        <div className="grid gap-4 md:grid-cols-[1fr_220px_auto] md:items-end">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={examSelectId}
              className="text-sm font-medium text-ink"
            >
              Select exam
            </label>
            <select
              id={examSelectId}
              value={selectedExam?.id ?? ""}
              onChange={(e) => handleExamChange(e.target.value)}
              className="min-h-[44px] w-full rounded-[10px] border border-line bg-white px-3.5 py-2.5 text-base text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
            >
              {exams.map((exam) => (
                <option key={exam.id} value={exam.id}>
                  {exam.title} — {exam.className} ({exam.academicYear})
                  {!exam.isPublished ? " [Draft]" : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={sortSelectId}
              className="text-sm font-medium text-ink"
            >
              Sort by
            </label>
            <select
              id={sortSelectId}
              value={sortMode}
              onChange={(e) => {
                setPage(1);
                setSortMode(e.target.value as SortMode);
              }}
              className="min-h-[44px] w-full rounded-[10px] border border-line bg-white px-3.5 py-2.5 text-base text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
            >
              <option value="name_asc">Name (A–Z)</option>
              <option value="score_desc">Score (High–Low)</option>
              <option value="score_asc">Score (Low–High)</option>
            </select>
          </div>

          <Button
            variant="secondary"
            disabled={rows.length === 0}
            onClick={handleExportCsv}
          >
            Export CSV
          </Button>
        </div>

        {stats ? (
          <div className="grid grid-cols-2 gap-3 border-t border-line pt-4 sm:grid-cols-4">
            <div className="rounded-[10px] border border-line bg-bg p-3.5">
              <p className="text-xs font-medium text-muted">Submitted</p>
              <p className="mt-1 font-display text-2xl font-bold text-ink">
                {stats.submittedCount} / {stats.enrolledCount}
              </p>
            </div>
            <div className="rounded-[10px] border border-line bg-bg p-3.5">
              <p className="text-xs font-medium text-muted">Average</p>
              <p className="mt-1 font-display text-2xl font-bold text-ink">
                {stats.averageLabel}
              </p>
            </div>
            <div className="rounded-[10px] border border-line bg-bg p-3.5">
              <p className="text-xs font-medium text-muted">Highest</p>
              <p className="mt-1 font-display text-2xl font-bold text-teal">
                {stats.highestLabel}
              </p>
            </div>
            <div className="rounded-[10px] border border-line bg-bg p-3.5">
              <p className="text-xs font-medium text-muted">Lowest</p>
              <p className="mt-1 font-display text-2xl font-bold text-ink">
                {stats.lowestLabel}
              </p>
            </div>
          </div>
        ) : null}

        {statusMessage ? (
          <p role="status" className="text-sm font-medium text-teal">
            {statusMessage}
          </p>
        ) : null}
      </Card>

      {rankedList.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-ink">
                Top 3 rankings
              </h2>
              <Badge variant="teal">1st – 3rd</Badge>
            </div>
            <ul className="divide-y divide-line">
              {topThree.map(({ row, rank }) => (
                <li
                  key={`top-${row.studentId}`}
                  className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Badge variant="teal">#{rank}</Badge>
                    <div className="min-w-0">
                      <Link
                        href={`/admin/students/${row.studentId}`}
                        className="block truncate text-sm font-medium text-ink hover:text-accent hover:underline"
                      >
                        {row.fullName}
                      </Link>
                      <p className="text-xs text-muted">{row.studentCode}</p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-display text-base font-bold text-teal">
                      {row.percentageLabel}
                    </p>
                    <p className="text-xs text-muted">
                      {row.correctCount !== null && row.totalQuestions !== null
                        ? `${row.correctCount} / ${row.totalQuestions}`
                        : "—"}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-ink">
                Last 3 rankings
              </h2>
              <Badge variant="accent">Lowest 3</Badge>
            </div>
            <ul className="divide-y divide-line">
              {lastThree.map(({ row, rank }) => (
                <li
                  key={`last-${row.studentId}`}
                  className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Badge variant="accent">#{rank}</Badge>
                    <div className="min-w-0">
                      <Link
                        href={`/admin/students/${row.studentId}`}
                        className="block truncate text-sm font-medium text-ink hover:text-accent hover:underline"
                      >
                        {row.fullName}
                      </Link>
                      <p className="text-xs text-muted">{row.studentCode}</p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-display text-base font-bold text-accent">
                      {row.percentageLabel}
                    </p>
                    <p className="text-xs text-muted">
                      {row.correctCount !== null && row.totalQuestions !== null
                        ? `${row.correctCount} / ${row.totalQuestions}`
                        : "—"}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      ) : null}

      {sortedRows.length === 0 ? (
        <EmptyState
          icon={<NavIcon name="students" />}
          title="No students enrolled in this class"
          description="Enroll students in this class to see their online exam status and scores here."
        />
      ) : (
        <Card className="overflow-hidden p-0">
          {/* Desktop / Tablet Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-bg text-xs font-semibold uppercase tracking-wider text-muted">
                  <th className="px-5 py-3">Rank</th>
                  <th className="px-5 py-3">Student ID</th>
                  <th className="px-5 py-3">Name</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Correct</th>
                  <th className="px-5 py-3">Percentage</th>
                  <th className="px-5 py-3">Violations</th>
                  <th className="px-5 py-3">Submitted (Asia/Colombo)</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {pagedRows.map((row) => {
                  const rank = rankByStudentId.get(row.studentId);
                  return (
                  <tr key={row.studentId} className="hover:bg-bg/60">
                    <td className="whitespace-nowrap px-5 py-3.5">
                      {rank !== undefined ? (
                        <Badge variant={rankBadgeVariant(row.studentId, rank)}>
                          #{rank}
                        </Badge>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-display font-semibold text-ink">
                      {row.studentCode}
                    </td>
                    <td className="px-5 py-3.5 font-medium text-ink">
                      <Link
                        href={`/admin/students/${row.studentId}`}
                        className="hover:text-accent hover:underline"
                      >
                        {row.fullName}
                      </Link>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <Badge variant={statusBadgeVariant(row.status)}>
                        {row.status}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-ink">
                      {row.correctCount !== null && row.totalQuestions !== null
                        ? `${row.correctCount} / ${row.totalQuestions}`
                        : "—"}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-display font-semibold text-ink">
                      {row.percentageLabel}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      {row.attemptId ? (
                        row.violationCount > 0 ? (
                          <Badge variant="accent">{row.violationCount}</Badge>
                        ) : (
                          <span className="text-muted">0</span>
                        )
                      ) : (
                        <span className="text-xs text-muted">—</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-muted">
                      {row.submittedAtLabel}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right">
                      {row.attemptId ? (
                        <Button
                          variant="secondary"
                          onClick={() => {
                            setReopenError(null);
                            setExtraMinutes("15");
                            setReopenTarget(row);
                          }}
                        >
                          Reopen attempt
                        </Button>
                      ) : (
                        <span className="text-xs text-muted">—</span>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Phone Stacked Cards */}
          <ul className="divide-y divide-line md:hidden">
            {pagedRows.map((row) => {
              const rank = rankByStudentId.get(row.studentId);
              return (
              <li key={row.studentId} className="flex flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {rank !== undefined ? (
                        <Badge variant={rankBadgeVariant(row.studentId, rank)}>
                          #{rank}
                        </Badge>
                      ) : null}
                      <span className="font-display text-sm font-semibold text-ink">
                        {row.studentCode}
                      </span>
                      <Badge variant={statusBadgeVariant(row.status)}>
                        {row.status}
                      </Badge>
                    </div>
                    <Link
                      href={`/admin/students/${row.studentId}`}
                      className="mt-1 inline-block text-base font-medium text-ink hover:text-accent"
                    >
                      {row.fullName}
                    </Link>
                  </div>

                  <span className="font-display text-xl font-bold text-ink">
                    {row.percentageLabel}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                  <span>
                    {row.correctCount !== null && row.totalQuestions !== null
                      ? `${row.correctCount} / ${row.totalQuestions} correct`
                      : "No score yet"}
                    {row.attemptId && row.violationCount > 0
                      ? ` · ${row.violationCount} violation${row.violationCount === 1 ? "" : "s"}`
                      : ""}
                  </span>
                  <span>{row.submittedAtLabel}</span>
                </div>

                {row.attemptId ? (
                  <Button
                    variant="secondary"
                    className="w-full"
                    onClick={() => {
                      setReopenError(null);
                      setExtraMinutes("15");
                      setReopenTarget(row);
                    }}
                  >
                    Reopen attempt
                  </Button>
                ) : null}
              </li>
              );
            })}
          </ul>
          <Pagination
            currentPage={page}
            totalItems={sortedRows.length}
            pageSize={ONLINE_RESULTS_PAGE_SIZE}
            onPageChange={setPage}
            itemLabel="students"
          />
        </Card>
      )}

      {reopenTarget ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reopen-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4"
        >
          <Card className="w-full max-w-md">
            <h2
              id="reopen-dialog-title"
              className="text-xl font-semibold text-ink"
            >
              Reopen attempt
            </h2>
            <p className="mt-2 text-sm text-muted">
              Reopen{" "}
              <strong className="text-ink">
                {reopenTarget.fullName} ({reopenTarget.studentCode})
              </strong>
              &rsquo;s attempt? Their previous submission score will be cleared
              and they will be able to continue with their saved answers.
            </p>

            <form
              onSubmit={handleConfirmReopen}
              className="mt-4 flex flex-col gap-4"
              noValidate
            >
              <Input
                label="Extra minutes from now"
                type="number"
                min={1}
                max={600}
                value={extraMinutes}
                onChange={(e) => setExtraMinutes(e.target.value)}
                disabled={isPending}
                required
              />

              {reopenError ? (
                <p role="alert" className="text-sm font-medium text-accent">
                  {reopenError}
                </p>
              ) : null}

              <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isPending}
                  onClick={() => setReopenTarget(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" isLoading={isPending}>
                  Confirm reopen
                </Button>
              </div>
            </form>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
