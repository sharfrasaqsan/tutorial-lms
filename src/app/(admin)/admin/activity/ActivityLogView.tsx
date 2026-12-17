"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Badge, Button, Card, EmptyState, Pagination } from "@/components/ui";

export interface ActivityLogItem {
  id: number;
  actorName: string;
  action: string;
  entity: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  createdAtLabel: string;
}

const KNOWN_ACTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "", label: "All actions" },
  { value: "attempt.reopen", label: "Attempt reopened" },
  { value: "attempt.extend", label: "Attempt time extended" },
  { value: "attempt.force_submit", label: "Attempt force-submitted" },
  { value: "question.key_correct", label: "Answer key corrected" },
  { value: "question.void", label: "Question voided" },
  { value: "paper_exam.create", label: "Paper exam created" },
  { value: "paper_exam.update", label: "Paper exam updated" },
  { value: "paper_exam.delete", label: "Paper exam deleted" },
  { value: "exam.delete", label: "Online exam deleted" },
  { value: "class.archive", label: "Class archived" },
  { value: "class.unarchive", label: "Class restored" },
  { value: "class.delete", label: "Class deleted" },
  { value: "enrollment.add", label: "Student enrolled" },
  { value: "enrollment.bulk_add", label: "Students bulk enrolled" },
  { value: "enrollment.remove", label: "Student unenrolled" },
  { value: "note.delete", label: "Note deleted" },
  { value: "student.activate", label: "Student activated" },
  { value: "student.deactivate", label: "Student deactivated" },
  { value: "student.password_reset", label: "Student password reset" },
];

function getActionBadgeVariant(
  action: string
): "neutral" | "accent" | "teal" | "ink" {
  if (
    action.endsWith(".delete") ||
    action === "student.deactivate" ||
    action === "enrollment.remove"
  ) {
    return "accent";
  }
  if (
    action === "attempt.reopen" ||
    action === "attempt.extend" ||
    action === "attempt.force_submit" ||
    action === "question.key_correct" ||
    action === "question.void"
  ) {
    return "ink";
  }
  if (action.endsWith(".create") || action === "student.activate") {
    return "teal";
  }
  return "neutral";
}

function ActivityRow({ item }: { item: ActivityLogItem }) {
  const [expanded, setExpanded] = useState(false);
  const hasPayload = item.before !== null || item.after !== null;

  return (
    <div className="border-b border-line px-4 py-3.5 last:border-b-0 sm:px-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={getActionBadgeVariant(item.action)}>
              {item.action}
            </Badge>
            <span className="text-xs font-medium text-muted">
              {item.entity}
              {item.entityId ? ` · ${item.entityId.slice(0, 8)}…` : ""}
            </span>
          </div>
          <p className="text-xs text-muted">
            By <span className="font-medium text-ink">{item.actorName}</span> ·{" "}
            {item.createdAtLabel}
          </p>
        </div>

        {hasPayload && (
          <div className="shrink-0">
            <Button
              variant="secondary"
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
            >
              {expanded ? "Hide JSON" : "View details"}
            </Button>
          </div>
        )}
      </div>

      {expanded && hasPayload && (
        <div className="mt-3 grid gap-3 rounded-xl border border-line bg-bg p-3 sm:grid-cols-2">
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">
              Before
            </p>
            <pre className="max-h-48 overflow-auto rounded-lg border border-line bg-white p-2.5 text-xs text-ink">
              {item.before !== null
                ? JSON.stringify(item.before, null, 2)
                : "null"}
            </pre>
          </div>
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">
              After
            </p>
            <pre className="max-h-48 overflow-auto rounded-lg border border-line bg-white p-2.5 text-xs text-ink">
              {item.after !== null
                ? JSON.stringify(item.after, null, 2)
                : "null"}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

export function ActivityLogView({
  items,
  totalCount,
  currentPage,
  pageSize,
  selectedAction,
  selectedDate,
}: {
  items: ActivityLogItem[];
  totalCount: number;
  currentPage: number;
  pageSize: number;
  selectedAction: string;
  selectedDate: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function updateFilters(nextAction: string, nextDate: string) {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("page");
    if (nextAction) {
      params.set("action", nextAction);
    } else {
      params.delete("action");
    }
    if (nextDate) {
      params.set("date", nextDate);
    } else {
      params.delete("date");
    }
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  const hasFilters = Boolean(selectedAction || selectedDate);

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label
              htmlFor="activity-action-filter"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted"
            >
              Action
            </label>
            <select
              id="activity-action-filter"
              value={selectedAction}
              onChange={(e) => updateFilters(e.target.value, selectedDate)}
              className="min-h-11 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
            >
              {KNOWN_ACTIONS.map((opt) => (
                <option key={opt.value || "all"} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:w-52">
            <label
              htmlFor="activity-date-filter"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted"
            >
              Date (Asia/Colombo)
            </label>
            <input
              id="activity-date-filter"
              type="date"
              value={selectedDate}
              onChange={(e) => updateFilters(selectedAction, e.target.value)}
              className="min-h-11 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
          </div>

          {hasFilters && (
            <Button
              variant="secondary"
              type="button"
              onClick={() => updateFilters("", "")}
            >
              Clear filters
            </Button>
          )}
        </div>
      </Card>

      {items.length === 0 ? (
        <EmptyState
          title="No activity recorded"
          description={
            hasFilters
              ? "No audit events match the selected action or date."
              : "Sensitive admin changes will appear here once performed."
          }
        />
      ) : (
        <Card className="overflow-hidden p-0">
          <div>
            {items.map((item) => (
              <ActivityRow key={item.id} item={item} />
            ))}
          </div>
          <Pagination
            currentPage={currentPage}
            totalItems={totalCount}
            pageSize={pageSize}
            itemLabel="events"
          />
        </Card>
      )}
    </div>
  );
}
