"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { Badge, Button, Card, EmptyState } from "@/components/ui";
import { rolloverAcademicYearAction } from "@/lib/admin/classes-actions";

export interface RolloverSourceClass {
  id: string;
  name: string;
  academicYear: number;
  students: Array<{
    id: string;
    fullName: string;
    studentCode: string;
  }>;
}

export function RolloverWizard({
  classes,
  defaultTargetYear,
}: {
  classes: RolloverSourceClass[];
  defaultTargetYear: number;
}) {
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>(() =>
    classes.map((c) => c.id)
  );
  const [targetYear, setTargetYear] = useState<string>(
    String(defaultTargetYear)
  );
  const [archiveSource, setArchiveSource] = useState(true);
  const [excludedStudentIds, setExcludedStudentIds] = useState<Set<string>>(
    () => new Set()
  );
  const [error, setError] = useState<string | null>(null);
  const [resultSummary, setResultSummary] = useState<{
    classesCreated: number;
    classesArchived: number;
    enrollmentsCreated: number;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const selectedClasses = useMemo(
    () => classes.filter((c) => selectedClassIds.includes(c.id)),
    [classes, selectedClassIds]
  );

  const uniqueStudents = useMemo(() => {
    const map = new Map<
      string,
      { id: string; fullName: string; studentCode: string }
    >();
    for (const cls of selectedClasses) {
      for (const st of cls.students) {
        if (!map.has(st.id)) {
          map.set(st.id, st);
        }
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.studentCode.localeCompare(b.studentCode)
    );
  }, [selectedClasses]);

  const selectedStudentIds = useMemo(
    () =>
      uniqueStudents
        .filter((s) => !excludedStudentIds.has(s.id))
        .map((s) => s.id),
    [uniqueStudents, excludedStudentIds]
  );

  const previewEnrollmentsCount = useMemo(() => {
    const includedSet = new Set(selectedStudentIds);
    let total = 0;
    for (const cls of selectedClasses) {
      for (const st of cls.students) {
        if (includedSet.has(st.id)) total += 1;
      }
    }
    return total;
  }, [selectedClasses, selectedStudentIds]);

  function toggleClass(id: string) {
    setSelectedClassIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleStudent(id: string) {
    setExcludedStudentIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleRunRollover() {
    setError(null);
    setResultSummary(null);

    const parsedYear = Number(targetYear.trim());
    startTransition(async () => {
      const res = await rolloverAcademicYearAction({
        sourceClassIds: selectedClassIds,
        targetYear: parsedYear,
        archiveSource,
        studentIds: selectedStudentIds,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      setResultSummary(
        res.summary ?? {
          classesCreated: 0,
          classesArchived: 0,
          enrollmentsCreated: 0,
        }
      );
    });
  }

  if (classes.length === 0) {
    return (
      <EmptyState
        title="No active classes to roll over"
        description="Create active classes first before running an academic-year rollover."
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Card className="space-y-4">
        <h2 className="text-lg font-semibold text-ink">
          1. Select classes &amp; target year
        </h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="rollover-target-year"
              className="mb-1.5 block text-sm font-medium text-ink"
            >
              Target academic year
            </label>
            <input
              id="rollover-target-year"
              type="number"
              min={2000}
              max={2100}
              value={targetYear}
              onChange={(e) => setTargetYear(e.target.value)}
              disabled={isPending}
              className="min-h-[44px] w-full rounded-[10px] border border-line bg-white px-3.5 text-sm text-ink focus:border-accent focus:outline-none"
            />
          </div>

          <div className="flex items-end">
            <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm font-medium text-ink">
              <input
                type="checkbox"
                checked={archiveSource}
                onChange={(e) => setArchiveSource(e.target.checked)}
                disabled={isPending}
                className="h-4 w-4 accent-accent"
              />
              <span>Archive selected source classes after rollover</span>
            </label>
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          {classes.map((cls) => {
            const checked = selectedClassIds.includes(cls.id);
            return (
              <label
                key={cls.id}
                className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2 rounded-[10px] border border-line bg-bg px-3.5 py-2 text-sm"
              >
                <span className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleClass(cls.id)}
                    disabled={isPending}
                    className="h-4 w-4 accent-accent"
                  />
                  <span className="font-medium text-ink">
                    {cls.name} ({cls.academicYear})
                  </span>
                </span>
                <Badge variant="neutral">{cls.students.length} students</Badge>
              </label>
            );
          })}
        </div>
      </Card>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-ink">
            2. Select active students to enrol ({selectedStudentIds.length} of{" "}
            {uniqueStudents.length})
          </h2>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              type="button"
              disabled={isPending}
              onClick={() => setExcludedStudentIds(new Set())}
            >
              Select all
            </Button>
            <Button
              variant="secondary"
              type="button"
              disabled={isPending}
              onClick={() =>
                setExcludedStudentIds(new Set(uniqueStudents.map((s) => s.id)))
              }
            >
              Clear all
            </Button>
          </div>
        </div>

        {uniqueStudents.length === 0 ? (
          <p className="text-sm text-muted">
            No active students enrolled in the selected classes.
          </p>
        ) : (
          <div className="grid max-h-64 gap-2 overflow-y-auto sm:grid-cols-2">
            {uniqueStudents.map((st) => {
              const checked = !excludedStudentIds.has(st.id);
              return (
                <label
                  key={st.id}
                  className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-[10px] border border-line bg-white px-3 py-2 text-sm"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleStudent(st.id)}
                    disabled={isPending}
                    className="h-4 w-4 accent-accent"
                  />
                  <span className="font-medium text-ink">{st.fullName}</span>
                  <span className="text-xs text-muted">{st.studentCode}</span>
                </label>
              );
            })}
          </div>
        )}
      </Card>

      <Card className="space-y-4">
        <h2 className="text-lg font-semibold text-ink">3. Rollover preview</h2>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-line bg-bg p-3.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">
              New classes ({targetYear || "—"})
            </p>
            <p className="mt-1 font-heading text-2xl font-bold text-ink">
              {selectedClasses.length}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-bg p-3.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">
              Classes to archive
            </p>
            <p className="mt-1 font-heading text-2xl font-bold text-ink">
              {archiveSource ? selectedClasses.length : 0}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-bg p-3.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">
              Enrollments to copy
            </p>
            <p className="mt-1 font-heading text-2xl font-bold text-teal">
              {previewEnrollmentsCount}
            </p>
          </div>
        </div>

        {error ? (
          <p role="alert" className="text-sm font-medium text-accent">
            {error}
          </p>
        ) : null}

        {resultSummary ? (
          <div
            role="status"
            className="rounded-xl border border-teal/30 bg-teal/5 p-4 text-sm text-ink"
          >
            Rollover complete: created{" "}
            <strong>{resultSummary.classesCreated}</strong> classes, archived{" "}
            <strong>{resultSummary.classesArchived}</strong>, and copied{" "}
            <strong>{resultSummary.enrollmentsCreated}</strong> enrollments.{" "}
            <Link
              href="/admin/classes"
              className="font-semibold text-accent underline"
            >
              View Classes
            </Link>
          </div>
        ) : null}

        <div className="flex justify-end">
          <Button
            type="button"
            variant="primary"
            isLoading={isPending}
            disabled={selectedClasses.length === 0}
            onClick={handleRunRollover}
          >
            Run academic-year rollover
          </Button>
        </div>
      </Card>
    </div>
  );
}
