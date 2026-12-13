import { useId, type ComponentPropsWithRef } from "react";
import { cn } from "@/lib/utils/cn";

export interface InputProps extends ComponentPropsWithRef<"input"> {
  label: string;
  hint?: string;
  error?: string;
}

export function Input({
  label,
  hint,
  error,
  id,
  className,
  ...props
}: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;

  const describedBy = error ? errorId : hint ? hintId : undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="text-sm font-medium text-ink">
        {label}
      </label>
      <input
        id={inputId}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
        className={cn(
          "min-h-[44px] w-full rounded-[10px] border bg-white px-3.5 py-2.5 text-base text-ink",
          "placeholder:text-muted/80",
          "focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25",
          "disabled:cursor-not-allowed disabled:bg-bg disabled:text-muted",
          error ? "border-accent" : "border-line",
          className
        )}
        {...props}
      />
      {error ? (
        <p id={errorId} role="alert" className="text-sm font-medium text-accent">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
