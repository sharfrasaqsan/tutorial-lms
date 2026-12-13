"use client";

import { useId, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Card, Input } from "@/components/ui";
import { createExamAction } from "@/lib/admin/exams-actions";

export interface ExamClassOption {
  id: string;
  name: string;
  academic_year: number;
}

export function CreateExamCard({
  classes,
  defaultOpensLocal,
  defaultClosesLocal,
}: {
  classes: ExamClassOption[];
  defaultOpensLocal: string;
  defaultClosesLocal: string;
}) {
  const router = useRouter();
  const classSelectId = useId();
  const [classId, setClassId] = useState(classes[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [opensAt, setOpensAt] = useState(defaultOpensLocal);
  const [closesAt, setClosesAt] = useState(defaultClosesLocal);
  const [duration, setDuration] = useState("45");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (classes.length === 0) {
    return (
      <Card>
        <h2 className="text-lg font-semibold text-ink">Create exam</h2>
        <p className="mt-1.5 text-sm text-muted">
          Create a class first in{" "}
          <Link
            href="/admin/classes"
            className="font-medium text-accent hover:underline"
          >
            Classes
          </Link>{" "}
          before scheduling an exam.
        </p>
      </Card>
    );
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    startTransition(async () => {
      const result = await createExamAction({
        classId,
        title,
        opensAtColombo: opensAt,
        closesAtColombo: closesAt,
        durationMinutes: Number(duration.trim()),
      });

      if (!result.ok || !result.examId) {
        setError(result.error ?? "Could not create exam.");
        return;
      }

      router.push(`/admin/exams/${result.examId}`);
    });
  }

  return (
    <Card>
      <h2 className="text-lg font-semibold text-ink">Create draft exam</h2>
      <p className="mt-1 text-sm text-muted">
        All dates and times are in Sri Lanka time (Asia/Colombo) and stored in
        UTC. You will add questions on the next screen before publishing.
      </p>

      <form
        onSubmit={handleSubmit}
        className="mt-4 grid gap-4 md:grid-cols-2"
        noValidate
      >
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={classSelectId}
            className="text-sm font-medium text-ink"
          >
            Class
          </label>
          <select
            id={classSelectId}
            value={classId}
            disabled={isPending}
            onChange={(e) => setClassId(e.target.value)}
            className="min-h-[44px] w-full rounded-[10px] border border-line bg-white px-3.5 py-2.5 text-base text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
          >
            {classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name} ({cls.academic_year})
              </option>
            ))}
          </select>
        </div>

        <Input
          label="Exam title"
          placeholder="Term 1 — Unit 03 MCQ Test"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          disabled={isPending}
          required
        />

        <Input
          label="Opens at (Asia/Colombo)"
          type="datetime-local"
          value={opensAt}
          onChange={(e) => setOpensAt(e.target.value)}
          disabled={isPending}
          required
        />

        <Input
          label="Closes at (Asia/Colombo)"
          type="datetime-local"
          value={closesAt}
          onChange={(e) => setClosesAt(e.target.value)}
          disabled={isPending}
          required
        />

        <Input
          label="Duration (minutes)"
          type="number"
          min={1}
          max={600}
          value={duration}
          onChange={(e) => setDuration(e.target.value)}
          hint="Cannot exceed the window between opening and closing times."
          disabled={isPending}
          required
        />

        <div className="flex items-end justify-end">
          <Button type="submit" variant="primary" isLoading={isPending}>
            Create &amp; add questions
          </Button>
        </div>
      </form>

      {error ? (
        <p role="alert" className="mt-3 text-sm font-medium text-accent">
          {error}
        </p>
      ) : null}
    </Card>
  );
}
