"use client";

import { parseDbError, type DbErrorCode } from "@/lib/errors/db-errors";
import type { McqOption } from "@/lib/exams/status";
import { createClient } from "@/lib/supabase/client";

const DEFAULT_RPC_TIMEOUT_MS = 8000;
const SUBMIT_RPC_TIMEOUT_MS = 15000;

export type ClientRpcResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? object : T))
  | {
      ok: false;
      code: DbErrorCode | "UNKNOWN";
      message: string;
    };

async function runWithAbortTimeout<T>(
  timeoutMs: number,
  externalSignal: AbortSignal | undefined,
  fn: (signal: AbortSignal) => Promise<T>
): Promise<T> {
  const controller = new AbortController();

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  const timerId = window.setTimeout(() => {
    controller.abort(new DOMException("Request timed out", "TimeoutError"));
  }, timeoutMs);

  try {
    return await fn(controller.signal);
  } finally {
    window.clearTimeout(timerId);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

export async function saveAnswer(
  attemptId: string,
  questionId: string,
  option: McqOption,
  signal?: AbortSignal
): Promise<ClientRpcResult> {
  try {
    const supabase = createClient();
    const { error } = await runWithAbortTimeout(
      DEFAULT_RPC_TIMEOUT_MS,
      signal,
      async (abortSignal) =>
        supabase
          .rpc("save_answer", {
            p_attempt_id: attemptId,
            p_question_id: questionId,
            p_option: option,
          })
          .abortSignal(abortSignal)
    );

    if (error) {
      const parsed = parseDbError(error);
      return { ok: false, code: parsed.code, message: parsed.message };
    }

    return { ok: true };
  } catch (err) {
    const parsed = parseDbError(
      err instanceof Error ? { message: err.message } : null
    );
    return { ok: false, code: parsed.code, message: parsed.message };
  }
}

export async function submitAttempt(
  attemptId: string,
  signal?: AbortSignal
): Promise<ClientRpcResult> {
  try {
    const supabase = createClient();
    const { error } = await runWithAbortTimeout(
      SUBMIT_RPC_TIMEOUT_MS,
      signal,
      async (abortSignal) =>
        supabase
          .rpc("submit_attempt", {
            p_attempt_id: attemptId,
          })
          .abortSignal(abortSignal)
    );

    if (error) {
      const parsed = parseDbError(error);
      return { ok: false, code: parsed.code, message: parsed.message };
    }

    return { ok: true };
  } catch (err) {
    const parsed = parseDbError(
      err instanceof Error ? { message: err.message } : null
    );
    return { ok: false, code: parsed.code, message: parsed.message };
  }
}

export async function recordViolation(
  attemptId: string,
  reason: string,
  durationMs?: number,
  signal?: AbortSignal
): Promise<ClientRpcResult<{ violationCount: number }>> {
  try {
    const supabase = createClient();
    const { data, error } = await runWithAbortTimeout(
      DEFAULT_RPC_TIMEOUT_MS,
      signal,
      async (abortSignal) =>
        supabase
          .rpc("record_attempt_violation", {
            p_attempt_id: attemptId,
            p_reason: reason.slice(0, 64),
            p_duration_ms:
              typeof durationMs === "number" && Number.isFinite(durationMs)
                ? Math.max(0, Math.round(durationMs))
                : null,
          })
          .abortSignal(abortSignal)
    );

    if (error || typeof data !== "number") {
      const parsed = parseDbError(error);
      return { ok: false, code: parsed.code, message: parsed.message };
    }

    return { ok: true, violationCount: data };
  } catch (err) {
    const parsed = parseDbError(
      err instanceof Error ? { message: err.message } : null
    );
    return { ok: false, code: parsed.code, message: parsed.message };
  }
}

export async function getServerNow(
  signal?: AbortSignal
): Promise<{ ok: true; serverNowMs: number; rttMs: number } | { ok: false }> {
  try {
    const supabase = createClient();
    const t0 = performance.now();
    const { data, error } = await runWithAbortTimeout(
      DEFAULT_RPC_TIMEOUT_MS,
      signal,
      async (abortSignal) =>
        supabase.rpc("server_now").abortSignal(abortSignal)
    );
    const rttMs = Math.max(0, performance.now() - t0);

    if (error || typeof data !== "string") {
      return { ok: false };
    }

    const parsedMs = Date.parse(data);
    if (!Number.isFinite(parsedMs)) {
      return { ok: false };
    }

    return {
      ok: true,
      serverNowMs: parsedMs + rttMs / 2,
      rttMs,
    };
  } catch {
    return { ok: false };
  }
}
