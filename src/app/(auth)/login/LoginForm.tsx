"use client";

import { useActionState, useState } from "react";
import { Button, Input } from "@/components/ui";
import { signInAction, type SignInActionState } from "@/lib/auth/actions";

export interface LoginFormProps {
  initialNotice?: string | null;
  nextPath?: string | null;
}

const initialState: SignInActionState = {
  error: null,
};

export function LoginForm({
  initialNotice = null,
  nextPath = null,
}: LoginFormProps) {
  const [state, formAction, isPending] = useActionState(
    signInAction,
    initialState
  );
  const [identifier, setIdentifier] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const errorMessage = state.error ?? initialNotice;

  return (
    <form action={formAction} className="mt-6 flex flex-col gap-5" noValidate>
      <input type="hidden" name="next" value={nextPath ?? ""} />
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

      <div className="relative">
        <Input
          label="Password"
          name="password"
          type={showPassword ? "text" : "password"}
          autoComplete="current-password"
          disabled={isPending}
          className="pr-16"
          required
        />
        <button
          type="button"
          onClick={() => setShowPassword((prev) => !prev)}
          disabled={isPending}
          className="absolute right-1.5 bottom-0 inline-flex min-h-[44px] items-center px-2.5 text-xs font-medium text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {showPassword ? "Hide" : "Show"}
        </button>
      </div>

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
