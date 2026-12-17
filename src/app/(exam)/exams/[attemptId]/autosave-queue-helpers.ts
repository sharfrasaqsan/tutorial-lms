import type { McqOption } from "@/lib/exams/status";

export interface PendingSaveEntry {
  option: McqOption;
  seq: number;
  failedAttempts: number;
}

export interface PendingStoredEntry {
  option: McqOption;
  seq: number;
}

export const MAX_SAVE_BACKOFF_MS = 8000;
export const AUTO_SUBMIT_RETRY_INTERVAL_MS = 3000;
export const AUTO_SUBMIT_MAX_WINDOW_MS = 10 * 60 * 1000; // 10 minutes

export function pendingStorageKey(attemptId: string): string {
  return `exam:${attemptId}:pending`;
}

export function computeRetryBackoffMs(failedAttempts: number): number {
  const exp = Math.max(0, failedAttempts - 1);
  return Math.min(MAX_SAVE_BACKOFF_MS, 1000 * 2 ** exp);
}

export function shouldContinueAutoSubmitRetry(
  elapsedMs: number,
  maxWindowMs: number = AUTO_SUBMIT_MAX_WINDOW_MS
): boolean {
  return elapsedMs < maxWindowMs;
}

export function reconcileSaveAck(
  latest: PendingSaveEntry | undefined,
  sentSeq: number
): "delete" | "requeue" | "noop" {
  if (!latest) return "noop";
  if (latest.seq === sentSeq) return "delete";
  if (latest.seq > sentSeq) return "requeue";
  return "noop";
}

function isValidOption(value: unknown): value is McqOption {
  return value === "A" || value === "B" || value === "C" || value === "D";
}

export function readPendingFromStorage(
  attemptId: string,
  storage?: Pick<Storage, "getItem">
): Record<string, PendingStoredEntry> {
  try {
    const store =
      storage ?? (typeof window !== "undefined" ? window.localStorage : null);
    if (!store) return {};
    const raw = store.getItem(pendingStorageKey(attemptId));
    if (!raw) return {};

    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }

    const result: Record<string, PendingStoredEntry> = {};
    for (const [questionId, value] of Object.entries(parsed)) {
      if (!value || typeof value !== "object") continue;
      const entry = value as { option?: unknown; seq?: unknown };
      if (
        isValidOption(entry.option) &&
        typeof entry.seq === "number" &&
        Number.isFinite(entry.seq)
      ) {
        result[questionId] = {
          option: entry.option,
          seq: entry.seq,
        };
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function writePendingToStorage(
  attemptId: string,
  pendingMap: ReadonlyMap<string, PendingSaveEntry>,
  storage?: Pick<Storage, "setItem" | "removeItem">
): void {
  try {
    const store =
      storage ?? (typeof window !== "undefined" ? window.localStorage : null);
    if (!store) return;

    const key = pendingStorageKey(attemptId);
    if (pendingMap.size === 0) {
      store.removeItem(key);
      return;
    }

    const serialized: Record<string, PendingStoredEntry> = {};
    for (const [questionId, entry] of pendingMap.entries()) {
      serialized[questionId] = {
        option: entry.option,
        seq: entry.seq,
      };
    }
    store.setItem(key, JSON.stringify(serialized));
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}

export function clearPendingStorage(
  attemptId: string,
  storage?: Pick<Storage, "removeItem">
): void {
  try {
    const store =
      storage ?? (typeof window !== "undefined" ? window.localStorage : null);
    if (!store) return;
    store.removeItem(pendingStorageKey(attemptId));
  } catch {
    // Ignore storage errors
  }
}
