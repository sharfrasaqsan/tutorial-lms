"use client";

import { useState } from "react";
import { cn } from "@/lib/utils/cn";
import { CreateStudentCard, type ClassOption } from "./CreateStudentCard";
import { ImportStudentsCard } from "./ImportStudentsCard";
import {
  StudentsDirectoryCard,
  type StudentDirectoryRow,
} from "./StudentsDirectoryCard";

export type StudentsTab = "directory" | "create" | "import";

export function StudentsTabs({
  initialTab,
  students,
  totalStudents,
  currentPage,
  pageSize,
  classes,
}: {
  initialTab: StudentsTab;
  students: StudentDirectoryRow[];
  totalStudents: number;
  currentPage: number;
  pageSize: number;
  classes: ClassOption[];
}) {
  const [activeTab, setActiveTab] = useState<StudentsTab>(initialTab);

  function handleTabChange(nextTab: StudentsTab) {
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
        aria-label="Student management sections"
        className="grid grid-cols-1 gap-1.5 rounded-card border border-line bg-white p-1.5 sm:grid-cols-3 sm:max-w-xl"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "directory"}
          onClick={() => handleTabChange("directory")}
          className={cn(
            "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            activeTab === "directory"
              ? "bg-accent text-white"
              : "text-muted hover:bg-bg hover:text-ink"
          )}
        >
          <span>Student directory</span>
          <span
            className={cn(
              "inline-flex min-w-[24px] items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-semibold",
              activeTab === "directory"
                ? "bg-white/20 text-white"
                : "bg-bg text-ink"
            )}
          >
            {totalStudents}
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
          Create student
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "import"}
          onClick={() => handleTabChange("import")}
          className={cn(
            "inline-flex min-h-[44px] items-center justify-center rounded-[10px] px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            activeTab === "import"
              ? "bg-accent text-white"
              : "text-muted hover:bg-bg hover:text-ink"
          )}
        >
          Import CSV
        </button>
      </div>

      {activeTab === "directory" ? (
        <div role="tabpanel" aria-label="Student directory">
          <StudentsDirectoryCard
            students={students}
            totalStudents={totalStudents}
            currentPage={currentPage}
            pageSize={pageSize}
            classes={classes}
          />
        </div>
      ) : null}

      {activeTab === "create" ? (
        <div role="tabpanel" aria-label="Create student">
          <CreateStudentCard classes={classes} />
        </div>
      ) : null}

      {activeTab === "import" ? (
        <div role="tabpanel" aria-label="Import CSV">
          <ImportStudentsCard classes={classes} />
        </div>
      ) : null}
    </div>
  );
}
