import assert from "node:assert/strict";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AUTO_SUBMIT_MAX_WINDOW_MS,
  AUTO_SUBMIT_RETRY_INTERVAL_MS,
  clearPendingStorage,
  computeRetryBackoffMs,
  pendingStorageKey,
  readPendingFromStorage,
  reconcileSaveAck,
  shouldContinueAutoSubmitRetry,
  writePendingToStorage,
  type PendingSaveEntry,
} from "../autosave-queue-helpers";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

export function testSeqOrdering(): void {
  const entrySeq2: PendingSaveEntry = {
    option: "B",
    seq: 2,
    failedAttempts: 0,
  };

  assert.equal(reconcileSaveAck(entrySeq2, 2), "delete");
  assert.equal(reconcileSaveAck(entrySeq2, 1), "requeue");
  assert.equal(reconcileSaveAck(undefined, 1), "noop");
}

export function testRetryBackoff(): void {
  assert.equal(computeRetryBackoffMs(1), 1000);
  assert.equal(computeRetryBackoffMs(2), 2000);
  assert.equal(computeRetryBackoffMs(3), 4000);
  assert.equal(computeRetryBackoffMs(4), 8000);
  assert.equal(computeRetryBackoffMs(10), 8000);
}

export function testLocalStorageRestoreAndClear(): void {
  const storage = createMemoryStorage();
  const attemptId = "11111111-1111-4111-8111-111111111111";

  const pending = new Map<string, PendingSaveEntry>([
    ["q-1", { option: "A", seq: 1, failedAttempts: 2 }],
    ["q-2", { option: "D", seq: 3, failedAttempts: 0 }],
  ]);

  writePendingToStorage(attemptId, pending, storage);
  const restored = readPendingFromStorage(attemptId, storage);

  assert.deepEqual(restored, {
    "q-1": { option: "A", seq: 1 },
    "q-2": { option: "D", seq: 3 },
  });

  // Malformed JSON or invalid option should not throw
  storage.setItem(pendingStorageKey(attemptId), "{bad-json");
  assert.deepEqual(readPendingFromStorage(attemptId, storage), {});

  storage.setItem(
    pendingStorageKey(attemptId),
    JSON.stringify({ "q-1": { option: "Z", seq: 1 } })
  );
  assert.deepEqual(readPendingFromStorage(attemptId, storage), {});

  clearPendingStorage(attemptId, storage);
  assert.equal(storage.getItem(pendingStorageKey(attemptId)), null);
}

export function testSubmitRetryWindow(): void {
  assert.equal(AUTO_SUBMIT_RETRY_INTERVAL_MS, 3000);
  assert.equal(AUTO_SUBMIT_MAX_WINDOW_MS, 600_000);
  assert.equal(shouldContinueAutoSubmitRetry(0), true);
  assert.equal(shouldContinueAutoSubmitRetry(599_999), true);
  assert.equal(shouldContinueAutoSubmitRetry(600_000), false);
}

export function runAllAutosaveQueueTests(): void {
  testSeqOrdering();
  testRetryBackoff();
  testLocalStorageRestoreAndClear();
  testSubmitRetryWindow();
}


describe("autosave queue helpers", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("reconciles save acknowledgements by sequence number", () => {
    testSeqOrdering();
  });

  it("computes exponential retry backoff capped at 8s", () => {
    testRetryBackoff();
  });

  it("restores and clears pending answers in storage", () => {
    testLocalStorageRestoreAndClear();
  });

  it("schedules retries with fake timers following backoff", () => {
    vi.useFakeTimers();
    const flushes: number[] = [];
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const delay = computeRetryBackoffMs(attempt);
      setTimeout(() => flushes.push(attempt), delay);
    }
    vi.advanceTimersByTime(999);
    expect(flushes).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(flushes).toEqual([1]);
    vi.advanceTimersByTime(1000);
    expect(flushes).toEqual([1, 2]);
    vi.advanceTimersByTime(2000);
    expect(flushes).toEqual([1, 2, 3]);
    vi.advanceTimersByTime(4000);
    expect(flushes).toEqual([1, 2, 3, 4]);
  });
});
