import { signOutAction } from "@/lib/auth/actions";
import { COLLEGE_NAME } from "@/lib/constants";
import { UserAvatar } from "./UserAvatar";

export interface MobileHeaderProps {
  fullName: string;
  subtitle: string;
}

export function MobileHeader({ fullName, subtitle }: MobileHeaderProps) {
  return (
    <header className="sticky top-0 z-30 flex h-[54px] items-center justify-between gap-3 border-b border-line bg-white px-4 md:hidden">
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          aria-hidden="true"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] bg-accent font-display text-[11px] font-bold text-white"
        >
          TC
        </span>
        <div className="min-w-0">
          <p className="truncate font-display text-[11px] font-semibold uppercase tracking-[0.12em] text-accent">
            {COLLEGE_NAME}
          </p>
          <p className="truncate text-[11px] font-medium text-muted">{subtitle}</p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <UserAvatar name={fullName} className="h-8 w-8 text-xs" />
        <form action={signOutAction}>
          <button
            type="submit"
            className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-line bg-white px-3 text-xs font-medium text-ink transition-colors hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Sign out
          </button>
        </form>
      </div>
    </header>
  );
}
