"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Badge, Button, Card } from "@/components/ui";
import {
  enrollStudentInClassesAction,
  unenrollStudentFromClassAction,
} from "@/lib/admin/students-actions";
import type { ClassOption } from "../CreateStudentCard";

export function StudentEnrollmentsCard({
  studentId,
  enrolledClasses,
  availableClasses,
}: {
  studentId: string;
  enrolledClasses: ClassOption[];
  availableClasses: ClassOption[];
}) {
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [removingClassId, setRemovingClassId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function toggleClass(classId: string) {
    setSelectedClassIds((prev) =>
      prev.includes(classId)
        ? prev.filter((id) => id !== classId)
        : [...prev, classId]
    );
  }

  function handleEnroll(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMessage(null);

    startTransition(async () => {
      const result = await enrollStudentInClassesAction(
        studentId,
        selectedClassIds
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSelectedClassIds([]);
      setMessage(result.message ?? "Enrolled.");
    });
  }

  function handleRemove(classId: string) {
    setError(null);
    setMessage(null);
    setRemovingClassId(classId);

    startTransition(async () => {
      const result = await unenrollStudentFromClassAction(studentId, classId);
      if (!result.ok) {
        setError(result.error);
      }
      setRemovingClassId(null);
    });
  }

  return (
    <Card className="flex flex-col gap-5">
      <div>
        <h2 className="text-lg font-semibold text-ink">Class enrollments</h2>
        <p className="mt-1 text-sm text-muted">
          Manage which classes this student can view notes and take exams for.
        </p>
      </div>

      <div>
        <h3 className="text-sm font-medium text-ink">
          Enrolled classes ({enrolledClasses.length})
        </h3>

        {enrolledClasses.length === 0 ? (
          <p className="mt-2 rounded-[10px] border border-line bg-bg px-3.5 py-3 text-sm text-muted">
            Not enrolled in any classes yet.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-line rounded-[10px] border border-line">
            {enrolledClasses.map((cls) => (
              <li
                key={cls.id}
                className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/admin/classes/${cls.id}`}
                    className="text-sm font-medium text-ink hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    {cls.name}
                  </Link>
                  <Badge variant="neutral">{cls.academic_year}</Badge>
                </div>

                <Button
                  variant="secondary"
                  isLoading={isPending && removingClassId === cls.id}
                  disabled={isPending}
                  onClick={() => handleRemove(cls.id)}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="border-t border-line pt-4">
        <h3 className="text-sm font-medium text-ink">Enroll in additional classes</h3>

        {availableClasses.length === 0 ? (
          <p className="mt-2 text-sm text-muted">
            No additional classes available to enroll in.
          </p>
        ) : (
          <form onSubmit={handleEnroll} className="mt-2 flex flex-col gap-3">
            <div className="grid gap-2 sm:grid-cols-2">
              {availableClasses.map((cls) => {
                const checked = selectedClassIds.includes(cls.id);
                return (
                  <label
                    key={cls.id}
                    className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-[10px] border border-line bg-white px-3.5 py-2 text-sm text-ink transition-colors hover:bg-bg"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={isPending}
                      onChange={() => toggleClass(cls.id)}
                      className="h-4 w-4 shrink-0 accent-accent"
                    />
                    <span className="truncate font-medium">{cls.name}</span>
                    <span className="ml-auto shrink-0 text-xs text-muted">
                      {cls.academic_year}
                    </span>
                  </label>
                );
              })}
            </div>

            <div className="flex justify-end">
              <Button
                type="submit"
                variant="primary"
                isLoading={isPending && removingClassId === null}
                disabled={selectedClassIds.length === 0}
              >
                Enroll selected
              </Button>
            </div>
          </form>
        )}
      </div>

      {error ? (
        <p role="alert" className="text-sm font-medium text-accent">
          {error}
        </p>
      ) : message ? (
        <p role="status" className="text-sm font-medium text-teal">
          {message}
        </p>
      ) : null}
    </Card>
  );
}
