"use client";

import { useActionState, useEffect, useState } from "react";
import { Button, Card, Input, useToast } from "@/components/ui";
import {
  createClassAction,
  type ClassActionResult,
} from "@/lib/admin/classes-actions";

const initialState: ClassActionResult = {
  ok: false,
  error: null,
};

export function CreateClassForm({ defaultYear }: { defaultYear: number }) {
  const [state, formAction, isPending] = useActionState(
    createClassAction,
    initialState
  );
  const [name, setName] = useState("");
  const [academicYear, setAcademicYear] = useState(String(defaultYear));
  const { showToast } = useToast();

  useEffect(() => {
    if (state.ok) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setName("");
      setAcademicYear(String(defaultYear));
      if (state.message) {
        showToast(state.message, "success");
      }
    }
  }, [defaultYear, showToast, state]);

  return (
    <Card>
      <h2 className="text-lg font-semibold text-ink">Create class</h2>
      <p className="mt-1 text-sm text-muted">
        Add a class by subject/grade and academic year.
      </p>

      <form
        action={formAction}
        className="mt-4 grid gap-4 sm:grid-cols-[1fr_160px_auto] sm:items-end"
        noValidate
      >
        <Input
          label="Class name"
          name="name"
          placeholder="Grade 10 Science"
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={isPending}
          required
        />

        <Input
          label="Academic year"
          name="academicYear"
          type="number"
          min={2000}
          max={2100}
          value={academicYear}
          onChange={(e) => setAcademicYear(e.target.value)}
          disabled={isPending}
          required
        />

        <Button type="submit" variant="primary" isLoading={isPending}>
          Create class
        </Button>
      </form>

      {state.error ? (
        <p role="alert" className="mt-3 text-sm font-medium text-accent">
          {state.error}
        </p>
      ) : state.ok && state.message ? (
        <p role="status" className="mt-3 text-sm font-medium text-teal">
          {state.message}
        </p>
      ) : null}
    </Card>
  );
}
