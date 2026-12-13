"use client";

import { useActionState, useState } from "react";
import { Button, Input } from "@/components/ui";
import { signInAction, type SignInActionState } from "@/lib/auth/actions";

export interface LoginFormProps {
  initialNotice?: string | null;
}

const initialState: SignInActionState = {
  error: null,
};

export function LoginForm({ initialNotice = null }: LoginFormProps) {
  const [state, formAction, isPending] = useActionState(
    signInAction,
    initialState
  );
  const [identifier, setIdentifier] = useState("");

  const errorMessage = state.error ?? initialNotice;

  return (
    <form action={formAction} className="mt-6 flex flex-col gap-5" noValidate>
      {errorMessage ? (
        <div
          role="alert"
          className="rounded-[10px] border border-accent bg-white px-3.5 py-3 text-sm font-medium text-accent"
        >
          {errorMessage}
        </div>
      ) : null}

      <Input
        label="Student ID"
        name="identifier"
        type="text"
        placeholder="S26-001"
        value={identifier}
        onChange={(e) => setIdentifier(e.target.value)}
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        disabled={isPending}
        required
      />

      <Input
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        disabled={isPending}
        required
      />

      <Button
        type="submit"
        variant="primary"
        isLoading={isPending}
        className="mt-1 w-full"
      >
        Sign in
      </Button>

      <p className="text-center text-sm text-muted">
        Forgot your password? Ask your teacher to reset it.
      </p>
    </form>
  );
}
