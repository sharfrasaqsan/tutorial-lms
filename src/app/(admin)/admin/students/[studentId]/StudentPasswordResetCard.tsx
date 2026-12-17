"use client";

import { useState, useTransition } from "react";
import {
  LoginDetailsCard,
  type StudentCredentials,
} from "@/components/admin/LoginDetailsCard";
import { Button, Card, Input } from "@/components/ui";
import { resetStudentPasswordAction } from "@/lib/admin/students-actions";
import { generateReadablePassword } from "@/lib/utils/password";

export function StudentPasswordResetCard({
  studentId,
}: {
  studentId: string;
}) {
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [resetCredentials, setResetCredentials] =
    useState<StudentCredentials | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleGenerate() {
    setNewPassword(generateReadablePassword());
    setError(null);
  }

  function handleReset(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    startTransition(async () => {
      const result = await resetStudentPasswordAction(studentId, newPassword);
      if (!result.ok || !result.credentials) {
        setError(result.error ?? "Could not reset password.");
        return;
      }

      setResetCredentials(result.credentials);
      setNewPassword("");
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {resetCredentials ? (
        <LoginDetailsCard
          heading="Updated login details"
          credentials={resetCredentials}
          onDismiss={() => setResetCredentials(null)}
        />
      ) : null}

      <Card>
        <h2 className="text-lg font-semibold text-ink">Reset password</h2>
        <p className="mt-1 text-sm text-muted">
          Set a new password when a student forgets theirs. The new password is
          shown once for copying or printing.
        </p>

        <form
          onSubmit={handleReset}
          className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
          noValidate
        >
          <div className="min-w-0 flex-1">
            <Input
              label="New password (min 8 characters)"
              type="text"
              placeholder="k7m4-p9x2-m3n8"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              disabled={isPending}
              required
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={isPending}
              onClick={handleGenerate}
            >
              Generate
            </Button>
            <Button type="submit" variant="primary" isLoading={isPending}>
              Reset password
            </Button>
          </div>
        </form>

        {error ? (
          <p role="alert" className="mt-3 text-sm font-medium text-accent">
            {error}
          </p>
        ) : null}
      </Card>
    </div>
  );
}
