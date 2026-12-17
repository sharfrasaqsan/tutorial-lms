import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils/cn";

export type CardProps = HTMLAttributes<HTMLDivElement>;

export function Card({ className, children, ...props }: CardProps) {
  return (
    <div
      className={cn(
        "rounded-card border border-line bg-white p-4 shadow-[0_1px_2px_rgba(15,27,45,0.03)] sm:p-5",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}
