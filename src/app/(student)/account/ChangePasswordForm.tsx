"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Button, Card, Input } from "@/components/ui";
import {
  changeStudentPasswordAction,
  type ChangePasswordActionState,
} from "./actions";

const initialState: ChangePasswordActionState = {
  ok: false,
  error: null,
};

export function ChangePasswordForm({
  mustChangePassword,
}: {
  mustChangePassword: boolean;
}) {
  const [state, formAction, isPending] = useActionState(
    changeStudentPasswordAction,
    initialState
  );
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  return (
    <Card>
      <h2 className="text-lg font-semibold text-ink">Change password</h2>
      <p className="mt-1 text-sm text-muted">
        Choose a password of at least 8 characters that you will remember.
      </p>

      <form
        action={formAction}
        className="mt-4 flex max-w-md flex-col gap-4"
        noValidate
      >
        {state.error ? (
          <div
            role="alert"
            className="rounded-[10px] border border-accent bg-bg px-3.5 py-2.5 text-sm font-medium text-accent"
          >
            {state.error}
          </div>
        ) : null}

        {state.ok && state.message ? (
          <div
            role="status"
            className="flex flex-col gap-2 rounded-[10px] border border-teal bg-bg px-3.5 py-3 text-sm font-medium text-teal"
          >
            <p>{state.message}</p>
            <div>
              <Link
                href="/home"
                className="inline-flex min-h-[44px] items-center font-semibold text-ink underline hover:text-accent"
              >
                Go to Home &rarr;
              </Link>
            </div>
          </div>
        ) : null}

        <Input
          label="Current password"
          name="currentPassword"
          type="password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          autoComplete="current-password"
          disabled={isPending}
          required
        />

        <Input
          label="New password (min 8 characters)"
          name="newPassword"
          type="password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          autoComplete="new-password"
          disabled={isPending}
          required
        />

        <Input
          label="Confirm new password"
          name="confirmPassword"
          type="password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          autoComplete="new-password"
          disabled={isPending}
          required
        />

        <div className="pt-1">
          <Button type="submit" variant="primary" isLoading={isPending}>
            {mustChangePassword ? "Save new password" : "Update password"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
