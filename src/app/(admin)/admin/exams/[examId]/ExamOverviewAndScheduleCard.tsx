"use client";

import { useId, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Badge,
  Button,
  Card,
  Input,
  useToast,
  type BadgeVariant,
} from "@/components/ui";
import {
  deleteExamAction,
  setExamPublishedAction,
  updateExamAction,
} from "@/lib/admin/exams-actions";
import type { ExamLockState } from "@/lib/exams/status";
import type { ExamClassOption } from "../CreateExamCard";

export interface ExamOverviewAndScheduleProps {
  examId: string;
  initialClassId: string;
  initialTitle: string;
  initialOpensLocal: string;
  initialClosesLocal: string;
  initialDurationMinutes: number;
  isPublished: boolean;
  statusLabel: "Draft" | "Scheduled" | "Open now" | "Closed";
  statusBadgeVariant: BadgeVariant;
  questionCount: number;
  marksPerQuestionLabel: string;
  attemptCount: number;
  lockState: ExamLockState;
  classes: ExamClassOption[];
}

const emptySubscribe = () => () => {};

export function ExamOverviewAndScheduleCard({
  examId,
  initialClassId,
  initialTitle,
  initialOpensLocal,
  initialClosesLocal,
  initialDurationMinutes,
  isPublished,
  statusLabel,
  statusBadgeVariant,
  questionCount,
  marksPerQuestionLabel,
  attemptCount,
  lockState,
  classes,
}: ExamOverviewAndScheduleProps) {
  const router = useRouter();
  const classSelectId = useId();
  const shareInputId = useId();
  const { showToast } = useToast();
  const origin = useSyncExternalStore(
    emptySubscribe,
    () => window.location.origin,
    () => "",
  );
  const shareUrl = `${origin}/exams/start/${examId}`;
  const [copiedLink, setCopiedLink] = useState(false);
  const [classId, setClassId] = useState(initialClassId);
  const [title, setTitle] = useState(initialTitle);
  const [opensAt, setOpensAt] = useState(initialOpensLocal);
  const [closesAt, setClosesAt] = useState(initialClosesLocal);
  const [duration, setDuration] = useState(String(initialDurationMinutes));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pendingKind, setPendingKind] = useState<
    "save" | "publish" | "delete" | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  async function handleCopyShareLink() {
    const fullUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}/exams/start/${examId}`
        : shareUrl;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedLink(true);
      showToast("Exam link copied to clipboard.", "success");
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      showToast("Could not copy link. Select and copy manually.", "error");
    }
  }

  function handleSaveSchedule(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    setPendingKind("save");

    startTransition(async () => {
      const result = await updateExamAction(examId, {
        classId,
        title,
        opensAtColombo: opensAt,
        closesAtColombo: closesAt,
        durationMinutes: Number(duration.trim()),
      });

      if (!result.ok) {
        setError(result.error);
      } else {
        setMessage(result.message ?? "Saved.");
      }
      setPendingKind(null);
    });
  }

  function handleTogglePublish() {
    setError(null);
    setMessage(null);
    setPendingKind("publish");

    startTransition(async () => {
      const result = await setExamPublishedAction(examId, !isPublished);
      if (!result.ok) {
        setError(result.error);
      } else {
        setMessage(result.message ?? null);
      }
      setPendingKind(null);
    });
  }

  function handleDelete() {
    setError(null);
    setMessage(null);
    setPendingKind("delete");

    startTransition(async () => {
      const result = await deleteExamAction(examId);
      if (!result.ok) {
        setError(result.error);
        setConfirmDelete(false);
        setPendingKind(null);
        return;
      }
      router.push("/admin/exams");
    });
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Metrics & Publish Controls */}
      <Card className="flex flex-col gap-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-[10px] border border-line bg-bg p-3.5">
            <p className="text-xs font-medium text-muted">Total questions</p>
            <p className="mt-1 font-display text-2xl font-bold text-ink">
              {questionCount}
            </p>
          </div>

          <div className="rounded-[10px] border border-line bg-bg p-3.5">
            <p className="text-xs font-medium text-muted">Marks per question</p>
            <p className="mt-1 font-display text-2xl font-bold text-ink">
              {marksPerQuestionLabel}
            </p>
          </div>

          <div className="rounded-[10px] border border-line bg-bg p-3.5">
            <p className="text-xs font-medium text-muted">Duration</p>
            <p className="mt-1 font-display text-2xl font-bold text-ink">
              {initialDurationMinutes} min
            </p>
          </div>

          <div className="rounded-[10px] border border-line bg-bg p-3.5">
            <p className="text-xs font-medium text-muted">Attempts</p>
            <p className="mt-1 font-display text-2xl font-bold text-ink">
              {attemptCount}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={statusBadgeVariant}>{statusLabel}</Badge>
            <span className="text-sm text-muted">
              {isPublished
                ? lockState.unpublishLockReason ??
                  "Visible to students enrolled in this class."
                : "Hidden from students until you publish."}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={isPublished ? "secondary" : "primary"}
              isLoading={isPending && pendingKind === "publish"}
              disabled={isPending || (isPublished && !lockState.canUnpublish)}
              onClick={handleTogglePublish}
            >
              {isPublished ? "Unpublish exam" : "Publish exam"}
            </Button>

            {lockState.canDelete ? (
              confirmDelete ? (
                <>
                  <Button
                    variant="primary"
                    isLoading={isPending && pendingKind === "delete"}
                    disabled={isPending}
                    onClick={handleDelete}
                  >
                    Confirm delete draft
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
                    setMessage(null);
                    setConfirmDelete(true);
                  }}
                >
                  Delete draft
                </Button>
              )
            ) : null}
          </div>
        </div>

        {/* Shareable Student Exam Link */}
        <div className="border-t border-line pt-4">
          <label
            htmlFor={shareInputId}
            className="block text-sm font-medium text-ink"
          >
            Student exam link
          </label>
          <p className="mt-0.5 text-xs text-muted">
            Share this link with enrolled students. They will sign in with their
            Student ID and password and go straight to this exam.
            {!isPublished ? " (Publish the exam first so students can open it.)" : ""}
          </p>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              id={shareInputId}
              type="text"
              readOnly
              value={shareUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="min-h-[44px] w-full rounded-[10px] border border-line bg-bg px-3.5 py-2 font-mono text-xs text-ink sm:text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
            />
            <Button
              type="button"
              variant="secondary"
              onClick={() => void handleCopyShareLink()}
              className="shrink-0"
            >
              {copiedLink ? "Copied link" : "Copy link"}
            </Button>
          </div>
        </div>
      </Card>

      {/* Schedule & Details Editor */}
      <Card>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-ink">
              Exam schedule &amp; settings
            </h2>
            <p className="mt-1 text-sm text-muted">
              Times are shown in Asia/Colombo and stored in UTC.
            </p>
          </div>
        </div>

        {lockState.scheduleLockReason ? (
          <div
            role="status"
            className="mt-4 rounded-[10px] border border-line bg-bg px-4 py-3 text-sm font-medium text-ink"
          >
            {lockState.scheduleLockReason}
          </div>
        ) : null}

        <form
          onSubmit={handleSaveSchedule}
          className="mt-4 grid gap-4 md:grid-cols-2"
          noValidate
        >
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={classSelectId}
              className="text-sm font-medium text-ink"
            >
              Class
            </label>
            <select
              id={classSelectId}
              value={classId}
              disabled={isPending || !lockState.canEditSchedule}
              onChange={(e) => setClassId(e.target.value)}
              className="min-h-[44px] w-full rounded-[10px] border border-line bg-white px-3.5 py-2.5 text-base text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 disabled:cursor-not-allowed disabled:bg-bg disabled:text-muted"
            >
              {classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name} ({cls.academic_year})
                </option>
              ))}
            </select>
          </div>

          <Input
            label="Exam title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={isPending || !lockState.canEditSchedule}
            required
          />

          <Input
            label="Opens at (Asia/Colombo)"
            type="datetime-local"
            value={opensAt}
            onChange={(e) => setOpensAt(e.target.value)}
            disabled={isPending || !lockState.canEditSchedule}
            required
          />

          <Input
            label="Closes at (Asia/Colombo)"
            type="datetime-local"
            value={closesAt}
            onChange={(e) => setClosesAt(e.target.value)}
            disabled={isPending || !lockState.canEditSchedule}
            required
          />

          <Input
            label="Duration (minutes)"
            type="number"
            min={1}
            max={600}
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
            disabled={isPending || !lockState.canEditSchedule}
            required
          />

          {lockState.canEditSchedule ? (
            <div className="flex items-end justify-end">
              <Button
                type="submit"
                variant="primary"
                isLoading={isPending && pendingKind === "save"}
                disabled={isPending}
              >
                Save schedule
              </Button>
            </div>
          ) : null}
        </form>

        {error ? (
          <p role="alert" className="mt-3 text-sm font-medium text-accent">
            {error}
          </p>
        ) : message ? (
          <p role="status" className="mt-3 text-sm font-medium text-teal">
            {message}
          </p>
        ) : null}
      </Card>
    </div>
  );
}
