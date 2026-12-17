"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  Badge,
  Button,
  Card,
  useToast,
  type BadgeVariant,
} from "@/components/ui";
import {
  deleteExamAction,
  setExamPublishedAction,
} from "@/lib/admin/exams-actions";

export interface AdminExamListItem {
  id: string;
  title: string;
  className: string;
  academicYear: number;
  opensLabel: string;
  closesLabel: string;
  durationMinutes: number;
  isPublished: boolean;
  statusLabel: "Draft" | "Scheduled" | "Open now" | "Closed";
  statusBadgeVariant: BadgeVariant;
  questionCount: number;
  marksPerQuestionLabel: string;
  attemptCount: number;
  canUnpublish: boolean;
  canDelete: boolean;
}

export function ExamListRowCard({ exam }: { exam: AdminExamListItem }) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [actionType, setActionType] = useState<"publish" | "delete" | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isPending, startTransition] = useTransition();
  const { showToast } = useToast();

  async function handleCopyLink() {
    const url = `${window.location.origin}/exams/start/${exam.id}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      showToast("Exam link copied to clipboard.", "success");
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      showToast("Could not copy link.", "error");
    }
  }

  function handleTogglePublish() {
    setError(null);
    setActionType("publish");

    startTransition(async () => {
      const result = await setExamPublishedAction(exam.id, !exam.isPublished);
      if (!result.ok) {
        setError(result.error);
      }
      setActionType(null);
    });
  }

  function handleDelete() {
    setError(null);
    setActionType("delete");

    startTransition(async () => {
      const result = await deleteExamAction(exam.id);
      if (!result.ok) {
        setError(result.error);
        setConfirmDelete(false);
      }
      setActionType(null);
    });
  }

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={exam.statusBadgeVariant}>{exam.statusLabel}</Badge>
            <Badge variant="neutral">
              {exam.className} ({exam.academicYear})
            </Badge>
          </div>

          <Link
            href={`/admin/exams/${exam.id}`}
            className="mt-2 inline-block font-display text-lg font-semibold text-ink hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {exam.title}
          </Link>

          <p className="mt-1 text-sm text-muted">
            Opens {exam.opensLabel} · Closes {exam.closesLabel} ·{" "}
            {exam.durationMinutes} min
          </p>

          <p className="mt-1 text-xs font-medium text-muted">
            {exam.questionCount}{" "}
            {exam.questionCount === 1 ? "question" : "questions"}
            {exam.questionCount > 0
              ? ` (${exam.marksPerQuestionLabel} marks each)`
              : ""}{" "}
            · {exam.attemptCount}{" "}
            {exam.attemptCount === 1 ? "attempt" : "attempts"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/admin/exams/${exam.id}`}
            className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-line bg-white px-3.5 py-2 text-sm font-medium text-ink transition-colors hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Manage questions
          </Link>

          <Button
            type="button"
            variant="secondary"
            disabled={isPending}
            onClick={() => void handleCopyLink()}
          >
            {copiedLink ? "Copied link" : "Copy link"}
          </Button>

          <Button
            variant={exam.isPublished ? "secondary" : "primary"}
            isLoading={isPending && actionType === "publish"}
            disabled={
              isPending || (exam.isPublished && !exam.canUnpublish)
            }
            onClick={handleTogglePublish}
          >
            {exam.isPublished ? "Unpublish" : "Publish"}
          </Button>

          {exam.canDelete ? (
            confirmDelete ? (
              <>
                <Button
                  variant="primary"
                  isLoading={isPending && actionType === "delete"}
                  disabled={isPending}
                  onClick={handleDelete}
                >
                  Confirm delete
                </Button>
                <Button
                  variant="secondary"
                  disabled={isPending}
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </Button>
              </>
            ) : (
              <Button
                variant="secondary"
                disabled={isPending}
                onClick={() => {
                  setError(null);
                  setConfirmDelete(true);
                }}
              >
                Delete
              </Button>
            )
          ) : null}
        </div>
      </div>

      {error ? (
        <p role="alert" className="text-sm font-medium text-accent">
          {error}
        </p>
      ) : null}
    </Card>
  );
}
