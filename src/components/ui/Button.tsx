import type { ComponentPropsWithRef } from "react";
import { cn } from "@/lib/utils/cn";
import { Spinner } from "./Spinner";

export type ButtonVariant = "primary" | "secondary";

export interface ButtonProps extends ComponentPropsWithRef<"button"> {
  variant?: ButtonVariant;
  isLoading?: boolean;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "bg-accent text-white border-accent shadow-[0_1px_2px_rgba(194,59,30,0.18)] hover:opacity-92 active:opacity-85",
  secondary:
    "bg-white text-ink border-line hover:bg-bg active:bg-line/50",
};

export function Button({
  variant = "primary",
  isLoading = false,
  disabled,
  type = "button",
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || isLoading}
      className={cn(
        "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[9px] border px-3.5 py-2 text-[13px] font-medium transition-colors lg:min-h-[38px]",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        "disabled:cursor-not-allowed disabled:opacity-55",
        variantClasses[variant],
        className
      )}
      {...props}
    >
      {isLoading ? <Spinner size="sm" label="Working" /> : null}
      {children}
    </button>
  );
}
