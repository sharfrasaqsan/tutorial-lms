"use client";

import { useState, useTransition } from "react";
import { Badge, Button, Card } from "@/components/ui";
import { setStudentActiveStatusAction } from "@/lib/admin/students-actions";

export function StudentStatusCard({
  studentId,
  isActive,
}: {
  studentId: string;
  isActive: boolean;
}) {
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleToggleStatus(nextActive: boolean) {
    setError(null);
    setMessage(null);

    startTransition(async () => {
      const result = await setStudentActiveStatusAction(studentId, nextActive);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setConfirmDeactivate(false);
      setMessage(result.message ?? "Updated.");
    });
  }

  return (
    <Card>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-ink">Account status</h2>
            <Badge variant={isActive ? "teal" : "muted"}>
              {isActive ? "Active" : "Inactive"}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-muted">
            {isActive
              ? "Deactivating blocks sign-in immediately while preserving past exam attempts and paper marks."
              : "This student cannot sign in until you reactivate their account."}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {isActive ? (
            confirmDeactivate ? (
              <>
                <Button
                  variant="primary"
                  isLoading={isPending}
                  onClick={() => handleToggleStatus(false)}
                >
                  Confirm deactivate
                </Button>
                <Button
                  variant="secondary"
                  disabled={isPending}
                  onClick={() => setConfirmDeactivate(false)}
                >
                  Cancel
                </Button>
              </>
            ) : (
              <Button
                variant="secondary"
                disabled={isPending}
                onClick={() => {
                  setError(null);
                  setMessage(null);
                  setConfirmDeactivate(true);
                }}
              >
                Deactivate student
              </Button>
            )
          ) : (
            <Button
              variant="primary"
              isLoading={isPending}
              onClick={() => handleToggleStatus(true)}
            >
              Reactivate student
            </Button>
          )}
        </div>
      </div>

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
