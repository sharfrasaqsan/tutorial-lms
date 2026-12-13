"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { Button, Card, Input } from "@/components/ui";
import { enrollStudentsInClassAction } from "@/lib/admin/classes-actions";

export interface CandidateStudent {
  id: string;
  full_name: string;
  student_code: string | null;
}

export function AddStudentsToClassCard({
  classId,
  availableStudents,
}: {
  classId: string;
  availableStudents: CandidateStudent[];
}) {
  const [query, setQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return availableStudents;
    return availableStudents.filter(
      (s) =>
        s.full_name.toLowerCase().includes(q) ||
        (s.student_code ?? "").toLowerCase().includes(q)
    );
  }, [availableStudents, query]);

  function toggleStudent(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function selectAllVisible() {
    const visibleIds = filtered.map((s) => s.id);
    setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
  }

  function handleEnroll(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMessage(null);

    startTransition(async () => {
      const result = await enrollStudentsInClassAction(classId, selectedIds);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSelectedIds([]);
      setMessage(result.message ?? "Students enrolled.");
    });
  }

  return (
    <Card>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-ink">Add students</h2>
          <p className="mt-1 text-sm text-muted">
            Select one or more active students to enroll in this class.
          </p>
        </div>
        <Link
          href="/admin/students"
          className="inline-flex min-h-[44px] items-center text-sm font-medium text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Manage all students
        </Link>
      </div>

      {availableStudents.length === 0 ? (
        <p className="mt-4 rounded-[10px] border border-line bg-bg px-4 py-3 text-sm text-muted">
          All active students are already enrolled in this class, or no active
          student accounts exist yet.
        </p>
      ) : (
        <form onSubmit={handleEnroll} className="mt-4 flex flex-col gap-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="w-full sm:max-w-xs">
              <Input
                label="Filter active students"
                placeholder="Search name or S26-001"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                disabled={isPending}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={isPending || filtered.length === 0}
                onClick={selectAllVisible}
              >
                Select visible ({filtered.length})
              </Button>
              {selectedIds.length > 0 ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isPending}
                  onClick={() => setSelectedIds([])}
                >
                  Clear ({selectedIds.length})
                </Button>
              ) : null}
            </div>
          </div>

          {filtered.length === 0 ? (
            <p className="rounded-[10px] border border-line bg-bg px-4 py-3 text-sm text-muted">
              No active students match &ldquo;{query}&rdquo;.
            </p>
          ) : (
            <div className="max-h-72 overflow-y-auto rounded-[10px] border border-line divide-y divide-line">
              {filtered.map((student) => {
                const checked = selectedIds.includes(student.id);
                return (
                  <label
                    key={student.id}
                    className="flex min-h-[48px] cursor-pointer items-center gap-3 px-3.5 py-2.5 transition-colors hover:bg-bg"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={isPending}
                      onChange={() => toggleStudent(student.id)}
                      className="h-4 w-4 shrink-0 accent-accent"
                    />
                    <span className="font-display text-sm font-semibold text-ink">
                      {student.student_code ?? "—"}
                    </span>
                    <span className="truncate text-sm text-ink">
                      {student.full_name}
                    </span>
                  </label>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm text-muted">
              {selectedIds.length}{" "}
              {selectedIds.length === 1 ? "student" : "students"} selected
            </span>
            <Button
              type="submit"
              variant="primary"
              isLoading={isPending}
              disabled={selectedIds.length === 0}
            >
              Enroll selected
            </Button>
          </div>
        </form>
      )}

      {error ? (
        <p role="alert" className="mt-3 text-sm font-medium text-accent">
          {error}
        </p>
      ) : message ? (
        <p role="status" className="mt-3 text-sm font-medium text-teal">
          {message}
        </p>
      ) : null}
    </Card>
  );
}
