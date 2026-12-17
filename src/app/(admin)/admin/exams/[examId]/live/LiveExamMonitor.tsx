"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge, Button, Card, EmptyState } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import {
  extendAttemptAction,
  forceSubmitAttemptAction,
} from "@/lib/admin/exams-actions";
import type { LiveExamProgressRow } from "@/lib/admin/exams-queries";
import { createClient } from "@/lib/supabase/client";
import { formatColomboDateTime } from "@/lib/utils/datetime";

interface RpcProgressRow {
  student_id: string;
  full_name: string;
  student_code: string | null;
  attempt_id: string | null;
  status: "not_started" | "in_progress" | "submitted";
  answered_count: number;
  total_questions: number;
  deadline_at: string | null;
  submitted_at: string | null;
  violation_count: number;
  last_activity_at: string | null;
}

function mapRpcRow(row: RpcProgressRow): LiveExamProgressRow {
  return {
    studentId: row.student_id,
    fullName: row.full_name,
    studentCode: row.student_code ?? "—",
    attemptId: row.attempt_id,
    status: row.status,
    answeredCount: row.answered_count,
    totalQuestions: row.total_questions,
    deadlineAtIso: row.deadline_at,
    submittedAtIso: row.submitted_at,
    submittedAtLabel: row.submitted_at
      ? formatColomboDateTime(row.submitted_at)
      : null,
    violationCount: row.violation_count,
    lastActivityAtIso: row.last_activity_at,
    lastActivityLabel: row.last_activity_at
      ? formatColomboDateTime(row.last_activity_at)
      : "—",
  };
}

