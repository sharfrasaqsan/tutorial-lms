"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getServerNow } from "@/lib/exams/client-rpc";

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function formatCountdown(totalSeconds: number): string {
  if (totalSeconds <= 0) return "00:00:00";

  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (days > 0) {
    return `${days}d ${pad2(hours)}h ${pad2(minutes)}m ${pad2(seconds)}s`;
  }
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
}

export function NextExamCountdown({
  targetIso,
  initialServerNowMs,
  mode,
}: {
  targetIso: string;
  initialServerNowMs: number;
  mode: "upcoming" | "open";
}) {
  const router = useRouter();
  const targetMs = useMemo(() => new Date(targetIso).getTime(), [targetIso]);

  const [remainingSeconds, setRemainingSeconds] = useState<number>(() =>
    Math.max(0, Math.ceil((targetMs - initialServerNowMs) / 1000))
  );

  const referenceRef = useRef({
    serverMs: initialServerNowMs,
    deviceWallMs: 0,
    perfMs: 0,
  });
  const refreshedOnZeroRef = useRef(false);

  useEffect(() => {
    referenceRef.current = {
      serverMs: initialServerNowMs,
      deviceWallMs: Date.now(),
      perfMs: performance.now(),
    };
    refreshedOnZeroRef.current = false;
  }, [initialServerNowMs, targetIso]);

  useEffect(() => {
    let cancelled = false;

    async function syncClock() {
      const res = await getServerNow();
      if (!res.ok || cancelled) return;

      referenceRef.current = {
        serverMs: res.serverNowMs,
        deviceWallMs: Date.now(),
        perfMs: performance.now(),
      };
    }

    void syncClock();
    return () => {
      cancelled = true;
    };
  }, [targetIso]);

  useEffect(() => {
    function tick() {
      const ref = referenceRef.current;
      const wallOffsetMs = ref.serverMs - ref.deviceWallMs;
      const wallAdjustedMs = Date.now() + wallOffsetMs;
      const monotonicMs = ref.serverMs + (performance.now() - ref.perfMs);
      const estimatedNowMs = Math.max(wallAdjustedMs, monotonicMs);

      const nextSeconds = Math.max(
        0,
        Math.ceil((targetMs - estimatedNowMs) / 1000)
      );
      setRemainingSeconds(nextSeconds);

      if (nextSeconds === 0 && !refreshedOnZeroRef.current) {
        refreshedOnZeroRef.current = true;
        router.refresh();
      }
    }

    tick();
    const intervalId = window.setInterval(tick, 1000);
    return () => window.clearInterval(intervalId);
  }, [router, targetMs]);

  const isClosingSoon = mode === "open" && remainingSeconds <= 900;

  return (
    <div
      className={`mt-2.5 inline-flex items-center gap-2 rounded-[10px] border px-3 py-1.5 text-xs ${
        isClosingSoon
          ? "border-accent/30 bg-accent/10 text-accent"
          : "border-line bg-bg text-ink"
      }`}
    >
      <span className="font-medium text-muted">
        {mode === "upcoming" ? "Opens in" : "Closes in"}
      </span>
      <span className="font-display text-sm font-bold tabular-nums tracking-tight">
        {remainingSeconds === 0
          ? mode === "upcoming"
            ? "Opening now"
            : "Closing"
          : formatCountdown(remainingSeconds)}
      </span>
    </div>
  );
}
