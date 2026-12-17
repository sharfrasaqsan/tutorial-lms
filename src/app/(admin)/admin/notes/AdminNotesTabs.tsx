"use client";

import { useState } from "react";
import { NavIcon } from "@/components/layout/NavIcons";
import { Button, Card, EmptyState, Pagination } from "@/components/ui";
import { cn } from "@/lib/utils/cn";
import type { AdminNoteItem } from "./AdminNoteRow";
import { AdminNotesGroupCard } from "./AdminNotesGroupCard";
import { UploadNoteCard, type NoteClassOption } from "./UploadNoteCard";

export type AdminNotesTab = "library" | "upload";

export interface AdminNotesGroup {
  cls: NoteClassOption;
  notes: AdminNoteItem[];
}

export function AdminNotesTabs({
  initialTab,
  classes,
  classGroups,
  totalNotesCount,
  currentPage,
  pageSize,
}: {
  initialTab: AdminNotesTab;
  classes: NoteClassOption[];
  classGroups: AdminNotesGroup[];
  totalNotesCount: number;
  currentPage: number;
  pageSize: number;
}) {
  const [activeTab, setActiveTab] = useState<AdminNotesTab>(initialTab);

  function handleTabChange(nextTab: AdminNotesTab) {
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
        aria-label="Notes management sections"
        className="grid grid-cols-2 gap-1.5 rounded-card border border-line bg-white p-1.5 sm:max-w-md"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "library"}
          onClick={() => handleTabChange("library")}
          className={cn(
            "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            activeTab === "library"
              ? "bg-accent text-white"
              : "text-muted hover:bg-bg hover:text-ink"
          )}
        >
          <span>Notes library</span>
          <span
            className={cn(
              "inline-flex min-w-[24px] items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-semibold",
              activeTab === "library"
                ? "bg-white/20 text-white"
                : "bg-bg text-ink"
            )}
          >
            {totalNotesCount}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "upload"}
          onClick={() => handleTabChange("upload")}
          className={cn(
            "inline-flex min-h-[44px] items-center justify-center rounded-[10px] px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            activeTab === "upload"
              ? "bg-accent text-white"
              : "text-muted hover:bg-bg hover:text-ink"
          )}
        >
          Upload PDF
        </button>
      </div>

      {activeTab === "library" ? (
        <div role="tabpanel" aria-label="Notes library">
          {classGroups.length === 0 ? (
            <EmptyState
              icon={<NavIcon name="notes" />}
              title="No PDF notes uploaded yet"
              description="Uploaded PDF notes will appear here grouped by class."
              action={
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => handleTabChange("upload")}
                >
                  Upload first PDF
                </Button>
              }
            />
          ) : (
            <div className="flex flex-col gap-5">
              {classGroups.map(({ cls, notes }) => (
                <AdminNotesGroupCard
                  key={cls.id}
                  className={cls.name}
                  academicYear={cls.academic_year}
                  notes={notes}
                />
              ))}
              {totalNotesCount > pageSize ? (
                <Card className="overflow-hidden p-0">
                  <Pagination
                    currentPage={currentPage}
                    totalItems={totalNotesCount}
                    pageSize={pageSize}
                    itemLabel="notes"
                  />
                </Card>
              ) : null}
            </div>
          )}
        </div>
      ) : null}

      {activeTab === "upload" ? (
        <div role="tabpanel" aria-label="Upload PDF">
          <UploadNoteCard classes={classes} />
        </div>
      ) : null}
    </div>
  );
}
