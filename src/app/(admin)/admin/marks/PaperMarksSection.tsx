"use client";

import { useId, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { NavIcon } from "@/components/layout/NavIcons";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Pagination,
} from "@/components/ui";
import {
  createPaperExamMarksAction,
  deletePaperExamMarksAction,
  updatePaperExamMarksAction,
} from "@/lib/admin/marks-actions";
import type {
  PaperClassWithStudents,
  PaperExamGroup,
} from "@/lib/admin/marks-queries";

function PaperExamEditorCard({
  group,
  classInfo,
  onDone,
}: {
  group: PaperExamGroup;
  classInfo: PaperClassWithStudents | undefined;
  onDone: () => void;
}) {
  const [title, setTitle] = useState(group.title);
  const [examDate, setExamDate] = useState(group.examDate);
  const [maxMarksInput, setMaxMarksInput] = useState(String(group.maxMarks));
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const saveButtonRef = useRef<HTMLButtonElement | null>(null);

  const mergedRows = useMemo(() => {
    const existingByStudent = new Map(
      group.entries.map((e) => [e.studentId, e])
    );

    const rows: Array<{
      studentId: string;
      fullName: string;
      studentCode: string;
      markId: string | null;
      initialMarks: string;
      initialAbsent: boolean;
    }> = [];

    for (const entry of group.entries) {
      rows.push({
        studentId: entry.studentId,
        fullName: entry.fullName,
        studentCode: entry.studentCode,
        markId: entry.markId,
        initialMarks:
          entry.status === "absent" || entry.marks === null
            ? ""
            : String(entry.marks),
        initialAbsent: entry.status === "absent",
      });
    }

    for (const student of classInfo?.students ?? []) {
      if (!existingByStudent.has(student.id)) {
        rows.push({
          studentId: student.id,
          fullName: student.fullName,
          studentCode: student.studentCode,
          markId: null,
          initialMarks: "",
          initialAbsent: false,
        });
      }
    }

    rows.sort((a, b) => a.studentCode.localeCompare(b.studentCode));
    return rows;
  }, [classInfo, group.entries]);

  const [marksMap, setMarksMap] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const row of mergedRows) {
      init[row.studentId] = row.initialMarks;
    }
    return init;
  });

  const [absentMap, setAbsentMap] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const row of mergedRows) {
      init[row.studentId] = row.initialAbsent;
    }
    return init;
  });

  function handleKeyDown(
    event: React.KeyboardEvent<HTMLInputElement>,
    index: number
  ) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const nextInput = inputRefs.current[index + 1];
    if (nextInput) {
      nextInput.focus();
      nextInput.select();
    } else {
      saveButtonRef.current?.focus();
    }
  }

  function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    startTransition(async () => {
      const result = await updatePaperExamMarksAction({
        paperExamId: group.paperExamId,
        classId: group.classId,
        title,
        examDate,
        maxMarks: Number(maxMarksInput.trim()),
        entries: mergedRows.map((row) => ({
          markId: row.markId,
          studentId: row.studentId,
          studentLabel: `${row.fullName} (${row.studentCode})`,
          marks: marksMap[row.studentId] ?? "",
          absent: Boolean(absentMap[row.studentId]),
        })),
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      onDone();
    });
  }

  const parsedMax = Number(maxMarksInput) > 0 ? Number(maxMarksInput) : 100;

  return (
    <form onSubmit={handleSave} className="flex flex-col gap-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-3">
        <Input
          label="Paper exam title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          disabled={isPending}
          required
        />
        <Input
          label="Exam date"
          type="date"
          value={examDate}
          onChange={(e) => setExamDate(e.target.value)}
          disabled={isPending}
          required
        />
        <Input
          label="Maximum marks"
          type="number"
          min={1}
          max={9999.99}
          step="0.5"
          value={maxMarksInput}
          onChange={(e) => setMaxMarksInput(e.target.value)}
          disabled={isPending}
          required
        />
      </div>

      <p className="text-xs text-muted">
        Press <kbd className="rounded border border-line bg-bg px-1.5 py-0.5 font-mono text-[11px]">Enter</kbd> to jump to the next student. Leave blank to remove a student&rsquo;s mark, or check Absent.
      </p>

      <div className="overflow-hidden rounded-[10px] border border-line">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-line bg-bg text-xs font-semibold uppercase tracking-wider text-muted">
              <th className="px-4 py-2.5">Student ID</th>
              <th className="px-4 py-2.5">Name</th>
              <th className="w-40 px-4 py-2.5">Marks (0–{parsedMax})</th>
              <th className="w-28 px-4 py-2.5 text-center">Absent</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line bg-white">
            {mergedRows.map((row, idx) => {
              const isAbsent = Boolean(absentMap[row.studentId]);
              return (
                <tr key={row.studentId}>
                  <td className="whitespace-nowrap px-4 py-2.5 font-display font-semibold text-ink">
                    {row.studentCode}
                  </td>
                  <td className="px-4 py-2.5 font-medium text-ink">
                    {row.fullName}
                  </td>
                  <td className="px-4 py-2">
                    <input
                      ref={(el) => {
                        inputRefs.current[idx] = el;
                      }}
                      type="number"
                      min={0}
                      max={parsedMax}
                      step="0.1"
                      inputMode="decimal"
                      aria-label={`Marks for ${row.fullName} (${row.studentCode})`}
                      value={isAbsent ? "" : (marksMap[row.studentId] ?? "")}
                      placeholder={isAbsent ? "Absent" : `0 – ${parsedMax}`}
                      onChange={(e) =>
                        setMarksMap((prev) => ({
                          ...prev,
                          [row.studentId]: e.target.value,
                        }))
                      }
                      onKeyDown={(e) => handleKeyDown(e, idx)}
                      disabled={isPending || isAbsent}
                      className="min-h-[44px] w-full rounded-[10px] border border-line bg-white px-3 py-2 text-base text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 disabled:bg-bg disabled:text-muted"
                    />
                  </td>
                  <td className="px-4 py-2 text-center">
                    <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center px-2">
                      <input
                        type="checkbox"
                        checked={isAbsent}
                        disabled={isPending}
                        aria-label={`Mark ${row.fullName} (${row.studentCode}) absent`}
                        onChange={(e) =>
                          setAbsentMap((prev) => ({
                            ...prev,
                            [row.studentId]: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 accent-accent"
                      />
                    </label>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {error ? (
        <p role="alert" className="text-sm font-medium text-accent">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          type="button"
          variant="secondary"
          disabled={isPending}
          onClick={onDone}
        >
          Cancel
        </Button>
        <Button
          ref={saveButtonRef}
          type="submit"
          variant="primary"
          isLoading={isPending}
        >
          Save changes
        </Button>
      </div>
    </form>
  );
}

export function PaperMarksSection({
  classesWithStudents,
  paperGroups,
  paperTotalCount,
  paperPage,
  paperPageSize,
  defaultDate,
}: {
  classesWithStudents: PaperClassWithStudents[];
  paperGroups: PaperExamGroup[];
  paperTotalCount: number;
  paperPage: number;
  paperPageSize: number;
  defaultDate: string;
}) {
  const classSelectId = useId();
  const [selectedClassId, setSelectedClassId] = useState(
    classesWithStudents[0]?.id ?? ""
  );
  const [title, setTitle] = useState("");
  const [examDate, setExamDate] = useState(defaultDate);
  const [maxMarksInput, setMaxMarksInput] = useState("100");
  const [marksByStudent, setMarksByStudent] = useState<Record<string, string>>(
    {}
  );
  const [absentByStudent, setAbsentByStudent] = useState<
    Record<string, boolean>
  >({});
  const [createError, setCreateError] = useState<string | null>(null);
  const [createMessage, setCreateMessage] = useState<string | null>(null);
  const [editingGroupKey, setEditingGroupKey] = useState<string | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [groupError, setGroupError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const pagedPaperGroups = paperGroups;

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const submitButtonRef = useRef<HTMLButtonElement | null>(null);

  const selectedClass = useMemo(
    () => classesWithStudents.find((c) => c.id === selectedClassId) ?? null,
    [classesWithStudents, selectedClassId]
  );

  const classById = useMemo(() => {
    const map = new Map<string, PaperClassWithStudents>();
    for (const c of classesWithStudents) {
      map.set(c.id, c);
    }
    return map;
  }, [classesWithStudents]);

  function handleClassChange(nextClassId: string) {
    setSelectedClassId(nextClassId);
    setMarksByStudent({});
    setAbsentByStudent({});
    setCreateError(null);
    setCreateMessage(null);
  }

  function handleGridKeyDown(
    event: React.KeyboardEvent<HTMLInputElement>,
    index: number
  ) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const nextInput = inputRefs.current[index + 1];
    if (nextInput) {
      nextInput.focus();
      nextInput.select();
    } else {
      submitButtonRef.current?.focus();
    }
  }

  function handleCreatePaperMarks(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedClass) return;

    setCreateError(null);
    setCreateMessage(null);

    startTransition(async () => {
      const result = await createPaperExamMarksAction({
        classId: selectedClass.id,
        title,
        examDate,
        maxMarks: Number(maxMarksInput.trim()),
        entries: selectedClass.students.map((s) => ({
          studentId: s.id,
          studentLabel: `${s.fullName} (${s.studentCode})`,
          marks: marksByStudent[s.id] ?? "",
          absent: Boolean(absentByStudent[s.id]),
        })),
      });

      if (!result.ok) {
        setCreateError(result.error);
        return;
      }

      setTitle("");
      setMarksByStudent({});
      setAbsentByStudent({});
      setCreateMessage(result.message ?? "Saved paper marks.");
    });
  }

  function handleDeleteGroup(group: PaperExamGroup) {
    setGroupError(null);

    startTransition(async () => {
      const result = await deletePaperExamMarksAction(group.paperExamId);

      if (!result.ok) {
        setGroupError(result.error);
        return;
      }

      setConfirmDeleteKey(null);
    });
  }

  const createParsedMax =
    Number(maxMarksInput) > 0 ? Number(maxMarksInput) : 100;

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <h2 className="text-lg font-semibold text-ink">
          Enter paper-exam marks
        </h2>
        <p className="mt-1 text-sm text-muted">
          Choose a class, enter title and date, then type marks (0–100) in the
          grid. Press Enter to move to the next student.
        </p>

        {classesWithStudents.length === 0 ? (
          <p className="mt-4 text-sm text-muted">
            Create a class in{" "}
            <Link
              href="/admin/classes"
              className="font-medium text-accent hover:underline"
            >
              Classes
            </Link>{" "}
            first.
          </p>
        ) : (
          <form
            onSubmit={handleCreatePaperMarks}
            className="mt-4 flex flex-col gap-5"
            noValidate
          >
            <div className="grid items-end gap-4 md:grid-cols-4">
              <div className="flex flex-col gap-1">
                <label
                  htmlFor={classSelectId}
                  className="text-xs font-semibold text-ink/90"
                >
                  Class
                </label>
                <select
                  id={classSelectId}
                  value={selectedClassId}
                  disabled={isPending}
                  onChange={(e) => handleClassChange(e.target.value)}
                  className="min-h-[44px] w-full rounded-[9px] border border-line bg-white px-3 py-2 text-[14px] text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 lg:min-h-[38px] lg:text-[13px]"
                >
                  {classesWithStudents.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name} ({cls.academicYear})
                    </option>
                  ))}
                </select>
              </div>

              <Input
                label="Paper exam title"
                placeholder="Term 1 Written Paper"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={isPending}
                required
              />

              <Input
                label="Exam date"
                type="date"
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                disabled={isPending}
                required
              />

              <Input
                label="Maximum marks"
                type="number"
                min={1}
                max={9999.99}
                step="0.5"
                value={maxMarksInput}
                onChange={(e) => setMaxMarksInput(e.target.value)}
                disabled={isPending}
                required
              />
            </div>

            {selectedClass && selectedClass.students.length === 0 ? (
              <p className="rounded-[10px] border border-line bg-bg px-4 py-3 text-sm text-muted">
                No active students enrolled in {selectedClass.name}. Enroll
                students in{" "}
                <Link
                  href={`/admin/classes/${selectedClass.id}`}
                  className="font-medium text-accent hover:underline"
                >
                  class settings
                </Link>{" "}
                first.
              </p>
            ) : selectedClass ? (
              <>
                <div className="overflow-hidden rounded-[10px] border border-line">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-line bg-bg text-xs font-semibold uppercase tracking-wider text-muted">
                        <th className="px-4 py-2.5">Student ID</th>
                        <th className="px-4 py-2.5">Full name</th>
                        <th className="w-40 px-4 py-2.5">
                          Marks (0–{createParsedMax})
                        </th>
                        <th className="w-28 px-4 py-2.5 text-center">Absent</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line bg-white">
                      {selectedClass.students.map((student, idx) => {
                        const isAbsent = Boolean(absentByStudent[student.id]);
                        return (
                          <tr key={student.id}>
                            <td className="whitespace-nowrap px-4 py-2.5 font-display font-semibold text-ink">
                              {student.studentCode}
                            </td>
                            <td className="px-4 py-2.5 font-medium text-ink">
                              {student.fullName}
                            </td>
                            <td className="px-4 py-2">
                              <input
                                ref={(el) => {
                                  inputRefs.current[idx] = el;
                                }}
                                type="number"
                                min={0}
                                max={createParsedMax}
                                step="0.1"
                                inputMode="decimal"
                                placeholder={
                                  isAbsent ? "Absent" : `0 – ${createParsedMax}`
                                }
                                aria-label={`Marks for ${student.fullName} (${student.studentCode})`}
                                value={
                                  isAbsent
                                    ? ""
                                    : (marksByStudent[student.id] ?? "")
                                }
                                onChange={(e) =>
                                  setMarksByStudent((prev) => ({
                                    ...prev,
                                    [student.id]: e.target.value,
                                  }))
                                }
                                onKeyDown={(e) => handleGridKeyDown(e, idx)}
                                disabled={isPending || isAbsent}
                                className="min-h-[44px] w-full rounded-[9px] border border-line bg-white px-3 py-2 text-[14px] text-ink placeholder:text-muted/75 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 disabled:bg-bg disabled:text-muted lg:min-h-[38px] lg:text-[13px]"
                              />
                            </td>
                            <td className="px-4 py-2 text-center">
                              <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center px-2">
                                <input
                                  type="checkbox"
                                  checked={isAbsent}
                                  disabled={isPending}
                                  aria-label={`Mark ${student.fullName} (${student.studentCode}) absent`}
                                  onChange={(e) =>
                                    setAbsentByStudent((prev) => ({
                                      ...prev,
                                      [student.id]: e.target.checked,
                                    }))
                                  }
                                  className="h-4 w-4 accent-accent"
                                />
                              </label>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {createError ? (
                  <p role="alert" className="text-sm font-medium text-accent">
                    {createError}
                  </p>
                ) : createMessage ? (
                  <p role="status" className="text-sm font-medium text-teal">
                    {createMessage}
                  </p>
                ) : null}

                <div className="flex justify-end">
                  <Button
                    ref={submitButtonRef}
                    type="submit"
                    variant="primary"
                    isLoading={isPending}
                  >
                    Save all marks
                  </Button>
                </div>
              </>
            ) : null}
          </form>
        )}
      </Card>

      {/* Saved Paper Exams */}
      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-ink">
          Recorded paper exams ({paperTotalCount})
        </h2>

        {groupError ? (
          <p role="alert" className="text-sm font-medium text-accent">
            {groupError}
          </p>
        ) : null}

        {paperGroups.length === 0 ? (
          <EmptyState
            icon={<NavIcon name="marks" />}
            title="No paper-exam marks entered yet"
            description="Paper-exam marks saved above will appear here for editing or review."
          />
        ) : (
          <>
            {pagedPaperGroups.map((group) => {
            const isEditing = editingGroupKey === group.groupKey;
            const isConfirmingDelete = confirmDeleteKey === group.groupKey;

            return (
              <Card key={group.groupKey} className="flex flex-col gap-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="neutral">
                        {group.className} ({group.academicYear})
                      </Badge>
                      <Badge variant="teal">Avg {group.averageLabel}</Badge>
                    </div>
                    <h3 className="mt-2 text-lg font-semibold text-ink">
                      {group.title}
                    </h3>
                    <p className="mt-0.5 text-sm text-muted">
                      {group.examDateLabel} · {group.entries.length}{" "}
                      {group.entries.length === 1 ? "student" : "students"}
                    </p>
                  </div>

                  {!isEditing ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="secondary"
                        disabled={isPending}
                        onClick={() => {
                          setGroupError(null);
                          setConfirmDeleteKey(null);
                          setEditingGroupKey(group.groupKey);
                        }}
                      >
                        Edit marks
                      </Button>

                      {isConfirmingDelete ? (
                        <>
                          <Button
                            variant="primary"
                            isLoading={isPending}
                            onClick={() => handleDeleteGroup(group)}
                          >
                            Confirm delete
                          </Button>
                          <Button
                            variant="secondary"
                            disabled={isPending}
                            onClick={() => setConfirmDeleteKey(null)}
                          >
                            Cancel
                          </Button>
                        </>
                      ) : (
                        <Button
                          variant="secondary"
                          disabled={isPending}
                          onClick={() => {
                            setGroupError(null);
                            setConfirmDeleteKey(group.groupKey);
                          }}
                        >
                          Delete
                        </Button>
                      )}
                    </div>
                  ) : null}
                </div>

                {isEditing ? (
                  <PaperExamEditorCard
                    group={group}
                    classInfo={classById.get(group.classId)}
                    onDone={() => setEditingGroupKey(null)}
                  />
                ) : (
                  <div className="overflow-x-auto rounded-[10px] border border-line">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-line bg-bg text-xs font-semibold uppercase tracking-wider text-muted">
                          <th className="px-4 py-2">Student ID</th>
                          <th className="px-4 py-2">Name</th>
                          <th className="px-4 py-2 text-right">Marks</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line bg-white">
                        {group.entries.map((entry) => (
                          <tr key={entry.markId}>
                            <td className="whitespace-nowrap px-4 py-2 font-display font-semibold text-ink">
                              {entry.studentCode}
                            </td>
                            <td className="px-4 py-2 font-medium text-ink">
                              <Link
                                href={`/admin/students/${entry.studentId}`}
                                className="hover:text-accent hover:underline"
                              >
                                {entry.fullName}
                              </Link>
                            </td>
                            <td className="whitespace-nowrap px-4 py-2 text-right font-display font-semibold text-ink">
                              {entry.status === "absent" || entry.marks === null ? (
                                <Badge variant="muted">Absent</Badge>
                              ) : (
                                `${entry.marks.toFixed(1)} / ${group.maxMarks} (${entry.percentLabel})`
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            );
          })}
            {paperTotalCount > paperPageSize ? (
              <Card className="overflow-hidden p-0">
                <Pagination
                  currentPage={paperPage}
                  totalItems={paperTotalCount}
                  pageSize={paperPageSize}
                  itemLabel="paper exams"
                />
              </Card>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
