"use client";

import { useId } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { StudentCombinedMarkRow } from "@/lib/admin/marks-queries";
import type { StudentNotifyBy } from "@/lib/admin/students-actions";
import { cn } from "@/lib/utils/cn";
import type { ClassOption } from "../CreateStudentCard";
import { StudentContactCard } from "./StudentContactCard";
import { StudentEnrollmentsCard } from "./StudentEnrollmentsCard";
import { StudentMarksHistoryCard } from "./StudentMarksHistoryCard";
import { StudentPasswordResetCard } from "./StudentPasswordResetCard";
import { StudentProfileNameCard } from "./StudentProfileNameCard";
import { StudentStatusCard } from "./StudentStatusCard";

export type StudentManageTabKey = "profile" | "classes" | "marks" | "password";

const VALID_TABS: readonly StudentManageTabKey[] = [
  "profile",
  "classes",
  "marks",
  "password",
];

function isValidTab(value: string | null): value is StudentManageTabKey {
  return value !== null && (VALID_TABS as readonly string[]).includes(value);
}

export interface StudentManageTabsProps {
  studentId: string;
  fullName: string;
  studentCode: string;
  isActive: boolean;
  contactEmail: string | null;
  contactPhone: string | null;
  notifyBy: StudentNotifyBy;
  createdDateLabel: string;
  enrolledClasses: ClassOption[];
  availableClasses: ClassOption[];
  marks: StudentCombinedMarkRow[];
}

export function StudentManageTabs({
  studentId,
  fullName,
  studentCode,
  isActive,
  contactEmail,
  contactPhone,
  notifyBy,
  createdDateLabel,
  enrolledClasses,
  availableClasses,
  marks,
}: StudentManageTabsProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const baseId = useId();

  const rawTab = searchParams.get("tab");
  const activeTab: StudentManageTabKey = isValidTab(rawTab)
    ? rawTab
    : "profile";

  function selectTab(nextTab: StudentManageTabKey) {
    if (nextTab === activeTab) return;
    const params = new URLSearchParams(searchParams.toString());
    if (nextTab === "profile") {
      params.delete("tab");
    } else {
      params.set("tab", nextTab);
    }
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  const tabs: Array<{
    key: StudentManageTabKey;
    label: string;
    count?: number;
  }> = [
    { key: "profile", label: "Profile" },
    { key: "classes", label: "Classes", count: enrolledClasses.length },
    { key: "marks", label: "Marks", count: marks.length },
    { key: "password", label: "Password" },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div
        role="tablist"
        aria-label="Student management sections"
        className="grid grid-cols-2 gap-1.5 rounded-card border border-line bg-white p-1.5 sm:grid-cols-4"
      >
        {tabs.map((tab) => {
          const active = tab.key === activeTab;
          return (
            <button
              key={tab.key}
              id={`${baseId}-tab-${tab.key}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`${baseId}-panel-${tab.key}`}
              onClick={() => selectTab(tab.key)}
              className={cn(
                "inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[10px] px-3 py-2 text-sm font-semibold transition-colors",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                active
                  ? "bg-accent text-white"
                  : "text-muted hover:bg-bg hover:text-ink"
              )}
            >
              <span>{tab.label}</span>
              {typeof tab.count === "number" ? (
                <span
                  className={cn(
                    "inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-0.5 text-[11px]",
                    active ? "bg-white/20 text-white" : "bg-bg text-ink"
                  )}
                >
                  {tab.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {activeTab === "profile" ? (
        <div
          id={`${baseId}-panel-profile`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-profile`}
          className="flex flex-col gap-6"
        >
          <StudentProfileNameCard
            studentId={studentId}
            initialFullName={fullName}
            studentCode={studentCode}
            createdDateLabel={createdDateLabel}
          />
          <StudentContactCard
            studentId={studentId}
            initialEmail={contactEmail}
            initialPhone={contactPhone}
            initialNotifyBy={notifyBy}
          />
          <StudentStatusCard studentId={studentId} isActive={isActive} />
        </div>
      ) : null}

      {activeTab === "classes" ? (
        <div
          id={`${baseId}-panel-classes`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-classes`}
        >
          <StudentEnrollmentsCard
            studentId={studentId}
            enrolledClasses={enrolledClasses}
            availableClasses={availableClasses}
          />
        </div>
      ) : null}

      {activeTab === "marks" ? (
        <div
          id={`${baseId}-panel-marks`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-marks`}
        >
          <StudentMarksHistoryCard marks={marks} />
        </div>
      ) : null}

      {activeTab === "password" ? (
        <div
          id={`${baseId}-panel-password`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-password`}
        >
          <StudentPasswordResetCard studentId={studentId} />
        </div>
      ) : null}
    </div>
  );
}
