import type { ReactNode } from "react";
import { cn } from "@/lib/utils/cn";
import { DesktopSidebar } from "./DesktopSidebar";
import { MobileHeader } from "./MobileHeader";
import { MobileTabBar } from "./MobileTabBar";
import type { NavItem } from "./nav-items";
import { TabletTopNav } from "./TabletTopNav";

export interface RoleShellProps {
  items: readonly NavItem[];
  fullName: string;
  subtitle: string;
  navLabel: string;
  maxPrimaryMobileTabs?: number;
  containerClassName?: string;
  children: ReactNode;
}

export function RoleShell({
  items,
  fullName,
  subtitle,
  navLabel,
  maxPrimaryMobileTabs,
  containerClassName = "max-w-[960px]",
  children,
}: RoleShellProps) {
  return (
    <div className="min-h-dvh overflow-x-hidden bg-bg text-ink">
      <DesktopSidebar
        items={items}
        fullName={fullName}
        subtitle={subtitle}
        ariaLabel={navLabel}
      />

      <div className="flex min-h-dvh flex-col lg:pl-[248px]">
        <TabletTopNav
          items={items}
          fullName={fullName}
          ariaLabel={navLabel}
        />

        <MobileHeader fullName={fullName} subtitle={subtitle} />

        <main
          className={cn(
            "mx-auto w-full flex-1 px-4 pt-6 pb-24 sm:px-6 md:pb-10 lg:px-8 lg:py-8",
            containerClassName
          )}
        >
          {children}
        </main>
      </div>

      <MobileTabBar
        items={items}
        maxPrimaryTabs={maxPrimaryMobileTabs}
        ariaLabel={navLabel}
      />
    </div>
  );
}
