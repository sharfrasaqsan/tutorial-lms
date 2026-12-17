"use client";

import { useState } from "react";
import { cn } from "@/lib/utils/cn";
import {
  AddStudentsToClassCard,
  type CandidateStudent,
} from "./AddStudentsToClassCard";
import { ClassSettingsCard } from "./ClassSettingsCard";
import {
  EnrolledStudentsCard,
  type EnrolledStudentRow,
} from "./EnrolledStudentsCard";

export type ClassDetailTab = "enrolled" | "add" | "settings";

export function ClassDetailTabs({
  initialTab,
  classId,
  className,
  academicYear,
  isArchived,
  enrolledStudents,
  availableStudents,
}: {
  initialTab: ClassDetailTab;
  classId: string;
  className: string;
  academicYear: number;
  isArchived: boolean;
  enrolledStudents: EnrolledStudentRow[];
  availableStudents: CandidateStudent[];
}) {
  const [activeTab, setActiveTab] = useState<ClassDetailTab>(initialTab);

  function handleTabChange(nextTab: ClassDetailTab) {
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
        aria-label="Class management sections"
        className="grid grid-cols-1 gap-1.5 rounded-card border border-line bg-white p-1.5 sm:inline-grid sm:max-w-xl sm:grid-cols-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "enrolled"}
          onClick={() => handleTabChange("enrolled")}
          className={cn(
            "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            activeTab === "enrolled"
              ? "bg-accent text-white"
              : "text-muted hover:bg-bg hover:text-ink"
          )}
        >
          <span>Enrolled</span>
          <span
            className={cn(
              "inline-flex min-w-[24px] items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-semibold",
              activeTab === "enrolled"
                ? "bg-white/20 text-white"
                : "bg-bg text-ink"
            )}
          >
            {enrolledStudents.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "add"}
          onClick={() => handleTabChange("add")}
          className={cn(
            "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            activeTab === "add"
              ? "bg-accent text-white"
              : "text-muted hover:bg-bg hover:text-ink"
          )}
        >
          <span>Add students</span>
          <span
            className={cn(
              "inline-flex min-w-[24px] items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-semibold",
              activeTab === "add" ? "bg-white/20 text-white" : "bg-bg text-ink"
            )}
          >
            {availableStudents.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "settings"}
          onClick={() => handleTabChange("settings")}
          className={cn(
            "inline-flex min-h-[44px] items-center justify-center rounded-[10px] px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            activeTab === "settings"
              ? "bg-accent text-white"
              : "text-muted hover:bg-bg hover:text-ink"
          )}
        >
          Settings
        </button>
      </div>

      {activeTab === "enrolled" ? (
        <div role="tabpanel" aria-label="Enrolled students">
          <EnrolledStudentsCard classId={classId} students={enrolledStudents} />
        </div>
      ) : null}

      {activeTab === "add" ? (
        <div role="tabpanel" aria-label="Add students">
          <AddStudentsToClassCard
            classId={classId}
            availableStudents={availableStudents}
          />
        </div>
      ) : null}

      {activeTab === "settings" ? (
        <div role="tabpanel" aria-label="Class settings">
          <ClassSettingsCard
            classId={classId}
            initialName={className}
            initialYear={academicYear}
            initialArchived={isArchived}
          />
        </div>
      ) : null}
    </div>
  );
}
