"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { saveAnswer } from "@/lib/exams/client-rpc";
import type { McqOption } from "@/lib/exams/status";
import {
  clearPendingStorage,
  computeRetryBackoffMs,
  readPendingFromStorage,
  reconcileSaveAck,
  writePendingToStorage,
  type PendingSaveEntry,
} from "./autosave-queue-helpers";

export interface UseAutosaveQueueOptions {
  attemptId: string;
  onAttemptClosed: () => void;
  onRestorePending?: (restored: Record<string, McqOption>) => void;
}

export function useAutosaveQueue({
  attemptId,
  onAttemptClosed,
  onRestorePending,
}: UseAutosaveQueueOptions) {
  const [unsavedCount, setUnsavedCount] = useState(0);
  const [hasRetryWarning, setHasRetryWarning] = useState(false);
  const [sessionBlockedMessage, setSessionBlockedMessage] = useState<
    string | null
  >(null);

  const seqCounterRef = useRef(0);
  const pendingMapRef = useRef<Map<string, PendingSaveEntry>>(new Map());
  const inFlightSetRef = useRef<Set<string>>(new Set());
  const retryTimersRef = useRef<Map<string, number>>(new Map());
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const finalizedRef = useRef(false);
  const blockedRef = useRef(false);
  const onAttemptClosedRef = useRef(onAttemptClosed);
  const onRestorePendingRef = useRef(onRestorePending);

  useEffect(() => {
    onAttemptClosedRef.current = onAttemptClosed;
  }, [onAttemptClosed]);

  useEffect(() => {
    onRestorePendingRef.current = onRestorePending;
  }, [onRestorePending]);

  const clearAllTimers = useCallback(() => {
    for (const timerId of retryTimersRef.current.values()) {
      window.clearTimeout(timerId);
    }
    retryTimersRef.current.clear();
  }, []);

  const syncQueueState = useCallback(() => {
    const entries = Array.from(pendingMapRef.current.values());
    setUnsavedCount(entries.length);
    setHasRetryWarning(
      !blockedRef.current && entries.some((item) => item.failedAttempts > 0)
    );
    writePendingToStorage(attemptId, pendingMapRef.current);
  }, [attemptId]);

  const flushQuestion = useCallback(
    async function runFlush(questionId: string): Promise<void> {
      if (finalizedRef.current || blockedRef.current) return;
      if (inFlightSetRef.current.has(questionId)) return;

      const entry = pendingMapRef.current.get(questionId);
      if (!entry) return;

      const existingTimer = retryTimersRef.current.get(questionId);
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
        retryTimersRef.current.delete(questionId);
      }

      inFlightSetRef.current.add(questionId);
      const sentSeq = entry.seq;
      const sentOption = entry.option;
      const controller = new AbortController();
      abortControllersRef.current.set(questionId, controller);

      try {
        const result = await saveAnswer(
          attemptId,
          questionId,
          sentOption,
          controller.signal
        );

        inFlightSetRef.current.delete(questionId);
        abortControllersRef.current.delete(questionId);

        if (finalizedRef.current || blockedRef.current) return;

        if (result.ok) {
          const latest = pendingMapRef.current.get(questionId);
          const action = reconcileSaveAck(latest, sentSeq);
          if (action === "delete") {
            pendingMapRef.current.delete(questionId);
            syncQueueState();
          } else if (action === "requeue") {
            syncQueueState();
            void runFlush(questionId);
          }
          return;
        }

        if (
          result.code === "ATTEMPT_SUBMITTED" ||
          result.code === "ATTEMPT_EXPIRED"
        ) {
          finalizedRef.current = true;
          clearAllTimers();
          pendingMapRef.current.clear();
          clearPendingStorage(attemptId);
          setUnsavedCount(0);
          setHasRetryWarning(false);
          onAttemptClosedRef.current();
          return;
        }

        if (
          result.code === "NOT_ACTIVE_STUDENT" ||
          result.code === "ATTEMPT_NOT_FOUND"
        ) {
          blockedRef.current = true;
          clearAllTimers();
          setHasRetryWarning(false);
          setSessionBlockedMessage(
            "Your session can no longer save answers. Contact your teacher."
          );
          return;
        }

        // Transient or network failure: keep answer in memory + localStorage and retry with backoff
        const current = pendingMapRef.current.get(questionId);
        if (current) {
          const nextFailures = current.failedAttempts + 1;
          pendingMapRef.current.set(questionId, {
            ...current,
            failedAttempts: nextFailures,
          });
          syncQueueState();

          const backoffMs = computeRetryBackoffMs(nextFailures);
          const timerId = window.setTimeout(() => {
            retryTimersRef.current.delete(questionId);
            void runFlush(questionId);
          }, backoffMs);
          retryTimersRef.current.set(questionId, timerId);
        }
      } catch {
        inFlightSetRef.current.delete(questionId);
        abortControllersRef.current.delete(questionId);

        if (finalizedRef.current || blockedRef.current) return;

        const current = pendingMapRef.current.get(questionId);
        if (current) {
          const nextFailures = current.failedAttempts + 1;
          pendingMapRef.current.set(questionId, {
            ...current,
            failedAttempts: nextFailures,
          });
          syncQueueState();

          const backoffMs = computeRetryBackoffMs(nextFailures);
          const timerId = window.setTimeout(() => {
            retryTimersRef.current.delete(questionId);
            void runFlush(questionId);
          }, backoffMs);
          retryTimersRef.current.set(questionId, timerId);
        }
      }
    },
    [attemptId, clearAllTimers, syncQueueState]
  );

  const flushAllPending = useCallback(() => {
    if (finalizedRef.current || blockedRef.current) return;
    clearAllTimers();
    for (const questionId of pendingMapRef.current.keys()) {
      void flushQuestion(questionId);
    }
  }, [clearAllTimers, flushQuestion]);

  const enqueueAnswer = useCallback(
    (questionId: string, option: McqOption) => {
      if (finalizedRef.current || blockedRef.current) return;

      seqCounterRef.current += 1;
      pendingMapRef.current.set(questionId, {
        option,
        seq: seqCounterRef.current,
        failedAttempts: 0,
      });
      syncQueueState();
      void flushQuestion(questionId);
    },
    [flushQuestion, syncQueueState]
  );

  const markFinalizedAndClear = useCallback(() => {
    finalizedRef.current = true;
    clearAllTimers();
    for (const controller of abortControllersRef.current.values()) {
      controller.abort();
    }
    abortControllersRef.current.clear();
    pendingMapRef.current.clear();
    clearPendingStorage(attemptId);
    setUnsavedCount(0);
    setHasRetryWarning(false);
  }, [attemptId, clearAllTimers]);

  const hasPendingSaves = useCallback(() => pendingMapRef.current.size > 0, []);

  // Restore any unsaved answers from localStorage on mount and flush them
  useEffect(() => {
    const restored = readPendingFromStorage(attemptId);
    const entries = Object.entries(restored);
    if (entries.length === 0) return;

    let maxSeq = seqCounterRef.current;
    const restoredOptions: Record<string, McqOption> = {};

    for (const [questionId, item] of entries) {
      maxSeq = Math.max(maxSeq, item.seq);
      pendingMapRef.current.set(questionId, {
        option: item.option,
        seq: item.seq,
        failedAttempts: 0,
      });
      restoredOptions[questionId] = item.option;
    }

    seqCounterRef.current = maxSeq;
    onRestorePendingRef.current?.(restoredOptions);
    // Schedule state sync & flush on next microtask to satisfy react-hooks/set-state-in-effect
    queueMicrotask(() => {
      if (!finalizedRef.current && !blockedRef.current) {
        syncQueueState();
        flushAllPending();
      }
    });
  }, [attemptId, flushAllPending, syncQueueState]);

  // Flush unsaved answers automatically when network connectivity returns
  useEffect(() => {
    function handleOnline() {
      flushAllPending();
    }

    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [flushAllPending]);

  // Clean up timers and abort controllers on unmount
  useEffect(() => {
    const controllers = abortControllersRef.current;
    return () => {
      clearAllTimers();
      for (const controller of controllers.values()) {
        controller.abort();
      }
      controllers.clear();
    };
  }, [clearAllTimers]);

  // Warn before closing tab/window while unsaved answers exist
  useEffect(() => {
    if (unsavedCount === 0 || finalizedRef.current) return;

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      if (pendingMapRef.current.size > 0 && !finalizedRef.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    }

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [unsavedCount]);

  return {
    unsavedCount,
    hasRetryWarning,
    sessionBlockedMessage,
    enqueueAnswer,
    flushAllPending,
    hasPendingSaves,
    markFinalizedAndClear,
  };
}
