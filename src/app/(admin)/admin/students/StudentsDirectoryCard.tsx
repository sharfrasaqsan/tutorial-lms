"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { NavIcon } from "@/components/layout/NavIcons";
import {
  Badge,
  Card,
  EmptyState,
  Input,
  paginateItems,
  Pagination,
} from "@/components/ui";
import type { ClassOption } from "./CreateStudentCard";

const STUDENTS_PAGE_SIZE = 20;

export interface StudentDirectoryRow {
  id: string;
  full_name: string;
  student_code: string | null;
  is_active: boolean;
  classes: Array<{
    id: string;
    name: string;
    academic_year: number;
  }>;
}

export function StudentsDirectoryCard({
  students,
  classes,
}: {
  students: StudentDirectoryRow[];
  classes: ClassOption[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.get("q") ?? "";
  const classFilter = searchParams.get("classId") ?? "all";
  const [page, setPage] = useState(1);
  const selectId = useId();

  function updateFilterParams(nextQ: string, nextClassId: string) {
    setPage(1);
    const params = new URLSearchParams(searchParams.toString());
    if (nextQ.trim()) {
      params.set("q", nextQ);
    } else {
      params.delete("q");
    }
    if (nextClassId !== "all") {
      params.set("classId", nextClassId);
    } else {
      params.delete("classId");
    }
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();

    return students.filter((student) => {
      if (classFilter !== "all") {
        const inClass = student.classes.some((c) => c.id === classFilter);
        if (!inClass) return false;
      }

      if (!q) return true;

      return (
        student.full_name.toLowerCase().includes(q) ||
        (student.student_code ?? "").toLowerCase().includes(q)
      );
    });
  }, [students, search, classFilter]);

  const pagedStudents = useMemo(
    () => paginateItems(filtered, page, STUDENTS_PAGE_SIZE),
    [filtered, page]
  );

  if (students.length === 0) {
    return (
      <EmptyState
        icon={<NavIcon name="students" />}
        title="No students added yet"
        description="Create your first student account above to generate a Student ID and printable login details."
      />
    );
  }

  return (
    <Card className="overflow-hidden p-0">
      <div className="border-b border-line p-5 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-[1fr_240px]">
          <Input
            label="Search students"
            placeholder="Name or Student ID (S26-001)"
            value={search}
            onChange={(e) => updateFilterParams(e.target.value, classFilter)}
          />

          <div className="flex flex-col gap-1.5">
            <label htmlFor={selectId} className="text-sm font-medium text-ink">
              Filter by class
            </label>
            <select
              id={selectId}
              value={classFilter}
              onChange={(e) => updateFilterParams(search, e.target.value)}
              className="min-h-[44px] w-full rounded-[10px] border border-line bg-white px-3.5 py-2.5 text-base text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
            >
              <option value="all">All classes ({students.length})</option>
              {classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name} ({cls.academic_year})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="px-6 py-10 text-center">
          <p className="font-display text-base font-semibold text-ink">
            No matching students
          </p>
          <p className="mt-1 text-sm text-muted">
            Try clearing your search query or selecting a different class filter.
          </p>
          <button
            type="button"
            onClick={() => updateFilterParams("", "all")}
            className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-line bg-white px-4 py-2 text-sm font-medium text-ink hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <>
          {/* Desktop / Tablet table */}
          <div className="hidden md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-bg text-xs font-semibold uppercase tracking-wider text-muted">
                  <th className="px-6 py-3">Student ID</th>
                  <th className="px-6 py-3">Full name</th>
                  <th className="px-6 py-3">Classes</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {pagedStudents.map((student) => (
                  <tr key={student.id} className="hover:bg-bg/60">
                    <td className="whitespace-nowrap px-6 py-3.5 font-display font-semibold text-ink">
                      {student.student_code ?? "—"}
                    </td>
                    <td className="px-6 py-3.5 font-medium text-ink">
                      {student.full_name}
                    </td>
                    <td className="px-6 py-3.5">
                      {student.classes.length === 0 ? (
                        <span className="text-muted">None</span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {student.classes.map((cls) => (
                            <Badge key={cls.id} variant="neutral">
                              {cls.name}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-6 py-3.5">
                      <Badge variant={student.is_active ? "teal" : "muted"}>
                        {student.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-6 py-3.5 text-right">
                      <Link
                        href={`/admin/students/${student.id}`}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-line bg-white px-3.5 py-2 text-sm font-medium text-ink transition-colors hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        Manage
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Phone stacked list */}
          <ul className="divide-y divide-line md:hidden">
            {pagedStudents.map((student) => (
              <li key={student.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-sm font-semibold text-ink">
                        {student.student_code ?? "—"}
                      </span>
                      <Badge variant={student.is_active ? "teal" : "muted"}>
                        {student.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </div>
                    <p className="mt-1 text-base font-medium text-ink">
                      {student.full_name}
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      {student.classes.length === 0
                        ? "Not enrolled in any classes"
                        : student.classes.map((c) => c.name).join(", ")}
                    </p>
                  </div>

                  <Link
                    href={`/admin/students/${student.id}`}
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-[10px] border border-line bg-white px-3.5 py-2 text-sm font-medium text-ink hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    Manage
                  </Link>
                </div>
              </li>
            ))}
          </ul>
          <Pagination
            currentPage={page}
            totalItems={filtered.length}
            pageSize={STUDENTS_PAGE_SIZE}
            onPageChange={setPage}
            itemLabel="students"
          />
        </>
      )}
    </Card>
  );
}
