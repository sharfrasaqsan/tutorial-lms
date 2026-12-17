"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOutAction } from "@/lib/auth/actions";
import { COLLEGE_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils/cn";
import { isNavItemActive, type NavItem } from "./nav-items";
import { UserAvatar } from "./UserAvatar";

export interface TabletTopNavProps {
  items: readonly NavItem[];
  fullName: string;
  ariaLabel: string;
}

export function TabletTopNav({
  items,
  fullName,
  ariaLabel,
}: TabletTopNavProps) {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-30 hidden h-16 border-b border-line bg-white px-4 md:block lg:hidden">
      <div className="mx-auto grid h-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] bg-accent font-display text-[11px] font-bold text-white"
          >
            TC
          </span>
          <span className="font-display text-[11px] font-semibold uppercase tracking-[0.11em] text-ink">
            {COLLEGE_NAME}
          </span>
        </div>

        <nav
          aria-label={ariaLabel}
          className="no-scrollbar flex h-full min-w-0 items-center gap-0.5 overflow-x-auto"
        >
          {items.map((item) => {
            const active = isNavItemActive(pathname, item);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative inline-flex h-full min-h-[44px] shrink-0 items-center whitespace-nowrap px-2.5 text-[12.5px] transition-colors",
                  "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
                  active
                    ? "font-semibold text-accent"
                    : "font-medium text-muted hover:text-ink"
                )}
              >
                <span>{item.label}</span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute inset-x-1.5 bottom-0 h-[3px] rounded-t",
                    active ? "bg-accent" : "bg-transparent"
                  )}
                />
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <UserAvatar name={fullName} className="h-7 w-7 text-[11px]" />
          <span className="max-w-[80px] truncate text-xs font-medium text-ink">
            {fullName}
          </span>
          <form action={signOutAction}>
            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-[9px] border border-line bg-white px-2.5 text-xs font-medium text-ink transition-colors hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Sign out
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
