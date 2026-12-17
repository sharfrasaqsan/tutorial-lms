"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { getServerNow } from "@/lib/exams/client-rpc";

const CLOCK_RESYNC_INTERVAL_MS = 60_000;

export function useServerClock({
  deadlineAtIso,
  initialServerNowMs,
  onExpire,
}: {
  deadlineAtIso: string;
  initialServerNowMs: number;
  onExpire: () => void;
}) {
  const deadlineMs = useMemo(
    () => new Date(deadlineAtIso).getTime(),
    [deadlineAtIso]
  );

  const [remainingSeconds, setRemainingSeconds] = useState<number>(() =>
    Math.max(0, Math.ceil((deadlineMs - initialServerNowMs) / 1000))
  );
  const [timerAnnouncement, setTimerAnnouncement] = useState("");

  const referenceRef = useRef<{
    serverMs: number;
    deviceWallMs: number;
    perfMs: number;
  }>({
    serverMs: initialServerNowMs,
    deviceWallMs: 0,
    perfMs: 0,
  });

  const announcedFiveMinRef = useRef(remainingSeconds <= 300);
  const announcedOneMinRef = useRef(remainingSeconds <= 60);
  const expireTriggeredRef = useRef(false);
  const onExpireRef = useRef(onExpire);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  // Reset reference if initialServerNowMs changes
  useEffect(() => {
    referenceRef.current = {
      serverMs: initialServerNowMs,
      deviceWallMs: Date.now(),
      perfMs: performance.now(),
    };
  }, [initialServerNowMs]);

  // Sync with Postgres server_now() on mount and every 60 seconds
  useEffect(() => {
    const controller = new AbortController();

    async function syncClock() {
      const res = await getServerNow(controller.signal);
      if (!res.ok || controller.signal.aborted) return;

      referenceRef.current = {
        serverMs: res.serverNowMs,
        deviceWallMs: Date.now(),
        perfMs: performance.now(),
      };
    }

    void syncClock();
    const resyncId = window.setInterval(() => {
      void syncClock();
    }, CLOCK_RESYNC_INTERVAL_MS);

    return () => {
      controller.abort();
      window.clearInterval(resyncId);
    };
  }, []);

  // Countdown tick with monotonic + wall-clock tamper protection
  useEffect(() => {
    function tick() {
      const ref = referenceRef.current;
      const clockOffsetMs = ref.serverMs - ref.deviceWallMs;
      const wallAdjustedServerMs = Date.now() + clockOffsetMs;
      const monotonicServerMs = ref.serverMs + (performance.now() - ref.perfMs);
      const estimatedServerNowMs = Math.max(
        wallAdjustedServerMs,
        monotonicServerMs
      );

      const nextSeconds = Math.max(
        0,
        Math.ceil((deadlineMs - estimatedServerNowMs) / 1000)
      );
      setRemainingSeconds(nextSeconds);

      if (
        nextSeconds <= 300 &&
        nextSeconds > 60 &&
        !announcedFiveMinRef.current
      ) {
        announcedFiveMinRef.current = true;
        setTimerAnnouncement("5 minutes remaining in the exam.");
      }

      if (
        nextSeconds <= 60 &&
        nextSeconds > 0 &&
        !announcedOneMinRef.current
      ) {
        announcedOneMinRef.current = true;
        setTimerAnnouncement("1 minute remaining in the exam.");
      }

      if (nextSeconds <= 0 && !expireTriggeredRef.current) {
        expireTriggeredRef.current = true;
        onExpireRef.current();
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
  }, [deadlineMs]);

  return {
    remainingSeconds,
    timerAnnouncement,
  };
}
