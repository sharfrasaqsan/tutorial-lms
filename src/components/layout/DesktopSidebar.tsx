"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui";
import { signOutAction } from "@/lib/auth/actions";
import { COLLEGE_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils/cn";
import { NavIcon } from "./NavIcons";
import { isNavItemActive, type NavItem } from "./nav-items";
import { UserAvatar } from "./UserAvatar";

export interface DesktopSidebarProps {
  items: readonly NavItem[];
  fullName: string;
  subtitle: string;
  ariaLabel: string;
}

export function DesktopSidebar({
  items,
  fullName,
  subtitle,
  ariaLabel,
}: DesktopSidebarProps) {
  const pathname = usePathname();

  return (
    <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-[248px] lg:flex-col lg:border-r lg:border-line lg:bg-white">
      <div className="flex items-center gap-2.5 border-b border-line px-4 py-4">
        <span
          aria-hidden="true"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-accent font-display text-xs font-bold tracking-tight text-white"
        >
          TC
        </span>
        <div className="min-w-0">
          <p className="truncate font-display text-[11px] font-semibold uppercase tracking-[0.12em] text-accent">
            {COLLEGE_NAME}
          </p>
          <p className="truncate text-[11px] font-medium text-muted">
            {subtitle}
          </p>
        </div>
      </div>

      <nav
        aria-label={ariaLabel}
        className="flex-1 overflow-y-auto px-3 py-3.5"
      >
        <div className="flex flex-col gap-0.5">
          {items.map((item) => {
            const active = isNavItemActive(pathname, item);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-h-[38px] items-center gap-2.5 rounded-[8px] px-3 py-2 text-[13.5px] transition-colors",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                  active
                    ? "bg-accent/10 font-semibold text-accent"
                    : "font-medium text-ink/85 hover:bg-bg hover:text-ink"
                )}
              >
                {active ? (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-accent"
                  />
                ) : null}
                <NavIcon
                  name={item.icon}
                  className={cn(
                    "h-4 w-4",
                    active ? "text-accent" : "text-muted"
                  )}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      <div className="border-t border-line p-3.5">
        <div className="flex items-center gap-2.5">
          <UserAvatar name={fullName} className="h-8 w-8 text-xs" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold text-ink">
              {fullName}
            </p>
            <p className="truncate text-[11px] font-medium text-muted">
              {subtitle}
            </p>
          </div>
        </div>

        <form action={signOutAction} className="mt-2.5">
          <Button type="submit" variant="secondary" className="w-full">
            Sign out
          </Button>
        </form>
      </div>
    </aside>
  );
}
