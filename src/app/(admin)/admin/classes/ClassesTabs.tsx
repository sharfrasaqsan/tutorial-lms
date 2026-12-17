"use client";

import { useState } from "react";
import { NavIcon } from "@/components/layout/NavIcons";
import { Button, EmptyState } from "@/components/ui";
import { cn } from "@/lib/utils/cn";
import { ClassesListView } from "./ClassesListView";
import type { ClassListItem } from "./ClassRowCard";
import { CreateClassForm } from "./CreateClassForm";

export type ClassesTab = "list" | "create";

export function ClassesTabs({
  initialTab,
  classes,
  totalClasses,
  archivedCount,
  showArchived,
  currentPage,
  pageSize,
  defaultYear,
}: {
  initialTab: ClassesTab;
  classes: ClassListItem[];
  totalClasses: number;
  archivedCount: number;
  showArchived: boolean;
  currentPage: number;
  pageSize: number;
  defaultYear: number;
}) {
  const [activeTab, setActiveTab] = useState<ClassesTab>(initialTab);

  function handleTabChange(nextTab: ClassesTab) {
    setActiveTab(nextTab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", nextTab);
      window.history.replaceState(null, "", url.toString());
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div
        role="tablist"
        aria-label="Classes management sections"
        className="grid grid-cols-2 gap-1.5 rounded-card border border-line bg-white p-1.5 sm:max-w-md"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "list"}
          onClick={() => handleTabChange("list")}
          className={cn(
            "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            activeTab === "list"
              ? "bg-accent text-white"
              : "text-muted hover:bg-bg hover:text-ink"
          )}
        >
          <span>All classes</span>
          <span
            className={cn(
              "inline-flex min-w-[24px] items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-semibold",
              activeTab === "list" ? "bg-white/20 text-white" : "bg-bg text-ink"
            )}
          >
            {totalClasses}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "create"}
          onClick={() => handleTabChange("create")}
          className={cn(
            "inline-flex min-h-[44px] items-center justify-center rounded-[10px] px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            activeTab === "create"
              ? "bg-accent text-white"
              : "text-muted hover:bg-bg hover:text-ink"
          )}
        >
          Create class
        </button>
      </div>

      {activeTab === "list" ? (
        <div role="tabpanel" aria-label="All classes">
          {totalClasses === 0 && archivedCount === 0 ? (
            <EmptyState
              icon={<NavIcon name="classes" />}
              title="No classes created yet"
              description="Create your first class (for example, Grade 10 Science) to begin enrolling students."
              action={
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => handleTabChange("create")}
                >
                  Create first class
                </Button>
              }
            />
          ) : (
            <ClassesListView
              classes={classes}
              totalClasses={totalClasses}
              archivedCount={archivedCount}
              showArchived={showArchived}
              currentPage={currentPage}
              pageSize={pageSize}
            />
          )}
        </div>
      ) : null}

      {activeTab === "create" ? (
        <div role="tabpanel" aria-label="Create class">
          <CreateClassForm defaultYear={defaultYear} />
        </div>
      ) : null}
    </div>
  );
}
