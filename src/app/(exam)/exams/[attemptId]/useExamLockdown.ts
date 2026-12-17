"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { recordViolation } from "@/lib/exams/client-rpc";

const TOUCH_BLUR_GRACE_MS = 2000;

function isTouchDevice(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia?.("(pointer: coarse)")?.matches) return true;
  return navigator.maxTouchPoints > 0;
}

export function useExamLockdown({
  attemptId,
  initialViolationCount,
  isFinalizedRef,
}: {
  attemptId: string;
  initialViolationCount: number;
  isFinalizedRef: React.RefObject<boolean>;
}) {
  const [violationCount, setViolationCount] = useState(initialViolationCount);
  const [lockdownWarning, setLockdownWarning] = useState<string | null>(null);
  const [isFullscreenBlocked, setIsFullscreenBlocked] = useState(false);
  const [isPrivacyCurtainActive, setIsPrivacyCurtainActive] = useState(false);

  const wasInFullscreenRef = useRef(false);
  const lastViolationAtRef = useRef(0);
  const awayInfoRef = useRef<{
    startedAt: number;
    reason: "tab_switch" | "window_blur";
    warningText: string;
  } | null>(null);
  const touchGraceTimerRef = useRef<number | null>(null);

  const triggerViolation = useCallback(
    (reason: string, warningText: string, durationMs?: number) => {
      if (isFinalizedRef.current) return;
      const now = Date.now();
      if (now - lastViolationAtRef.current < 1500) return;
      lastViolationAtRef.current = now;

      setLockdownWarning(warningText);
      setViolationCount((prev) => prev + 1);
      void recordViolation(attemptId, reason, durationMs).then((res) => {
        if (res.ok) {
          setViolationCount(res.violationCount);
        }
      });
    },
    [attemptId, isFinalizedRef]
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

  const exitFullscreenIfActive = useCallback(() => {
    delete document.documentElement.dataset.examActive;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.examActive = "true";
    const touch = isTouchDevice();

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
        queueMicrotask(() => {
          if (!isFinalizedRef.current) {
            setIsFullscreenBlocked(true);
          }
        });
      }
    }

    function clearTouchGraceTimer() {
      if (touchGraceTimerRef.current !== null) {
        window.clearTimeout(touchGraceTimerRef.current);
        touchGraceTimerRef.current = null;
      }
    }

    function handleAwayStart(
      reason: "tab_switch" | "window_blur",
      warningText: string
    ) {
      if (isFinalizedRef.current) return;
      setIsPrivacyCurtainActive(true);

      if (!awayInfoRef.current) {
        awayInfoRef.current = {
          startedAt: performance.now(),
          reason,
          warningText,
        };
      }

      if (!touch) {
        setLockdownWarning(warningText);
      } else if (touchGraceTimerRef.current === null) {
        touchGraceTimerRef.current = window.setTimeout(() => {
          touchGraceTimerRef.current = null;
          if (!isFinalizedRef.current && awayInfoRef.current) {
            setLockdownWarning(awayInfoRef.current.warningText);
          }
        }, TOUCH_BLUR_GRACE_MS);
      }
    }

    function handleReturnFocus() {
      if (document.hidden) return;
      clearTouchGraceTimer();
      setIsPrivacyCurtainActive(false);

      const away = awayInfoRef.current;
      awayInfoRef.current = null;
      if (!away || isFinalizedRef.current) return;

      const durationMs = Math.max(
        0,
        Math.round(performance.now() - away.startedAt)
      );
      if (touch && durationMs < TOUCH_BLUR_GRACE_MS) {
        return;
      }

      triggerViolation(away.reason, away.warningText, durationMs);
    }

    function handleFullscreenChange() {
      if (isFinalizedRef.current || !supportsFullscreen) return;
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
      if (document.hidden) {
        handleAwayStart(
          "tab_switch",
          "Warning: Switching tabs or apps during an exam is recorded."
        );
      } else {
        handleReturnFocus();
      }
    }

    function handleWindowBlur() {
      handleAwayStart(
        "window_blur",
        "Warning: Leaving the exam window or taking a screenshot is recorded."
      );
    }

    function handleWindowFocus() {
      handleReturnFocus();
    }

    function preventClipboardOrMenu(event: Event) {
      event.preventDefault();
    }

    function handleLockdownKeys(event: KeyboardEvent) {
      const key = event.key.toLowerCase();
      const hasMod = event.ctrlKey || event.metaKey;

      const isScreenshotKey =
        event.key === "PrintScreen" ||
        (event.metaKey &&
          event.shiftKey &&
          (key === "s" || key === "3" || key === "4" || key === "5"));

      if (isScreenshotKey) {
        event.preventDefault();
        setIsPrivacyCurtainActive(true);
        triggerViolation(
          "screenshot_key",
          "Warning: Screenshot shortcuts are blocked and have been recorded."
        );
        return;
      }

      const isDevToolsShortcut =
        event.key === "F12" ||
        (hasMod && event.shiftKey && (key === "i" || key === "j" || key === "c"));

      const isBlockedPrintOrSave =
        hasMod && (key === "p" || key === "s" || key === "u");

      if (isDevToolsShortcut || isBlockedPrintOrSave) {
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
      clearTouchGraceTimer();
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
  }, [isFinalizedRef, triggerViolation]);

  return {
    violationCount,
    lockdownWarning,
    isFullscreenBlocked,
    isPrivacyCurtainActive,
    setIsPrivacyCurtainActive,
    enterFullscreen,
    exitFullscreenIfActive,
  };
}
