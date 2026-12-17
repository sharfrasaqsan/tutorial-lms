"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  LoginDetailsCard,
  type StudentCredentials,
} from "@/components/admin/LoginDetailsCard";
import { Button, Card, Input } from "@/components/ui";
import { createStudentAction } from "@/lib/admin/students-actions";
import { generateReadablePassword } from "@/lib/utils/password";

export interface ClassOption {
  id: string;
  name: string;
  academic_year: number;
}

export function CreateStudentCard({ classes }: { classes: ClassOption[] }) {
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [createdCredentials, setCreatedCredentials] =
    useState<StudentCredentials | null>(null);
  const [createdStudentId, setCreatedStudentId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function toggleClass(classId: string) {
    setSelectedClassIds((prev) =>
      prev.includes(classId)
        ? prev.filter((id) => id !== classId)
        : [...prev, classId]
    );
  }

  function handleGeneratePassword() {
    setPassword(generateReadablePassword());
    setError(null);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    startTransition(async () => {
      const result = await createStudentAction({
        fullName,
        password,
        classIds: selectedClassIds,
      });

      if (!result.ok || !result.credentials) {
        setError(result.error ?? "Could not create student.");
        return;
      }

      setCreatedCredentials(result.credentials);
      setCreatedStudentId(result.studentId ?? null);
      setFullName("");
      setPassword("");
      setSelectedClassIds([]);
    });
  }

  return (
    <div className="flex flex-col gap-5">
      {createdCredentials ? (
        <div className="flex flex-col gap-2">
          <LoginDetailsCard
            credentials={createdCredentials}
            onDismiss={() => {
              setCreatedCredentials(null);
              setCreatedStudentId(null);
            }}
          />
          {createdStudentId ? (
            <div>
              <Link
                href={`/admin/students/${createdStudentId}`}
                className="inline-flex min-h-[44px] items-center text-sm font-medium text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Open {createdCredentials.fullName}&rsquo;s profile &rarr;
              </Link>
            </div>
          ) : null}
        </div>
      ) : null}

      <Card>
        <h2 className="text-lg font-semibold text-ink">Create student</h2>
        <p className="mt-1 text-sm text-muted">
          A unique Student ID (such as S26-001) is assigned automatically.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4" noValidate>
          <div className="grid gap-4 md:grid-cols-2">
            <Input
              label="Full name"
              name="fullName"
              placeholder="Kasun Perera"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              disabled={isPending}
              required
            />

            <div className="flex flex-col gap-1.5">
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <Input
                    label="Initial password (min 8 characters)"
                    name="password"
                    type="text"
                    placeholder="k7m4-p9x2-m3n8"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    disabled={isPending}
                    required
                  />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isPending}
                  onClick={handleGeneratePassword}
                >
                  Generate
                </Button>
              </div>
            </div>
          </div>

          <div>
            <p className="text-sm font-medium text-ink">
              Enroll in class(es){" "}
              <span className="font-normal text-muted">(optional)</span>
            </p>
            {classes.length === 0 ? (
              <p className="mt-1.5 rounded-[10px] border border-line bg-bg px-3.5 py-2.5 text-sm text-muted">
                No classes exist yet. You can enroll this student later from{" "}
                <Link
                  href="/admin/classes"
                  className="font-medium text-accent hover:underline"
                >
                  Classes
                </Link>
                .
              </p>
            ) : (
              <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {classes.map((cls) => {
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
            )}
          </div>

          {error ? (
            <p role="alert" className="text-sm font-medium text-accent">
              {error}
            </p>
          ) : null}

          <div className="flex justify-end">
            <Button type="submit" variant="primary" isLoading={isPending}>
              Create student account
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
