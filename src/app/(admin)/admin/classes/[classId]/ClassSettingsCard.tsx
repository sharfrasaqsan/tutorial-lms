"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, Input } from "@/components/ui";
import {
  archiveClassAction,
  deleteClassAction,
  unarchiveClassAction,
  updateClassAction,
} from "@/lib/admin/classes-actions";

export interface ClassSettingsCardProps {
  classId: string;
  initialName: string;
  initialYear: number;
  initialArchived: boolean;
}

export function ClassSettingsCard({
  classId,
  initialName,
  initialYear,
  initialArchived,
}: ClassSettingsCardProps) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [year, setYear] = useState(String(initialYear));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmName, setConfirmName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSavedMsg(null);

    startTransition(async () => {
      const result = await updateClassAction(
        classId,
        name,
        Number(year.trim())
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSavedMsg("Class details updated.");
    });
  }

  function handleToggleArchive() {
    setError(null);
    setSavedMsg(null);

    startTransition(async () => {
      const result = initialArchived
        ? await unarchiveClassAction(classId)
        : await archiveClassAction(classId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSavedMsg(result.message ?? "Updated class archive state.");
      router.refresh();
    });
  }

  function handleDelete() {
    setError(null);
    setSavedMsg(null);
    if (confirmName.trim() !== initialName) {
      setError(`Type "${initialName}" to confirm deletion.`);
      return;
    }

    startTransition(async () => {
      const result = await deleteClassAction(classId);
      if (!result.ok) {
        setError(result.error);
        setConfirmDelete(false);
        setConfirmName("");
        return;
      }
      router.push("/admin/classes");
    });
  }

  return (
    <Card>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <form
          onSubmit={handleSave}
          className="grid flex-1 gap-4 sm:grid-cols-[1fr_150px_auto] sm:items-end"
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
          <Button type="submit" variant="primary" isLoading={isPending}>
            Save changes
          </Button>
        </form>

        <div className="flex flex-wrap items-end gap-2 border-t border-line pt-4 lg:border-t-0 lg:pt-0">
          <Button
            variant="secondary"
            disabled={isPending}
            onClick={handleToggleArchive}
          >
            {initialArchived ? "Unarchive class" : "Archive class"}
          </Button>

          {confirmDelete ? (
            <div className="flex flex-wrap items-end gap-2">
              <div className="w-48">
                <Input
                  label={`Type "${initialName}"`}
                  value={confirmName}
                  onChange={(e) => setConfirmName(e.target.value)}
                  disabled={isPending}
                />
              </div>
              <Button
                variant="primary"
                isLoading={isPending}
                disabled={confirmName.trim() !== initialName}
                onClick={handleDelete}
              >
                Confirm delete class
              </Button>
              <Button
                variant="secondary"
                disabled={isPending}
                onClick={() => {
                  setConfirmDelete(false);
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
                setSavedMsg(null);
                setConfirmName("");
                setConfirmDelete(true);
              }}
            >
              Delete class
            </Button>
          )}
        </div>
      </div>

      {error ? (
        <p role="alert" className="mt-3 text-sm font-medium text-accent">
          {error}
        </p>
      ) : savedMsg ? (
        <p role="status" className="mt-3 text-sm font-medium text-teal">
          {savedMsg}
        </p>
      ) : null}
    </Card>
  );
}
