"use server";

import { revalidatePath } from "next/cache";
import { requireStudent } from "@/lib/auth/session";
import { parseDbError } from "@/lib/errors/db-errors";
import type { McqOption } from "@/lib/exams/status";
import { logError } from "@/lib/log";
import { createClient } from "@/lib/supabase/server";
import { isValidUuid } from "@/lib/utils/uuid";

export interface StartAttemptActionResult {
  ok: boolean;
  attemptId: string | null;
  redirectToResult?: boolean;
  error: string | null;
}

export interface SaveAnswerActionResult {
  ok: boolean;
  expiredOrSubmitted?: boolean;
  error: string | null;
}

export interface SubmitAttemptActionResult {
  ok: boolean;
  error: string | null;
}

export async function startExamAttemptAction(
  examId: string
): Promise<StartAttemptActionResult> {
  await requireStudent();

  if (!isValidUuid(examId)) {
    return { ok: false, attemptId: null, error: "Invalid exam identifier." };
  }

  const supabase = await createClient();

  const { data, error } = await supabase.rpc("start_attempt", {
    p_exam_id: examId,
  });

  if (error || !data) {
    if (error) {
      await logError("student.exams.startAttempt", error, { examId });
    }
    const parsed = parseDbError(error);

    // If the student already submitted or their attempt expired, finalize and send to result
    if (
      parsed.code === "ATTEMPT_SUBMITTED" ||
      parsed.code === "ATTEMPT_EXPIRED"
    ) {
      await supabase.rpc("finalize_expired_attempts", { p_exam_id: examId });
      const { data: existing } = await supabase
        .from("attempts")
        .select("id")
        .eq("exam_id", examId)
        .maybeSingle<{ id: string }>();

      if (existing?.id) {
        revalidatePath("/exams");
        return {
          ok: true,
          attemptId: existing.id,
          redirectToResult: true,
          error: null,
        };
      }
    }

    return {
      ok: false,
      attemptId: null,
      error: parsed.message,
    };
  }

  const attempt = data as { id: string };
  revalidatePath("/exams");
  revalidatePath("/home");

  return {
    ok: true,
    attemptId: attempt.id,
    error: null,
  };
}

/**
 * @deprecated ExamRunner now calls `saveAnswer` in `@/lib/exams/client-rpc` directly.
 */
export async function saveExamAnswerAction(
  attemptId: string,
  questionId: string,
  originalOption: McqOption
): Promise<SaveAnswerActionResult> {
  await requireStudent();

  if (!isValidUuid(attemptId) || !isValidUuid(questionId)) {
    return {
      ok: false,
      error: "Invalid attempt or question identifier.",
    };
  }

  if (!["A", "B", "C", "D"].includes(originalOption)) {
    return {
      ok: false,
      error: "Invalid answer option.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("save_answer", {
    p_attempt_id: attemptId,
    p_question_id: questionId,
    p_option: originalOption,
  });

  if (error) {
    await logError("student.exams.saveAnswer", error, {
      attemptId,
      questionId,
    });
    const parsed = parseDbError(error);
    const expiredOrSubmitted =
      parsed.code === "ATTEMPT_SUBMITTED" ||
      parsed.code === "ATTEMPT_EXPIRED";

    return {
      ok: false,
      expiredOrSubmitted,
      error: parsed.message,
    };
  }

  return { ok: true, error: null };
}

/**
 * @deprecated ExamRunner now calls `submitAttempt` in `@/lib/exams/client-rpc` directly.
 */
export async function submitExamAttemptAction(
  attemptId: string
): Promise<SubmitAttemptActionResult> {
  await requireStudent();

  if (!isValidUuid(attemptId)) {
    return { ok: false, error: "Invalid attempt identifier." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_attempt", {
    p_attempt_id: attemptId,
  });

  if (error) {
    await logError("student.exams.submitAttempt", error, { attemptId });
    return {
      ok: false,
      error: parseDbError(error).message,
    };
  }

  revalidatePath("/exams");
  revalidatePath(`/exams/${attemptId}/result`);
  revalidatePath("/marks");
  revalidatePath("/home");

  return { ok: true, error: null };
}

/**
 * @deprecated ExamRunner now calls `recordViolation` in `@/lib/exams/client-rpc` directly.
 */
export async function recordAttemptViolationAction(
  attemptId: string,
  reason: string
): Promise<{ ok: boolean; violationCount: number | null }> {
  await requireStudent();

  if (!isValidUuid(attemptId)) {
    return { ok: false, violationCount: null };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("record_attempt_violation", {
    p_attempt_id: attemptId,
    p_reason: reason.slice(0, 64),
  });

  if (error || typeof data !== "number") {
    if (error) {
      await logError("student.exams.recordViolation", error, { attemptId });
    }
    return { ok: false, violationCount: null };
  }

  return { ok: true, violationCount: data };
}
