"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils/cn";
import { NavIcon } from "./NavIcons";
import { isNavItemActive, type NavItem } from "./nav-items";

export interface MobileTabBarProps {
  items: readonly NavItem[];
  maxPrimaryTabs?: number;
  ariaLabel: string;
}

export function MobileTabBar({
  items,
  maxPrimaryTabs,
  ariaLabel,
}: MobileTabBarProps) {
  const pathname = usePathname();
  const [moreOpenPath, setMoreOpenPath] = useState<string | null>(null);

  const hasOverflow =
    typeof maxPrimaryTabs === "number" && items.length > maxPrimaryTabs;
  const primaryItems = hasOverflow ? items.slice(0, maxPrimaryTabs) : items;
  const overflowItems = hasOverflow ? items.slice(maxPrimaryTabs) : [];

  const isOverflowRouteActive = overflowItems.some((item) =>
    isNavItemActive(pathname, item)
  );
  const isMoreOpen = moreOpenPath === pathname;

  useEffect(() => {
    if (!isMoreOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMoreOpenPath(null);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isMoreOpen]);

  return (
    <>
      {hasOverflow && isMoreOpen ? (
        <div
          className="fixed inset-0 z-50 flex flex-col justify-end md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="More navigation options"
        >
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setMoreOpenPath(null)}
            className="fixed inset-0 bg-ink/40"
          />

          <div
            id="mobile-more-sheet"
            className="relative z-10 rounded-t-card border-t border-line bg-white px-4 pt-4 pb-8"
          >
            <div className="mb-3 flex items-center justify-between border-b border-line pb-3">
              <span className="font-display text-base font-semibold text-ink">
                More
              </span>
              <button
                type="button"
                aria-label="Close More menu"
                onClick={() => setMoreOpenPath(null)}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[10px] border border-line bg-white text-ink hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <NavIcon name="close" />
              </button>
            </div>

            <nav aria-label="Additional sections" className="flex flex-col gap-1.5">
              {overflowItems.map((item) => {
                const active = isNavItemActive(pathname, item);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setMoreOpenPath(null)}
                    className={cn(
                      "flex min-h-[48px] items-center gap-3 rounded-[10px] border px-3.5 py-2.5 text-sm font-medium transition-colors",
                      "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                      active
                        ? "border-accent bg-accent text-white"
                        : "border-line bg-white text-ink hover:bg-bg"
                    )}
                  >
                    <NavIcon
                      name={item.icon}
                      className={active ? "text-white" : "text-muted"}
                    />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>
      ) : null}

      <nav
        aria-label={ariaLabel}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className="flex items-stretch">
          {primaryItems.map((item) => {
            const active = isNavItemActive(pathname, item);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                onClick={() => setMoreOpenPath(null)}
                className={cn(
                  "relative flex min-h-[64px] flex-1 flex-col items-center justify-center gap-1 px-1 text-[12px] leading-tight transition-colors",
                  "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
                  active
                    ? "font-semibold text-accent"
                    : "font-medium text-muted hover:text-ink"
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute inset-x-0 top-0 h-[3px]",
                    active ? "bg-accent" : "bg-transparent"
                  )}
                />
                <NavIcon name={item.icon} />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}

          {hasOverflow ? (
            <button
              type="button"
              aria-expanded={isMoreOpen}
              aria-controls="mobile-more-sheet"
              onClick={() =>
                setMoreOpenPath((current) =>
                  current === pathname ? null : pathname
                )
              }
              className={cn(
                "relative flex min-h-[64px] flex-1 flex-col items-center justify-center gap-1 px-1 text-[12px] leading-tight transition-colors",
                "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
                isOverflowRouteActive || isMoreOpen
                  ? "font-semibold text-accent"
                  : "font-medium text-muted hover:text-ink"
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "absolute inset-x-0 top-0 h-[3px]",
                  isOverflowRouteActive || isMoreOpen
                    ? "bg-accent"
                    : "bg-transparent"
                )}
              />
              <NavIcon name="more" />
              <span>More</span>
            </button>
          ) : null}
        </div>
      </nav>
    </>
  );
}
