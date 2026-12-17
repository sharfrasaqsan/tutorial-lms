"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { NavIcon } from "@/components/layout/NavIcons";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  paginateItems,
  Pagination,
} from "@/components/ui";
import { removeStudentFromClassAction } from "@/lib/admin/classes-actions";

const ENROLLED_PAGE_SIZE = 20;

export interface EnrolledStudentRow {
  id: string;
  full_name: string;
  student_code: string | null;
  is_active: boolean;
}

export function EnrolledStudentsCard({
  classId,
  students,
}: {
  classId: string;
  students: EnrolledStudentRow[];
}) {
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [isPending, startTransition] = useTransition();

  function handleRemove(studentId: string) {
    setError(null);
    setRemovingId(studentId);

    startTransition(async () => {
      const result = await removeStudentFromClassAction(classId, studentId);
      if (!result.ok) {
        setError(result.error);
      }
      setRemovingId(null);
    });
  }

  if (students.length === 0) {
    return (
      <EmptyState
        icon={<NavIcon name="students" />}
        title="No students enrolled yet"
        description="Use the Add students section above to enroll active students into this class."
      />
    );
  }

  const pagedStudents = paginateItems(students, page, ENROLLED_PAGE_SIZE);

  return (
    <Card className="overflow-hidden p-0">
      <div className="flex items-center justify-between border-b border-line px-5 py-4 sm:px-6">
        <h2 className="text-lg font-semibold text-ink">
          Enrolled students ({students.length})
        </h2>
      </div>

      {error ? (
        <div
          role="alert"
          className="border-b border-line bg-bg px-5 py-3 text-sm font-medium text-accent sm:px-6"
        >
          {error}
        </div>
      ) : null}

      <ul className="divide-y divide-line">
        {pagedStudents.map((student) => (
          <li
            key={student.id}
            className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display text-sm font-semibold text-ink">
                  {student.student_code ?? "—"}
                </span>
                <Badge variant={student.is_active ? "teal" : "muted"}>
                  {student.is_active ? "Active" : "Inactive"}
                </Badge>
              </div>
              <Link
                href={`/admin/students/${student.id}`}
                className="mt-0.5 inline-block text-sm font-medium text-ink hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {student.full_name}
              </Link>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                isLoading={isPending && removingId === student.id}
                disabled={isPending}
                onClick={() => handleRemove(student.id)}
              >
                Remove
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <Pagination
        currentPage={page}
        totalItems={students.length}
        pageSize={ENROLLED_PAGE_SIZE}
        onPageChange={setPage}
        itemLabel="students"
      />
    </Card>
  );
}