function formatTimeLeft(deadlineIso: string | null, nowMs: number): string {
  if (!deadlineIso) return "—";
  const remainingMs = new Date(deadlineIso).getTime() - nowMs;
  if (!Number.isFinite(remainingMs)) return "—";
  if (remainingMs <= 0) return "Expired";

  const totalSeconds = Math.ceil(remainingMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function LiveExamMonitor({
  examId,
  initialRows,
  initialServerNowMs,
}: {
  examId: string;
  initialRows: LiveExamProgressRow[];
  initialServerNowMs: number;
}) {
  const { showToast } = useToast();
  const [rows, setRows] = useState<LiveExamProgressRow[]>(initialRows);
  const [connectionState, setConnectionState] = useState<
    "live" | "reconnecting"
  >("reconnecting");
  const [nowMs, setNowMs] = useState<number>(initialServerNowMs);
  const serverOffsetRef = useRef<number>(0);

  const [extendMinutesByAttempt, setExtendMinutesByAttempt] = useState<
    Record<string, string>
  >({});
  const [busyAttemptId, setBusyAttemptId] = useState<string | null>(null);
  const [confirmForceSubmitId, setConfirmForceSubmitId] = useState<
    string | null
  >(null);

  const refreshProgress = useCallback(async () => {
    const supabase = createClient();
    const { data, error } = await supabase.rpc("admin_exam_progress", {
      p_exam_id: examId,
    });

    if (!error && Array.isArray(data)) {
      setRows((data as RpcProgressRow[]).map(mapRpcRow));
    }
  }, [examId]);

  // 1-second timer tick for live countdowns
  useEffect(() => {
    serverOffsetRef.current = initialServerNowMs - Date.now();
    const interval = window.setInterval(() => {
      setNowMs(Date.now() + serverOffsetRef.current);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [initialServerNowMs]);

  // 15-second fallback poll + Realtime subscription on public.attempts
  useEffect(() => {
    const supabase = createClient();
    let disposed = false;
    let reconnectTimer: number | null = null;
    let activeChannel = subscribeChannel();

    function subscribeChannel() {
      const channel = supabase
        .channel(`admin-exam-live-${examId}-${Date.now()}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "attempts",
            filter: `exam_id=eq.${examId}`,
          },
          () => {
            void refreshProgress();
          }
        )
        .subscribe((status) => {
          if (disposed) return;

          if (status === "SUBSCRIBED") {
            setConnectionState("live");
            void refreshProgress();
          } else if (
            status === "CHANNEL_ERROR" ||
            status === "TIMED_OUT" ||
            status === "CLOSED"
          ) {
            setConnectionState("reconnecting");
            if (reconnectTimer === null) {
              reconnectTimer = window.setTimeout(() => {
                reconnectTimer = null;
                if (disposed) return;
                void supabase.removeChannel(channel);
                activeChannel = subscribeChannel();
              }, 3000);
            }
          }
        });

      return channel;
    }

    const pollInterval = window.setInterval(() => {
      void refreshProgress();
    }, 15_000);

    return () => {
      disposed = true;
      window.clearInterval(pollInterval);
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      void supabase.removeChannel(activeChannel);
    };
  }, [examId, refreshProgress]);

  const counts = useMemo(() => {
    let inProgress = 0;
    let submitted = 0;
    let notStarted = 0;
    for (const row of rows) {
      if (row.status === "in_progress") inProgress += 1;
      else if (row.status === "submitted") submitted += 1;
      else notStarted += 1;
    }
    return { inProgress, submitted, notStarted };
  }, [rows]);

  async function handleExtend(attemptId: string) {
    const raw = extendMinutesByAttempt[attemptId] ?? "10";
    const minutes = Number(raw);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180) {
      showToast("Enter whole minutes between 1 and 180.", "error");
      return;
    }

    setBusyAttemptId(attemptId);
    const res = await extendAttemptAction(examId, attemptId, minutes);
    setBusyAttemptId(null);

    if (!res.ok) {
      showToast(res.error ?? "Could not extend attempt.", "error");
      return;
    }

    showToast(res.message ?? "Time extended.", "success");
    await refreshProgress();
  }

  async function handleForceSubmit(attemptId: string) {
    setBusyAttemptId(attemptId);
    const res = await forceSubmitAttemptAction(examId, attemptId);
    setBusyAttemptId(null);
    setConfirmForceSubmitId(null);

    if (!res.ok) {
      showToast(res.error ?? "Could not force-submit attempt.", "error");
      return;
    }

    showToast(res.message ?? "Attempt submitted.", "success");
    await refreshProgress();
  }

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant={connectionState === "live" ? "teal" : "accent"}
              aria-live="polite"
            >
              {connectionState === "live" ? "Live" : "Reconnecting"}
            </Badge>
            <span className="text-xs text-muted">
              Realtime attempts stream + 15s progress sync
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-sm">
            <span>
              <strong className="font-heading text-ink">
                {counts.inProgress}
              </strong>{" "}
              <span className="text-muted">in progress</span>
            </span>
            <span>
              <strong className="font-heading text-teal">
                {counts.submitted}
              </strong>{" "}
              <span className="text-muted">submitted</span>
            </span>
            <span>
              <strong className="font-heading text-muted">
                {counts.notStarted}
              </strong>{" "}
              <span className="text-muted">not started</span>
            </span>
          </div>
        </div>
      </Card>

      {rows.length === 0 ? (
        <EmptyState
          title="No students enrolled"
          description="Enroll students in this class to monitor their exam progress here."
        />
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-bg text-xs font-semibold uppercase tracking-wide text-muted">
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Time left</th>
                  <th className="px-4 py-3">Violations</th>
                  <th className="px-4 py-3">Last activity</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const isBusy =
                    row.attemptId !== null && busyAttemptId === row.attemptId;
                  const isConfirmingForce =
                    row.attemptId !== null &&
                    confirmForceSubmitId === row.attemptId;

                  return (
                    <tr
                      key={row.studentId}
                      className="border-b border-line last:border-b-0"
                    >
                      <td className="px-4 py-3">
                        <div className="font-medium text-ink">
                          {row.fullName}
                        </div>
                        <div className="text-xs text-muted">
                          {row.studentCode}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        {row.status === "not_started" && (
                          <Badge variant="neutral">Not started</Badge>
                        )}
                        {row.status === "in_progress" && (
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="accent">In progress</Badge>
                            <span className="text-xs font-medium text-ink">
                              answered {row.answeredCount} of{" "}
                              {row.totalQuestions}
                            </span>
                          </div>
                        )}
                        {row.status === "submitted" && (
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="teal">Submitted</Badge>
                            <span className="text-xs text-muted">
                              {row.answeredCount} / {row.totalQuestions}
                            </span>
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 font-mono text-xs text-ink">
                        {row.status === "in_progress"
                          ? formatTimeLeft(row.deadlineAtIso, nowMs)
                          : "—"}
                      </td>

                      <td className="px-4 py-3">
                        {row.violationCount > 0 ? (
                          <Badge variant="accent">{row.violationCount}</Badge>
                        ) : (
                          <span className="text-muted">0</span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-xs text-muted">
                        {row.lastActivityLabel}
                      </td>

                      <td className="px-4 py-3 text-right">
                        {row.status === "in_progress" && row.attemptId ? (
                          <div className="inline-flex flex-wrap items-center justify-end gap-2">
                            <label
                              htmlFor={`extend-${row.attemptId}`}
                              className="sr-only"
                            >
                              Extra minutes for {row.fullName}
                            </label>
                            <input
                              id={`extend-${row.attemptId}`}
                              type="number"
                              min={1}
                              max={180}
                              value={
                                extendMinutesByAttempt[row.attemptId] ?? "10"
                              }
                              onChange={(e) =>
                                setExtendMinutesByAttempt((prev) => ({
                                  ...prev,
                                  [row.attemptId!]: e.target.value,
                                }))
                              }
                              disabled={isBusy}
                              className="min-h-11 w-16 rounded-xl border border-line bg-white px-2 text-center text-sm text-ink focus:border-accent focus:outline-none"
                            />
                            <Button
                              variant="secondary"
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleExtend(row.attemptId!)}
                            >
                              Extend time
                            </Button>

                            {isConfirmingForce ? (
                              <>
                                <Button
                                  variant="primary"
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleForceSubmit(row.attemptId!)
                                  }
                                >
                                  Confirm submit
                                </Button>
                                <Button
                                  variant="secondary"
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmForceSubmitId(null)}
                                >
                                  Cancel
                                </Button>
                              </>
                            ) : (
                              <Button
                                variant="secondary"
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  setConfirmForceSubmitId(row.attemptId)
                                }
                              >
                                Force submit
                              </Button>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-muted">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
