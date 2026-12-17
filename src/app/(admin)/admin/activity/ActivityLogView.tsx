"use client";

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
  { value: "attempt.reopen", label: "Exam attempt reopened" },
  { value: "attempt.extend", label: "Exam time extended" },
  { value: "attempt.force_submit", label: "Exam submitted by teacher" },
  { value: "question.key_correct", label: "Answer key corrected" },
  { value: "question.void", label: "Question voided" },
  { value: "paper_exam.create", label: "Paper exam created" },
  { value: "paper_exam.update", label: "Paper exam updated" },
  { value: "paper_exam.delete", label: "Paper exam deleted" },
  { value: "exam.delete", label: "Online exam deleted" },
  { value: "class.archive", label: "Class archived" },
  { value: "class.unarchive", label: "Class restored" },
  { value: "class.delete", label: "Class deleted" },
  { value: "class.rollover", label: "Year rollover completed" },
  { value: "enrollment.add", label: "Student enrolled" },
  { value: "enrollment.bulk_add", label: "Students enrolled in bulk" },
  { value: "enrollment.remove", label: "Student removed from class" },
  { value: "note.delete", label: "Note deleted" },
  { value: "student.activate", label: "Student account activated" },
  { value: "student.deactivate", label: "Student account deactivated" },
  { value: "student.password_reset", label: "Student password reset" },
];

const ACTION_LABEL_MAP: Record<string, string> = Object.fromEntries(
  KNOWN_ACTIONS.filter((a) => a.value !== "").map((a) => [a.value, a.label])
);

const ENTITY_LABEL_MAP: Record<string, string> = {
  attempt: "Online exam attempt",
  attempts: "Online exam attempt",
  question: "Exam question",
  questions: "Exam question",
  paper_exam: "Paper exam",
  paper_exams: "Paper exam",
  exam: "Online exam",
  exams: "Online exam",
  class: "Class",
  classes: "Class",
  enrollment: "Class enrollment",
  enrollments: "Class enrollment",
  note: "Class note",
  notes: "Class note",
  profile: "Student account",
  profiles: "Student account",
  student: "Student account",
  students: "Student account",
};

function humanizeToken(raw: string): string {
  const cleaned = raw.replace(/[._]+/g, " ").trim();
  if (!cleaned) return "Update";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function getActionLabel(action: string): string {
  return ACTION_LABEL_MAP[action] ?? humanizeToken(action);
}

function getEntityLabel(entity: string): string {
  return ENTITY_LABEL_MAP[entity] ?? humanizeToken(entity);
}

function extractSubjectName(payload: unknown): string | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return null;
  }
  const record = payload as Record<string, unknown>;
  for (const key of ["title", "full_name", "name", "student_code"]) {
    const val = record[key];
    if (typeof val === "string" && val.trim().length > 0) {
      return val.trim();
    }
  }
  return null;
}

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
  const subjectName =
    extractSubjectName(item.after) ?? extractSubjectName(item.before);

  return (
    <div className="border-b border-line px-4 py-3.5 last:border-b-0 sm:px-6">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={getActionBadgeVariant(item.action)}>
            {getActionLabel(item.action)}
          </Badge>
          <span className="text-xs font-medium text-muted">
            {getEntityLabel(item.entity)}
            {subjectName ? ` · ${subjectName}` : ""}
          </span>
        </div>
        <p className="text-xs text-muted">
          By <span className="font-medium text-ink">{item.actorName}</span> ·{" "}
          {item.createdAtLabel}
        </p>
      </div>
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
              ? "No activity records match the selected action or date."
              : "Important changes made by teachers and staff will appear here."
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
            itemLabel="entries"
          />
        </Card>
      )}
    </div>
  );
}
