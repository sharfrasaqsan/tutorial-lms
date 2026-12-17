"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, Spinner } from "@/components/ui";
import {
  buildShuffledOptions,
  type ShuffledDisplayOption,
} from "@/lib/exams/option-shuffle";
import type { McqOption } from "@/lib/exams/status";
import {
  recordAttemptViolationAction,
  saveExamAnswerAction,
  submitExamAttemptAction,
} from "@/lib/student/exams-actions";
import type { LiveExamQuestionPayload } from "@/lib/student/exams-queries";
import { cn } from "@/lib/utils/cn";
import { LeaveExamDialog, SubmitExamDialog } from "./ExamDialogs";
import { QuestionNavigatorGrid } from "./QuestionNavigatorGrid";

export interface ExamRunnerProps {
  attemptId: string;
  examTitle: string;
  className: string;
  shuffleSeed: number;
  deadlineAtIso: string;
  serverNowMs: number;
  initialViolationCount: number;
  questions: LiveExamQuestionPayload[];
}

interface PendingSaveEntry {
  option: McqOption;
  seq: number;
  failedAttempts: number;
}

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;

  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");

  if (hours > 0) {
    return `${hours}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function ExamRunner({
  attemptId,
  examTitle,
  className,
  shuffleSeed,
  deadlineAtIso,
  serverNowMs,
  initialViolationCount,
  questions,
}: ExamRunnerProps) {
  const router = useRouter();
  const deadlineMs = useMemo(
    () => new Date(deadlineAtIso).getTime(),
    [deadlineAtIso]
  );

  const preparedQuestions = useMemo(
    () =>
      questions.map((q) => ({
        ...q,
        shuffledOptions: buildShuffledOptions(shuffleSeed, q.question_id, {
          option_a: q.option_a,
          option_b: q.option_b,
          option_c: q.option_c,
          option_d: q.option_d,
        }),
      })),
    [questions, shuffleSeed]
  );

  const questionIds = useMemo(
    () => preparedQuestions.map((q) => q.question_id),
    [preparedQuestions]
  );

  // Resume on first unanswered question (or Q1 if none/all answered)
  const [currentIndex, setCurrentIndex] = useState<number>(() => {
    const firstUnanswered = questions.findIndex(
      (q) => q.selected_option === null
    );
    return firstUnanswered >= 0 ? firstUnanswered : 0;
  });

  const [selectedByQuestion, setSelectedByQuestion] = useState<
    Record<string, McqOption | undefined>
  >(() => {
    const initial: Record<string, McqOption | undefined> = {};
    for (const q of questions) {
      if (q.selected_option) {
        initial[q.question_id] = q.selected_option;
      }
    }
    return initial;
  });

  const [remainingSeconds, setRemainingSeconds] = useState<number>(() =>
    Math.max(0, Math.ceil((deadlineMs - serverNowMs) / 1000))
  );

  const [unsavedCount, setUnsavedCount] = useState(0);
  const [hasRetryWarning, setHasRetryWarning] = useState(false);
  const [showSubmitDialog, setShowSubmitDialog] = useState(false);
  const [showLeaveDialog, setShowLeaveDialog] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isAutoSubmitting, setIsAutoSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [timerAnnouncement, setTimerAnnouncement] = useState("");
  const [violationCount, setViolationCount] = useState(initialViolationCount);
  const [lockdownWarning, setLockdownWarning] = useState<string | null>(null);
  const [isFullscreenBlocked, setIsFullscreenBlocked] = useState(false);
  const [isPrivacyCurtainActive, setIsPrivacyCurtainActive] = useState(false);

  const seqCounterRef = useRef(0);
  const pendingMapRef = useRef<Map<string, PendingSaveEntry>>(new Map());
  const inFlightSetRef = useRef<Set<string>>(new Set());
  const retryTimersRef = useRef<Map<string, number>>(new Map());
  const finalizedRef = useRef(false);
  const autoSubmitTriggeredRef = useRef(false);
  const announcedFiveMinRef = useRef(remainingSeconds <= 300);
  const announcedOneMinRef = useRef(remainingSeconds <= 60);
  const wasInFullscreenRef = useRef(false);
  const lastViolationAtRef = useRef(0);

  const syncQueueState = useCallback(() => {
    const entries = Array.from(pendingMapRef.current.values());
    setUnsavedCount(entries.length);
    setHasRetryWarning(entries.some((item) => item.failedAttempts > 0));
  }, []);

  const flushQuestion = useCallback(
    async function runFlush(questionId: string): Promise<void> {
      if (finalizedRef.current) return;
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

      try {
        const result = await saveExamAnswerAction(
          attemptId,
          questionId,
          sentOption
        );

        inFlightSetRef.current.delete(questionId);

        if (finalizedRef.current) return;

        if (result.ok) {
          const latest = pendingMapRef.current.get(questionId);
          if (latest && latest.seq === sentSeq) {
            pendingMapRef.current.delete(questionId);
            syncQueueState();
          } else if (latest && latest.seq > sentSeq) {
            syncQueueState();
            void runFlush(questionId);
          }
          return;
        }

        if (result.expiredOrSubmitted) {
          finalizedRef.current = true;
          pendingMapRef.current.clear();
          syncQueueState();
          await submitExamAttemptAction(attemptId);
          router.replace(`/exams/${attemptId}/result`);
          return;
        }

        // Transient or network failure: keep answer in memory and retry with backoff
        const current = pendingMapRef.current.get(questionId);
        if (current) {
          const nextFailures = current.failedAttempts + 1;
          pendingMapRef.current.set(questionId, {
            ...current,
            failedAttempts: nextFailures,
          });
          syncQueueState();

          const backoffMs = Math.min(8000, 1000 * 2 ** (nextFailures - 1));
          const timerId = window.setTimeout(() => {
            retryTimersRef.current.delete(questionId);
            void runFlush(questionId);
          }, backoffMs);
          retryTimersRef.current.set(questionId, timerId);
        }
      } catch {
        inFlightSetRef.current.delete(questionId);

        if (finalizedRef.current) return;

        const current = pendingMapRef.current.get(questionId);
        if (current) {
          const nextFailures = current.failedAttempts + 1;
          pendingMapRef.current.set(questionId, {
            ...current,
            failedAttempts: nextFailures,
          });
          syncQueueState();

          const backoffMs = Math.min(8000, 1000 * 2 ** (nextFailures - 1));
          const timerId = window.setTimeout(() => {
            retryTimersRef.current.delete(questionId);
            void runFlush(questionId);
          }, backoffMs);
          retryTimersRef.current.set(questionId, timerId);
        }
      }
    },
    [attemptId, router, syncQueueState]
  );

  const flushAllPending = useCallback(() => {
    for (const timerId of retryTimersRef.current.values()) {
      window.clearTimeout(timerId);
    }
    retryTimersRef.current.clear();

    for (const questionId of pendingMapRef.current.keys()) {
      void flushQuestion(questionId);
    }
  }, [flushQuestion]);

  const performFinalSubmit = useCallback(
    async (isAuto: boolean) => {
      if (finalizedRef.current) return;

      if (isAuto) {
        setIsAutoSubmitting(true);
      } else {
        setIsSubmitting(true);
      }
      setSubmitError(null);

      // Best-effort flush of any unsaved answers in memory (up to 3.5s) before grading
      if (pendingMapRef.current.size > 0) {
        flushAllPending();
        const waitStart = performance.now();
        while (
          pendingMapRef.current.size > 0 &&
          performance.now() - waitStart < 3500
        ) {
          await new Promise((resolve) => window.setTimeout(resolve, 150));
        }
      }

      const result = await submitExamAttemptAction(attemptId);
      if (!result.ok && !isAuto) {
        setSubmitError(
          result.error ?? "Unable to submit right now. Please try again."
        );
        setIsSubmitting(false);
        return;
      }

      finalizedRef.current = true;
      for (const timerId of retryTimersRef.current.values()) {
        window.clearTimeout(timerId);
      }
      retryTimersRef.current.clear();
      pendingMapRef.current.clear();
      delete document.documentElement.dataset.examActive;
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }

      router.replace(`/exams/${attemptId}/result`);
    },
    [attemptId, flushAllPending, router]
  );

  const triggerViolation = useCallback(
    (reason: string, warningText: string) => {
      if (finalizedRef.current) return;
      const now = Date.now();
      if (now - lastViolationAtRef.current < 1500) return;
      lastViolationAtRef.current = now;

      setLockdownWarning(warningText);
      setViolationCount((prev) => prev + 1);
      void recordAttemptViolationAction(attemptId, reason).then((res) => {
        if (res.ok && typeof res.violationCount === "number") {
          setViolationCount(res.violationCount);
        }
      });
    },
    [attemptId]
  );

  const enterFullscreen = useCallback(async () => {
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    try {
      if (typeof el.requestFullscreen === "function") {
        await el.requestFullscreen();
      } else if (typeof el.webkitRequestFullscreen === "function") {
        await el.webkitRequestFullscreen();
      }
      wasInFullscreenRef.current = true;
      setIsFullscreenBlocked(false);
      setIsPrivacyCurtainActive(false);
    } catch {
      // Browser blocked or unsupported (e.g. iOS Safari)
    }
  }, []);

  // Server-vs-device clock offset timer (immune to wrong device clock & backward tampering)
  useEffect(() => {
    const mountDeviceWallMs = Date.now();
    const mountPerfMs = performance.now();
    const clockOffsetMs = serverNowMs - mountDeviceWallMs;

    function tick() {
      const wallAdjustedServerMs = Date.now() + clockOffsetMs;
      const monotonicServerMs =
        serverNowMs + (performance.now() - mountPerfMs);
      const estimatedServerNowMs = Math.max(
        wallAdjustedServerMs,
        monotonicServerMs
      );

      const nextSeconds = Math.max(
        0,
        Math.ceil((deadlineMs - estimatedServerNowMs) / 1000)
      );
      setRemainingSeconds(nextSeconds);

      if (nextSeconds <= 300 && nextSeconds > 60 && !announcedFiveMinRef.current) {
        announcedFiveMinRef.current = true;
        setTimerAnnouncement("5 minutes remaining in the exam.");
      }

      if (nextSeconds <= 60 && nextSeconds > 0 && !announcedOneMinRef.current) {
        announcedOneMinRef.current = true;
        setTimerAnnouncement("1 minute remaining in the exam.");
      }

      if (nextSeconds <= 0 && !autoSubmitTriggeredRef.current) {
        autoSubmitTriggeredRef.current = true;
        void performFinalSubmit(true);
      }
    }

    tick();
    const intervalId = window.setInterval(tick, 250);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [deadlineMs, performFinalSubmit, serverNowMs]);

  // Flush unsaved answers automatically when network connectivity returns
  useEffect(() => {
    function handleOnline() {
      flushAllPending();
    }

    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [flushAllPending]);

  // Clean up any scheduled retry timers on unmount
  useEffect(() => {
    const timersMap = retryTimersRef.current;
    return () => {
      for (const timerId of timersMap.values()) {
        window.clearTimeout(timerId);
      }
      timersMap.clear();
    };
  }, []);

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

  // Intercept browser Back button so student never silently leaves the exam
  useEffect(() => {
    window.history.pushState({ examActiveGuard: true }, "", window.location.href);

    function handlePopState() {
      if (finalizedRef.current) return;
      window.history.pushState(
        { examActiveGuard: true },
        "",
        window.location.href
      );
      setShowLeaveDialog(true);
    }

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Strict exam lockdown: fullscreen, privacy curtain on blur/tab-switch,
  // anti-copy/paste/right-click, anti-print, and screenshot/devtools shortcut block.
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.examActive = "true";

    const docWithWebkit = document as Document & {
      webkitFullscreenElement?: Element | null;
    };
    const elemWithWebkit = root as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const supportsFullscreen =
      typeof elemWithWebkit.requestFullscreen === "function" ||
      typeof elemWithWebkit.webkitRequestFullscreen === "function";

    const getFullscreenElement = () =>
      document.fullscreenElement ?? docWithWebkit.webkitFullscreenElement ?? null;

    if (supportsFullscreen) {
      if (getFullscreenElement()) {
        wasInFullscreenRef.current = true;
      } else {
        setIsFullscreenBlocked(true);
      }
    }

    function handleFullscreenChange() {
      if (finalizedRef.current || !supportsFullscreen) return;
      const inFs = Boolean(getFullscreenElement());
      if (inFs) {
        wasInFullscreenRef.current = true;
        setIsFullscreenBlocked(false);
        return;
      }

      if (wasInFullscreenRef.current) {
        setIsFullscreenBlocked(true);
        triggerViolation(
          "fullscreen_exit",
          "Warning: Exiting fullscreen is not allowed and has been recorded."
        );
      }
    }

    function handleVisibilityChange() {
      if (finalizedRef.current) return;
      if (document.hidden) {
        setIsPrivacyCurtainActive(true);
        triggerViolation(
          "tab_switch",
          "Warning: Switching tabs or apps during an exam is recorded."
        );
      }
    }

    function handleWindowBlur() {
      if (finalizedRef.current) return;
      setIsPrivacyCurtainActive(true);
      triggerViolation(
        "window_blur",
        "Warning: Leaving the exam window or taking a screenshot is recorded."
      );
    }

    function handleWindowFocus() {
      if (!document.hidden) {
        setIsPrivacyCurtainActive(false);
      }
    }

    function preventClipboardOrMenu(event: Event) {
      event.preventDefault();
    }

    function handleLockdownKeys(event: KeyboardEvent) {
      const key = event.key.toLowerCase();
      const hasMod = event.ctrlKey || event.metaKey;

      const isScreenshotKey =
        event.key === "PrintScreen" ||
        (event.metaKey && event.shiftKey && (key === "s" || key === "3" || key === "4" || key === "5"));

      if (isScreenshotKey) {
        event.preventDefault();
        setIsPrivacyCurtainActive(true);
        try {
          void navigator.clipboard?.writeText?.("");
        } catch {
          // Ignore clipboard permission errors
        }
        triggerViolation(
          "screenshot_key",
          "Warning: Screenshot shortcuts are blocked and have been recorded."
        );
        return;
      }

      const isDevToolsShortcut =
        event.key === "F12" ||
        (hasMod && event.shiftKey && (key === "i" || key === "j" || key === "c"));

      const isBlockedClipboardOrPrint =
        hasMod &&
        (key === "c" ||
          key === "x" ||
          key === "v" ||
          key === "p" ||
          key === "s" ||
          key === "u" ||
          key === "a");

      if (isDevToolsShortcut || isBlockedClipboardOrPrint) {
        event.preventDefault();
        event.stopPropagation();
        if (isDevToolsShortcut) {
          triggerViolation(
            "devtools_shortcut",
            "Warning: Developer tools shortcuts are blocked during exams."
          );
        }
      }
    }

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleWindowBlur);
    window.addEventListener("focus", handleWindowFocus);
    document.addEventListener("copy", preventClipboardOrMenu);
    document.addEventListener("cut", preventClipboardOrMenu);
    document.addEventListener("paste", preventClipboardOrMenu);
    document.addEventListener("contextmenu", preventClipboardOrMenu);
    document.addEventListener("dragstart", preventClipboardOrMenu);
    window.addEventListener("keydown", handleLockdownKeys, { capture: true });
    window.addEventListener("keyup", handleLockdownKeys, { capture: true });

    return () => {
      delete root.dataset.examActive;
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener(
        "webkitfullscreenchange",
        handleFullscreenChange
      );
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleWindowBlur);
      window.removeEventListener("focus", handleWindowFocus);
      document.removeEventListener("copy", preventClipboardOrMenu);
      document.removeEventListener("cut", preventClipboardOrMenu);
      document.removeEventListener("paste", preventClipboardOrMenu);
      document.removeEventListener("contextmenu", preventClipboardOrMenu);
      document.removeEventListener("dragstart", preventClipboardOrMenu);
      window.removeEventListener("keydown", handleLockdownKeys, {
        capture: true,
      });
      window.removeEventListener("keyup", handleLockdownKeys, {
        capture: true,
      });
    };
  }, [triggerViolation]);

  function handleSelectOption(
    questionId: string,
    displayedOption: ShuffledDisplayOption
  ) {
    if (finalizedRef.current || isAutoSubmitting || isSubmitting) return;

    // ALWAYS save originalKey ('A'..'D' in DB), NEVER displayLetter
    const canonicalOriginalLetter = displayedOption.originalKey;

    setSelectedByQuestion((prev) => ({
      ...prev,
      [questionId]: canonicalOriginalLetter,
    }));

    seqCounterRef.current += 1;
    pendingMapRef.current.set(questionId, {
      option: canonicalOriginalLetter,
      seq: seqCounterRef.current,
      failedAttempts: 0,
    });
    syncQueueState();

    void flushQuestion(questionId);
  }

  const handleSelectOptionRef = useRef(handleSelectOption);
  useEffect(() => {
    handleSelectOptionRef.current = handleSelectOption;
  });

  // Optional keyboard-only shortcuts: 1-4 for options A-D, ArrowLeft/ArrowRight for navigation
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (showSubmitDialog || showLeaveDialog || isAutoSubmitting || isSubmitting) {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }

      const activeQ = preparedQuestions[currentIndex];
      if (!activeQ) return;

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        setCurrentIndex((idx) => Math.max(0, idx - 1));
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        setCurrentIndex((idx) =>
          Math.min(preparedQuestions.length - 1, idx + 1)
        );
      } else if (
        event.key === "1" ||
        event.key === "2" ||
        event.key === "3" ||
        event.key === "4"
      ) {
        const opt = activeQ.shuffledOptions[Number(event.key) - 1];
        if (opt) {
          handleSelectOptionRef.current(activeQ.question_id, opt);
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    currentIndex,
    isAutoSubmitting,
    isSubmitting,
    preparedQuestions,
    showLeaveDialog,
    showSubmitDialog,
  ]);

  const totalQuestions = preparedQuestions.length;
  const answeredCount = questionIds.filter((id) =>
    Boolean(selectedByQuestion[id])
  ).length;
  const unansweredCount = totalQuestions - answeredCount;
  const progressPercent =
    totalQuestions > 0 ? Math.round((answeredCount / totalQuestions) * 100) : 0;

  const currentQuestion = preparedQuestions[currentIndex];
  const selectedOriginalForCurrent = currentQuestion
    ? selectedByQuestion[currentQuestion.question_id]
    : undefined;
  const isLowTime = remainingSeconds <= 120;

  return (
    <div className="exam-lockdown flex min-h-dvh flex-col">
      <div role="status" aria-live="polite" className="sr-only">
        {timerAnnouncement}
      </div>

      {/* Top sticky exam header */}
      <header className="sticky top-0 z-30 border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-muted">
              {className} · Question {currentIndex + 1} of {totalQuestions}
            </p>
            <h1 className="truncate font-display text-base font-semibold text-ink sm:text-lg">
              {examTitle}
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <div
              role="timer"
              aria-live="off"
              aria-label="Time remaining"
              className={cn(
                "inline-flex min-h-[40px] items-center rounded-full px-3.5 py-1.5 font-display text-sm font-bold tabular-nums",
                isLowTime ? "bg-accent text-white" : "bg-ink text-white"
              )}
            >
              {formatCountdown(remainingSeconds)}
            </div>

            <Button
              variant="primary"
              disabled={isAutoSubmitting || isSubmitting}
              onClick={() => {
                setSubmitError(null);
                setShowSubmitDialog(true);
              }}
              className="hidden sm:inline-flex lg:hidden"
            >
              Submit exam
            </Button>

            <Button
              variant="secondary"
              disabled={isAutoSubmitting || isSubmitting}
              onClick={() => {
                setSubmitError(null);
                setShowSubmitDialog(true);
              }}
              className="px-3 sm:hidden"
            >
              Submit
            </Button>
          </div>
        </div>

        {/* Progress bar */}
        <div
          role="progressbar"
          aria-valuenow={answeredCount}
          aria-valuemin={0}
          aria-valuemax={totalQuestions}
          aria-label={`${answeredCount} of ${totalQuestions} questions answered`}
          className="h-1.5 w-full bg-line/60"
        >
          <div
            className="h-full bg-teal transition-all duration-200"
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        {/* Visible lockdown / violation warning */}
        {lockdownWarning || violationCount > 0 ? (
          <div
            role="alert"
            className="border-t border-accent bg-accent/10 px-4 py-2 text-ink"
          >
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
              <span className="font-semibold text-accent">
                {lockdownWarning ??
                  "Strict exam mode active: do not leave fullscreen or switch tabs."}
              </span>
              <span className="font-display text-xs font-bold text-ink">
                Violations recorded: {violationCount}
              </span>
            </div>
          </div>
        ) : null}

        {/* Visible retry warning whenever a save failed */}
        {hasRetryWarning ? (
          <div
            role="alert"
            className="border-t border-accent bg-accent px-4 py-2 text-white"
          >
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
              <span className="font-semibold">
                Not saved, retrying automatically... Keep this tab open until
                your connection returns.
              </span>
              <button
                type="button"
                onClick={flushAllPending}
                className="inline-flex min-h-[44px] items-center rounded-md border border-white/60 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Retry now
              </button>
            </div>
          </div>
        ) : null}
      </header>

      {isAutoSubmitting ? (
        <main className="mx-auto flex flex-1 items-center justify-center px-4 py-12">
          <Card className="flex max-w-md flex-col items-center gap-3 text-center">
            <Spinner size="lg" label="Submitting exam" className="text-accent" />
            <h2 className="text-xl font-semibold text-ink">
              Time is up — submitting your exam
            </h2>
            <p className="text-sm text-muted">
              Finalizing your saved answers now...
            </p>
          </Card>
        </main>
      ) : (
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-28 sm:px-6 md:pb-10 lg:py-8">
          <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
            {/* Active Question Card */}
            <div className="flex flex-col gap-4">
              {currentQuestion ? (
                <Card className="flex flex-col gap-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3.5">
                    <span className="font-display text-sm font-semibold uppercase tracking-wider text-muted">
                      Question {currentIndex + 1} of {totalQuestions}
                    </span>
                    <span className="text-xs font-medium text-muted">
                      {unsavedCount > 0 && !hasRetryWarning
                        ? "Saving..."
                        : hasRetryWarning
                          ? "Not saved, retrying"
                          : "All changes saved"}
                    </span>
                  </div>

                  <p className="whitespace-pre-wrap text-lg leading-relaxed font-medium text-ink sm:text-xl">
                    {currentQuestion.question_text}
                  </p>

                  <div
                    role="group"
                    aria-label={`Answer choices for question ${currentIndex + 1}`}
                    className="flex flex-col gap-3"
                  >
                    {currentQuestion.shuffledOptions.map((opt) => {
                      const isSelected =
                        selectedOriginalForCurrent === opt.originalKey;

                      return (
                        <button
                          key={opt.originalKey}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() =>
                            handleSelectOption(
                              currentQuestion.question_id,
                              opt
                            )
                          }
                          className={cn(
                            "flex min-h-[60px] w-full items-center gap-3.5 rounded-card border px-4 py-3.5 text-left transition-colors",
                            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                            isSelected
                              ? "border-accent bg-accent text-white"
                              : "border-line bg-white text-ink hover:bg-bg"
                          )}
                        >
                          <span
                            className={cn(
                              "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-display text-sm font-bold",
                              isSelected
                                ? "bg-white text-accent"
                                : "border border-line bg-bg text-ink"
                            )}
                          >
                            {opt.displayLetter}
                          </span>
                          <span className="text-base leading-snug font-medium">
                            {opt.text}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </Card>
              ) : null}

              {/* Tablet & Desktop inline Previous / Next footer */}
              <div className="hidden items-center justify-between gap-3 rounded-card border border-line bg-white px-5 py-3.5 md:flex">
                <Button
                  variant="secondary"
                  disabled={currentIndex === 0}
                  onClick={() =>
                    setCurrentIndex((idx) => Math.max(0, idx - 1))
                  }
                >
                  Previous
                </Button>

                <p className="text-xs font-medium text-muted">
                  Answers save automatically
                </p>

                {currentIndex < totalQuestions - 1 ? (
                  <Button
                    variant="primary"
                    onClick={() =>
                      setCurrentIndex((idx) =>
                        Math.min(totalQuestions - 1, idx + 1)
                      )
                    }
                  >
                    Next
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    onClick={() => {
                      setSubmitError(null);
                      setShowSubmitDialog(true);
                    }}
                  >
                    Submit exam
                  </Button>
                )}
              </div>

              {/* Tablet question navigator (md to < lg) */}
              <div className="hidden md:block lg:hidden">
                <QuestionNavigatorGrid
                  questionIds={questionIds}
                  currentIndex={currentIndex}
                  selectedByQuestion={selectedByQuestion}
                  onSelectIndex={setCurrentIndex}
                />
              </div>
            </div>

            {/* Desktop 340px right-hand question navigator */}
            <aside className="hidden lg:sticky lg:top-24 lg:block lg:w-[340px]">
              <QuestionNavigatorGrid
                questionIds={questionIds}
                currentIndex={currentIndex}
                selectedByQuestion={selectedByQuestion}
                onSelectIndex={setCurrentIndex}
                onRequestSubmit={() => {
                  setSubmitError(null);
                  setShowSubmitDialog(true);
                }}
                isSubmitting={isSubmitting}
              />
            </aside>
          </div>
        </main>
      )}

      {/* Phone fixed footer with Previous, Next, and "Answers save automatically" */}
      {!isAutoSubmitting ? (
        <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden">
          <p className="mb-2 text-center text-xs font-medium text-muted">
            Answers save automatically
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <Button
              variant="secondary"
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex((idx) => Math.max(0, idx - 1))}
            >
              Previous
            </Button>

            {currentIndex < totalQuestions - 1 ? (
              <Button
                variant="primary"
                onClick={() =>
                  setCurrentIndex((idx) =>
                    Math.min(totalQuestions - 1, idx + 1)
                  )
                }
              >
                Next
              </Button>
            ) : (
              <Button
                variant="primary"
                onClick={() => {
                  setSubmitError(null);
                  setShowSubmitDialog(true);
                }}
              >
                Submit exam
              </Button>
            )}
          </div>
        </footer>
      ) : null}

      {showSubmitDialog ? (
        <SubmitExamDialog
          totalQuestions={totalQuestions}
          unansweredCount={unansweredCount}
          unsavedCount={unsavedCount}
          isSubmitting={isSubmitting}
          error={submitError}
          onCancel={() => setShowSubmitDialog(false)}
          onConfirm={() => void performFinalSubmit(false)}
        />
      ) : null}

      {showLeaveDialog ? (
        <LeaveExamDialog
          unsavedCount={unsavedCount}
          onStay={() => setShowLeaveDialog(false)}
          onLeave={() => {
            finalizedRef.current = true;
            delete document.documentElement.dataset.examActive;
            if (document.fullscreenElement) {
              void document.exitFullscreen().catch(() => {});
            }
            setShowLeaveDialog(false);
            router.push("/exams");
          }}
        />
      ) : null}

      {(isFullscreenBlocked || isPrivacyCurtainActive) && !isAutoSubmitting ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="exam-lockdown-overlay-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/95 p-4 backdrop-blur-md"
        >
          <Card className="w-full max-w-md text-center">
            <p className="font-display text-xs font-semibold uppercase tracking-[0.14em] text-accent">
              Strict Exam Mode
            </p>
            <h2
              id="exam-lockdown-overlay-title"
              className="mt-2 text-xl font-semibold text-ink"
            >
              {isFullscreenBlocked
                ? "Fullscreen mode required"
                : "Exam content hidden"}
            </h2>
            <p className="mt-2 text-sm text-muted">
              {isFullscreenBlocked
                ? "You must stay in fullscreen mode while attempting this exam. Your timer is still running."
                : "Return to the exam window to continue. Tab switches, app switches, and screenshot attempts are recorded."}
            </p>
            {violationCount > 0 ? (
              <p className="mt-2 text-xs font-semibold text-accent">
                Violations recorded: {violationCount}
              </p>
            ) : null}
            <div className="mt-5 flex justify-center">
              <Button
                variant="primary"
                onClick={() => {
                  if (isFullscreenBlocked) {
                    void enterFullscreen();
                  } else {
                    setIsPrivacyCurtainActive(false);
                  }
                }}
              >
                {isFullscreenBlocked
                  ? "Return to fullscreen"
                  : "Resume exam"}
              </Button>
            </div>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
