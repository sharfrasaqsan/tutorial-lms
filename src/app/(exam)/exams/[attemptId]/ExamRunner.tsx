"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, RichMathText, Spinner } from "@/components/ui";
import { submitAttempt } from "@/lib/exams/client-rpc";
import {
  buildShuffledOptions,
  type ShuffledDisplayOption,
} from "@/lib/exams/option-shuffle";
import type { McqOption } from "@/lib/exams/status";
import type { LiveExamQuestionPayload } from "@/lib/student/exams-queries";
import { cn } from "@/lib/utils/cn";
import {
  AUTO_SUBMIT_RETRY_INTERVAL_MS,
  shouldContinueAutoSubmitRetry,
} from "./autosave-queue-helpers";
import { LeaveExamDialog, SubmitExamDialog } from "./ExamDialogs";
import { QuestionNavigatorGrid } from "./QuestionNavigatorGrid";
import { useAutosaveQueue } from "./useAutosaveQueue";
import { useExamLockdown } from "./useExamLockdown";
import { useServerClock } from "./useServerClock";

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

  const preparedQuestions = useMemo(
    () =>
      questions.map((q) => ({
        ...q,
        shuffledOptions: buildShuffledOptions(shuffleSeed, q.question_id, {
          option_a: q.option_a,
          option_b: q.option_b,
          option_c: q.option_c,
          option_d: q.option_d,
          option_a_image_url: q.option_a_image_url,
          option_b_image_url: q.option_b_image_url,
          option_c_image_url: q.option_c_image_url,
          option_d_image_url: q.option_d_image_url,
        }),
      })),
    [questions, shuffleSeed]
  );

  const questionIds = useMemo(
    () => preparedQuestions.map((q) => q.question_id),
    [preparedQuestions]
  );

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

  const [showSubmitDialog, setShowSubmitDialog] = useState(false);
  const [showLeaveDialog, setShowLeaveDialog] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isAutoSubmitting, setIsAutoSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [autoSubmitOfflineMessage, setAutoSubmitOfflineMessage] = useState<
    string | null
  >(null);
  const [autoSubmitRetrying, setAutoSubmitRetrying] = useState(false);

  const isFinalizedRef = useRef(false);
  const autoSubmitRetryTimerRef = useRef<number | null>(null);
  const autoSubmitStartedAtRef = useRef<number | null>(null);
  const submitInFlightRef = useRef(false);
  const performFinalSubmitRef = useRef<(isAuto: boolean) => Promise<void>>(
    async () => {}
  );

  const handleRestorePending = useCallback(
    (restored: Record<string, McqOption>) => {
      setSelectedByQuestion((prev) => ({
        ...prev,
        ...restored,
      }));
    },
    []
  );

  const {
    unsavedCount,
    hasRetryWarning,
    sessionBlockedMessage,
    enqueueAnswer,
    flushAllPending,
    hasPendingSaves,
    markFinalizedAndClear,
  } = useAutosaveQueue({
    attemptId,
    onAttemptClosed: () => {
      void performFinalSubmitRef.current(true);
    },
    onRestorePending: handleRestorePending,
  });

  const {
    violationCount,
    lockdownWarning,
    isFullscreenBlocked,
    isPrivacyCurtainActive,
    setIsPrivacyCurtainActive,
    enterFullscreen,
    exitFullscreenIfActive,
  } = useExamLockdown({
    attemptId,
    initialViolationCount,
    isFinalizedRef,
  });

  const clearAutoSubmitRetryTimer = useCallback(() => {
    if (autoSubmitRetryTimerRef.current !== null) {
      window.clearTimeout(autoSubmitRetryTimerRef.current);
      autoSubmitRetryTimerRef.current = null;
    }
  }, []);

  const performFinalSubmit = useCallback(
    async (isAuto: boolean) => {
      if (isFinalizedRef.current || submitInFlightRef.current) return;

      submitInFlightRef.current = true;
      clearAutoSubmitRetryTimer();

      if (isAuto) {
        setIsAutoSubmitting(true);
        setAutoSubmitRetrying(true);
        if (autoSubmitStartedAtRef.current === null) {
          autoSubmitStartedAtRef.current = Date.now();
        }
      } else {
        setIsSubmitting(true);
      }
      setSubmitError(null);

      try {
        // Best-effort flush of any unsaved answers (up to 3.5s) before grading
        if (hasPendingSaves()) {
          flushAllPending();
          const waitStart = performance.now();
          while (
            hasPendingSaves() &&
            performance.now() - waitStart < 3500
          ) {
            await new Promise((resolve) => window.setTimeout(resolve, 150));
          }
        }

        const result = await submitAttempt(attemptId);
        const alreadyClosed =
          !result.ok &&
          (result.code === "ATTEMPT_SUBMITTED" ||
            result.code === "ATTEMPT_EXPIRED");

        if (result.ok || alreadyClosed) {
          isFinalizedRef.current = true;
          clearAutoSubmitRetryTimer();
          markFinalizedAndClear();
          exitFullscreenIfActive();
          router.replace(`/exams/${attemptId}/result`);
          return;
        }

        const offlineMsg =
          "You are offline — your answers are saved. We will submit as soon as you reconnect";

        if (!isAuto) {
          setSubmitError(
            typeof navigator !== "undefined" && !navigator.onLine
              ? offlineMsg
              : result.message || "Unable to submit right now. Please try again."
          );
          return;
        }

        setAutoSubmitOfflineMessage(offlineMsg);
        const elapsed =
          Date.now() - (autoSubmitStartedAtRef.current ?? Date.now());
        if (shouldContinueAutoSubmitRetry(elapsed)) {
          autoSubmitRetryTimerRef.current = window.setTimeout(() => {
            autoSubmitRetryTimerRef.current = null;
            void performFinalSubmitRef.current(true);
          }, AUTO_SUBMIT_RETRY_INTERVAL_MS);
        } else {
          setAutoSubmitRetrying(false);
        }
      } catch {
        const offlineMsg =
          "You are offline — your answers are saved. We will submit as soon as you reconnect";
        if (!isAuto) {
          setSubmitError(offlineMsg);
        } else {
          setAutoSubmitOfflineMessage(offlineMsg);
          const elapsed =
            Date.now() - (autoSubmitStartedAtRef.current ?? Date.now());
          if (shouldContinueAutoSubmitRetry(elapsed)) {
            autoSubmitRetryTimerRef.current = window.setTimeout(() => {
              autoSubmitRetryTimerRef.current = null;
              void performFinalSubmitRef.current(true);
            }, AUTO_SUBMIT_RETRY_INTERVAL_MS);
          } else {
            setAutoSubmitRetrying(false);
          }
        }
      } finally {
        submitInFlightRef.current = false;
        if (!isAuto) {
          setIsSubmitting(false);
        }
      }
    },
    [
      attemptId,
      clearAutoSubmitRetryTimer,
      exitFullscreenIfActive,
      flushAllPending,
      hasPendingSaves,
      markFinalizedAndClear,
      router,
    ]
  );

  useEffect(() => {
    performFinalSubmitRef.current = performFinalSubmit;
  }, [performFinalSubmit]);

  // Retry submit immediately when browser comes back online
  useEffect(() => {
    function handleOnline() {
      if (isFinalizedRef.current) return;
      if (isAutoSubmitting || submitError) {
        const isAuto = isAutoSubmitting;
        void performFinalSubmitRef.current(isAuto);
      }
    }

    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("online", handleOnline);
      clearAutoSubmitRetryTimer();
    };
  }, [clearAutoSubmitRetryTimer, isAutoSubmitting, submitError]);

  const { remainingSeconds, timerAnnouncement } = useServerClock({
    deadlineAtIso,
    initialServerNowMs: serverNowMs,
    onExpire: () => {
      void performFinalSubmitRef.current(true);
    },
  });

  // Intercept browser Back button so student never silently leaves the exam
  useEffect(() => {
    window.history.pushState(
      { examActiveGuard: true },
      "",
      window.location.href
    );

    function handlePopState() {
      if (isFinalizedRef.current) return;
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

  function handleSelectOption(
    questionId: string,
    displayedOption: ShuffledDisplayOption
  ) {
    if (
      isFinalizedRef.current ||
      isAutoSubmitting ||
      isSubmitting ||
      Boolean(sessionBlockedMessage)
    ) {
      return;
    }

    // ALWAYS save originalKey ('A'..'D' in DB), NEVER displayLetter
    const canonicalOriginalLetter = displayedOption.originalKey;

    setSelectedByQuestion((prev) => ({
      ...prev,
      [questionId]: canonicalOriginalLetter,
    }));

    enqueueAnswer(questionId, canonicalOriginalLetter);
  }

  const handleSelectOptionRef = useRef(handleSelectOption);
  useEffect(() => {
    handleSelectOptionRef.current = handleSelectOption;
  });

  // Optional keyboard-only shortcuts: 1-4 for options A-D, ArrowLeft/ArrowRight for navigation
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (
        showSubmitDialog ||
        showLeaveDialog ||
        isAutoSubmitting ||
        isSubmitting
      ) {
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

        {/* Session blocked banner (e.g., student deactivated mid-exam) */}
        {sessionBlockedMessage ? (
          <div
            role="alert"
            className="border-t border-accent bg-accent px-4 py-2 text-white"
          >
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 text-xs sm:text-sm">
              <span className="font-semibold">{sessionBlockedMessage}</span>
            </div>
          </div>
        ) : null}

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
        {hasRetryWarning && !sessionBlockedMessage ? (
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
            {autoSubmitRetrying ? (
              <Spinner
                size="lg"
                label="Submitting exam"
                className="text-accent"
              />
            ) : null}
            <h2 className="text-xl font-semibold text-ink">
              Time is up — submitting your exam
            </h2>
            <p role="status" className="text-sm text-muted">
              {autoSubmitOfflineMessage ??
                "Finalizing your saved answers now..."}
            </p>
            {autoSubmitOfflineMessage ? (
              <Button
                variant="primary"
                onClick={() => void performFinalSubmit(true)}
              >
                Try again
              </Button>
            ) : null}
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
                      {sessionBlockedMessage
                        ? "Saving disabled"
                        : unsavedCount > 0 && !hasRetryWarning
                          ? "Saving..."
                          : hasRetryWarning
                            ? "Not saved, retrying"
                            : "All changes saved"}
                    </span>
                  </div>

                  <div className="whitespace-pre-wrap text-lg leading-relaxed font-medium text-ink sm:text-xl">
                    <RichMathText text={currentQuestion.question_text} />
                  </div>
                  {currentQuestion.question_image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={currentQuestion.question_image_url}
                      alt={`Question ${currentIndex + 1} figure`}
                      className="max-h-72 w-auto rounded-lg border border-line object-contain bg-bg"
                    />
                  ) : null}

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
                          <span className="flex flex-col gap-2 text-base leading-snug font-medium">
                            <RichMathText text={opt.text} />
                            {opt.imageUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={opt.imageUrl}
                                alt={`Option ${opt.displayLetter} figure`}
                                className="max-h-36 w-auto rounded border border-line object-contain bg-white"
                              />
                            ) : null}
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
            isFinalizedRef.current = true;
            exitFullscreenIfActive();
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
