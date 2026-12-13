"use client";

import { useState, useTransition } from "react";
import { Button, Card, Input } from "@/components/ui";
import { updateStudentNameAction } from "@/lib/admin/students-actions";

export function StudentProfileNameCard({
  studentId,
  initialFullName,
  studentCode,
  createdDateLabel,
}: {
  studentId: string;
  initialFullName: string;
  studentCode: string;
  createdDateLabel: string;
}) {
  const [fullName, setFullName] = useState(initialFullName);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMessage(null);

    startTransition(async () => {
      const result = await updateStudentNameAction(studentId, fullName);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setMessage(result.message ?? "Saved.");
    });
  }

  return (
    <Card>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold text-ink">Student profile</h2>
        <span className="text-xs text-muted">
          Created {createdDateLabel} (Asia/Colombo)
        </span>
      </div>

      <form
        onSubmit={handleSubmit}
        className="mt-4 grid gap-4 sm:grid-cols-[160px_1fr_auto] sm:items-end"
        noValidate
      >
        <Input
          label="Student ID"
          value={studentCode}
          disabled
          readOnly
        />

        <Input
          label="Full name"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          disabled={isPending}
          required
        />

        <Button type="submit" variant="primary" isLoading={isPending}>
          Save name
        </Button>
      </form>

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
