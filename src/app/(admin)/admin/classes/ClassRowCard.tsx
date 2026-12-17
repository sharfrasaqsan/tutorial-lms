"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Badge, Button, Card, Input } from "@/components/ui";
import {
  archiveClassAction,
  deleteClassAction,
  unarchiveClassAction,
  updateClassAction,
} from "@/lib/admin/classes-actions";

export interface ClassListItem {
  id: string;
  name: string;
  academic_year: number;
  is_archived: boolean;
  enrolledCount: number;
  examCount: number;
}

export function ClassRowCard({ item }: { item: ClassListItem }) {
  const [isEditing, setIsEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [confirmName, setConfirmName] = useState("");
  const [name, setName] = useState(item.name);
  const [year, setYear] = useState(String(item.academic_year));
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleStartEdit() {
    setName(item.name);
    setYear(String(item.academic_year));
    setError(null);
    setConfirmingDelete(false);
    setIsEditing(true);
  }

  function handleSaveEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    startTransition(async () => {
      const result = await updateClassAction(
        item.id,
        name,
        Number(year.trim())
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setIsEditing(false);
    });
  }

  function handleDelete() {
    setError(null);
    if (confirmName.trim() !== item.name) {
      setError(`Type "${item.name}" to confirm deletion.`);
      return;
    }

    startTransition(async () => {
      const result = await deleteClassAction(item.id);
      if (!result.ok) {
        setError(result.error);
        setConfirmingDelete(false);
        setConfirmName("");
      }
    });
  }

  function handleToggleArchive() {
    setError(null);
    startTransition(async () => {
      const result = item.is_archived
        ? await unarchiveClassAction(item.id)
        : await archiveClassAction(item.id);
      if (!result.ok) {
        setError(result.error);
      }
    });
  }

  return (
    <Card className="flex flex-col gap-4">
      {isEditing ? (
        <form
          onSubmit={handleSaveEdit}
          className="grid gap-3 sm:grid-cols-[1fr_140px_auto] sm:items-end"
          noValidate
        >
          <Input
            label="Class name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={isPending}
            required
          />
          <Input
            label="Academic year"
            type="number"
            min={2000}
            max={2100}
            value={year}
            onChange={(e) => setYear(e.target.value)}
            disabled={isPending}
            required
          />
          <div className="flex items-center gap-2">
            <Button type="submit" variant="primary" isLoading={isPending}>
              Save
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={isPending}
              onClick={() => {
                setIsEditing(false);
                setError(null);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/admin/classes/${item.id}`}
                className="font-display text-lg font-semibold text-ink hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {item.name}
              </Link>
              <Badge variant="neutral">{item.academic_year}</Badge>
              {item.is_archived ? (
                <Badge variant="muted">Archived</Badge>
              ) : null}
            </div>
            <p className="mt-1 text-sm text-muted">
              {item.enrolledCount}{" "}
              {item.enrolledCount === 1 ? "student" : "students"} enrolled ·{" "}
              {item.examCount} {item.examCount === 1 ? "exam" : "exams"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/admin/classes/${item.id}`}
              className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-line bg-white px-3.5 py-2 text-sm font-medium text-ink transition-colors hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Manage students
            </Link>
            <Button
              variant="secondary"
              disabled={isPending}
              onClick={handleStartEdit}
            >
              Rename
            </Button>

            <Button
              variant="secondary"
              disabled={isPending}
              onClick={handleToggleArchive}
            >
              {item.is_archived ? "Unarchive" : "Archive"}
            </Button>

            {confirmingDelete ? (
              <div className="flex flex-wrap items-end gap-2">
                <div className="w-48">
                  <Input
                    label={`Type "${item.name}"`}
                    value={confirmName}
                    onChange={(e) => setConfirmName(e.target.value)}
                    disabled={isPending}
                  />
                </div>
                <Button
                  variant="primary"
                  isLoading={isPending}
                  disabled={confirmName.trim() !== item.name}
                  onClick={handleDelete}
                >
                  Confirm delete
                </Button>
                <Button
                  variant="secondary"
                  disabled={isPending}
                  onClick={() => {
                    setConfirmingDelete(false);
                    setConfirmName("");
                  }}
                >
                  Cancel
                </Button>
              </div>
            ) : (
              <Button
                variant="secondary"
                disabled={isPending}
                onClick={() => {
                  setError(null);
                  setConfirmName("");
                  setConfirmingDelete(true);
                }}
              >
                Delete
              </Button>
            )}
          </div>
        </div>
      )}

      {error ? (
        <p role="alert" className="text-sm font-medium text-accent">
          {error}
        </p>
      ) : null}
    </Card>
  );
}
