"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/session";
import { getExamLockState, type McqOption } from "@/lib/exams/status";
import { createClient } from "@/lib/supabase/server";
import { colomboDateTimeLocalToUtcIso } from "@/lib/utils/datetime";
import { isValidUuid } from "@/lib/utils/uuid";

export interface ExamActionResult {
  ok: boolean;
  error: string | null;
  message?: string;
  examId?: string;
}

export interface QuestionDraftInput {
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: McqOption;
}

function validateExamScheduleInput(input: {
  classId: string;
  title: string;
  opensAtColombo: string;
  closesAtColombo: string;
  durationMinutes: number;
}):
  | {
      classId: string;
      title: string;
      opensAtUtc: string;
      closesAtUtc: string;
      durationMinutes: number;
    }
  | { error: string } {
  const classId = input.classId.trim();
  if (!isValidUuid(classId)) {
    return { error: "Select a valid class for this exam." };
  }

  const title = input.title.trim();
  if (title.length < 2) {
    return { error: "Exam title must be at least 2 characters." };
  }
  if (title.length > 160) {
    return { error: "Exam title cannot exceed 160 characters." };
  }

  const opensAtUtc = colomboDateTimeLocalToUtcIso(input.opensAtColombo);
  if (!opensAtUtc) {
    return { error: "Enter a valid opening date and time (Asia/Colombo)." };
  }

  const closesAtUtc = colomboDateTimeLocalToUtcIso(input.closesAtColombo);
  if (!closesAtUtc) {
    return { error: "Enter a valid closing date and time (Asia/Colombo)." };
  }

  const opensMs = new Date(opensAtUtc).getTime();
  const closesMs = new Date(closesAtUtc).getTime();

  if (closesMs <= opensMs) {
    return { error: "Closing time must be after the opening time." };
  }

  const duration = input.durationMinutes;
  if (!Number.isInteger(duration) || duration <= 0 || duration > 600) {
    return {
      error: "Duration must be a whole number between 1 and 600 minutes.",
    };
  }

  const windowMinutes = (closesMs - opensMs) / 60_000;
  if (duration > windowMinutes) {
    return {
      error: `Duration (${duration} min) cannot exceed the open window (${Math.floor(windowMinutes)} min between opening and closing times).`,
    };
  }

  return {
    classId,
    title,
    opensAtUtc,
    closesAtUtc,
    durationMinutes: duration,
  };
}

function validateQuestionPayload(
  input: QuestionDraftInput,
  labelPrefix = ""
): QuestionDraftInput | { error: string } {
  const prefix = labelPrefix ? `${labelPrefix}: ` : "";
  const question_text = input.question_text.trim();
  const option_a = input.option_a.trim();
  const option_b = input.option_b.trim();
  const option_c = input.option_c.trim();
  const option_d = input.option_d.trim();
  const correct = input.correct_option;

  if (!question_text) return { error: `${prefix}Question text is required.` };
  if (!option_a) return { error: `${prefix}Option A is required.` };
  if (!option_b) return { error: `${prefix}Option B is required.` };
  if (!option_c) return { error: `${prefix}Option C is required.` };
  if (!option_d) return { error: `${prefix}Option D is required.` };

  const normalized = [option_a, option_b, option_c, option_d].map((opt) =>
    opt.toLowerCase()
  );
  if (new Set(normalized).size !== 4) {
    return {
      error: `${prefix}Options A, B, C, and D must all be distinct (no duplicate options).`,
    };
  }

  if (!["A", "B", "C", "D"].includes(correct)) {
    return { error: `${prefix}Correct answer must be A, B, C, or D.` };
  }

  return {
    question_text,
    option_a,
    option_b,
    option_c,
    option_d,
    correct_option: correct,
  };
}

function revalidateExamPaths(examId?: string) {
  revalidatePath("/admin/exams");
  if (examId) {
    revalidatePath(`/admin/exams/${examId}`);
  }
  revalidatePath("/exams");
  revalidatePath("/home");
}

export async function createExamAction(input: {
  classId: string;
  title: string;
  opensAtColombo: string;
  closesAtColombo: string;
  durationMinutes: number;
}): Promise<ExamActionResult> {
  await requireAdmin();

  const parsed = validateExamScheduleInput(input);
  if ("error" in parsed) {
    return { ok: false, error: parsed.error };
  }

  const supabase = await createClient();

  const { data: cls, error: classErr } = await supabase
    .from("classes")
    .select("id")
    .eq("id", parsed.classId)
    .maybeSingle();

  if (classErr || !cls) {
    return { ok: false, error: "Selected class does not exist." };
  }

  const { data: created, error } = await supabase
    .from("exams")
    .insert({
      class_id: parsed.classId,
      title: parsed.title,
      opens_at: parsed.opensAtUtc,
      closes_at: parsed.closesAtUtc,
      duration_minutes: parsed.durationMinutes,
      is_published: false,
    })
    .select("id")
    .single<{ id: string }>();

  if (error || !created) {
    return {
      ok: false,
      error: "Could not create exam. Please check your inputs and try again.",
    };
  }

  revalidateExamPaths(created.id);

  return {
    ok: true,
    error: null,
    examId: created.id,
    message: "Draft exam created.",
  };
}

export async function updateExamAction(
  examId: string,
  input: {
    classId: string;
    title: string;
    opensAtColombo: string;
    closesAtColombo: string;
    durationMinutes: number;
  }
): Promise<ExamActionResult> {
  await requireAdmin();

  if (!isValidUuid(examId)) {
    return { ok: false, error: "Invalid exam identifier." };
  }

  const parsed = validateExamScheduleInput(input);
  if ("error" in parsed) {
    return { ok: false, error: parsed.error };
  }

  const supabase = await createClient();

  const [examRes, attemptsRes] = await Promise.all([
    supabase
      .from("exams")
      .select("id, is_published, opens_at, closes_at")
      .eq("id", examId)
      .maybeSingle<{
        id: string;
        is_published: boolean;
        opens_at: string;
        closes_at: string;
      }>(),
    supabase
      .from("attempts")
      .select("id", { count: "exact", head: true })
      .eq("exam_id", examId),
  ]);

  if (examRes.error || !examRes.data) {
    return { ok: false, error: "Exam not found." };
  }

  if (attemptsRes.error) {
    return { ok: false, error: "Unable to verify attempt status." };
  }

  const lockState = getExamLockState(
    examRes.data,
    attemptsRes.count ?? 0,
    Date.now()
  );

  if (!lockState.canEditSchedule) {
    return {
      ok: false,
      error:
        lockState.scheduleLockReason ??
        "Exam times cannot be modified right now.",
    };
  }

  const { error: updateError } = await supabase
    .from("exams")
    .update({
      class_id: parsed.classId,
      title: parsed.title,
      opens_at: parsed.opensAtUtc,
      closes_at: parsed.closesAtUtc,
      duration_minutes: parsed.durationMinutes,
    })
    .eq("id", examId);

  if (updateError) {
    return {
      ok: false,
      error: "Could not save exam schedule changes. Please try again.",
    };
  }

  revalidateExamPaths(examId);

  return {
    ok: true,
    error: null,
    message: "Exam settings saved.",
  };
}

export async function setExamPublishedAction(
  examId: string,
  nextPublished: boolean
): Promise<ExamActionResult> {
  await requireAdmin();

  if (!isValidUuid(examId)) {
    return { ok: false, error: "Invalid exam identifier." };
  }

  const supabase = await createClient();

  const [examRes, questionsRes, attemptsRes] = await Promise.all([
    supabase
      .from("exams")
      .select("id, is_published, opens_at, closes_at")
      .eq("id", examId)
      .maybeSingle<{
        id: string;
        is_published: boolean;
        opens_at: string;
        closes_at: string;
      }>(),
    supabase
      .from("questions")
      .select("id", { count: "exact", head: true })
      .eq("exam_id", examId),
    supabase
      .from("attempts")
      .select("id", { count: "exact", head: true })
      .eq("exam_id", examId),
  ]);

  if (examRes.error || !examRes.data) {
    return { ok: false, error: "Exam not found." };
  }

  if (questionsRes.error || attemptsRes.error) {
    return { ok: false, error: "Unable to verify exam readiness." };
  }

  const questionCount = questionsRes.count ?? 0;
  const attemptCount = attemptsRes.count ?? 0;

  if (nextPublished) {
    if (questionCount === 0) {
      return {
        ok: false,
        error: "Add at least one question before publishing this exam.",
      };
    }
  } else {
    const lockState = getExamLockState(examRes.data, attemptCount, Date.now());
    if (!lockState.canUnpublish) {
      return {
        ok: false,
        error:
          lockState.unpublishLockReason ??
          "Cannot unpublish this exam.",
      };
    }
  }

  const { error: updateError } = await supabase
    .from("exams")
    .update({ is_published: nextPublished })
    .eq("id", examId);

  if (updateError) {
    return {
      ok: false,
      error: "Could not update publish status. Please try again.",
    };
  }

  revalidateExamPaths(examId);

  return {
    ok: true,
    error: null,
    message: nextPublished
      ? "Exam published to enrolled students."
      : "Exam moved back to Draft.",
  };
}

export async function deleteExamAction(
  examId: string
): Promise<ExamActionResult> {
  await requireAdmin();

  if (!isValidUuid(examId)) {
    return { ok: false, error: "Invalid exam identifier." };
  }

  const supabase = await createClient();

  const [examRes, attemptsRes] = await Promise.all([
    supabase
      .from("exams")
      .select("id, is_published, opens_at, closes_at")
      .eq("id", examId)
      .maybeSingle<{
        id: string;
        is_published: boolean;
        opens_at: string;
        closes_at: string;
      }>(),
    supabase
      .from("attempts")
      .select("id", { count: "exact", head: true })
      .eq("exam_id", examId),
  ]);

  if (examRes.error || !examRes.data) {
    return { ok: false, error: "Exam not found." };
  }

  if (attemptsRes.error) {
    return { ok: false, error: "Unable to check exam attempts." };
  }

  const lockState = getExamLockState(
    examRes.data,
    attemptsRes.count ?? 0,
    Date.now()
  );

  if (!lockState.canDelete) {
    return {
      ok: false,
      error:
        lockState.deleteLockReason ??
        "Only draft exams with no attempts can be deleted.",
    };
  }

  const { error: deleteError } = await supabase
    .from("exams")
    .delete()
    .eq("id", examId);

  if (deleteError) {
    return {
      ok: false,
      error: "Could not delete exam. Please try again.",
    };
  }

  revalidateExamPaths();

  return { ok: true, error: null };
}

function mapRpcError(message: string): string {
  if (message.includes("Could not find the function")) {
    return "Run migration 20261213000005_admin_exam_questions_rpc.sql in the Supabase SQL Editor first.";
  }
  return message;
}

export async function saveSingleQuestionAction(
  examId: string,
  questionId: string | null,
  draft: QuestionDraftInput
): Promise<ExamActionResult> {
  await requireAdmin();

  if (!isValidUuid(examId)) {
    return { ok: false, error: "Invalid exam identifier." };
  }

  if (questionId !== null && !isValidUuid(questionId)) {
    return { ok: false, error: "Invalid question identifier." };
  }

  const validated = validateQuestionPayload(draft);
  if ("error" in validated) {
    return { ok: false, error: validated.error };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_save_exam_question", {
    p_exam_id: examId,
    p_question_id: questionId,
    p_question_text: validated.question_text,
    p_option_a: validated.option_a,
    p_option_b: validated.option_b,
    p_option_c: validated.option_c,
    p_option_d: validated.option_d,
    p_correct_option: validated.correct_option,
  });

  if (error) {
    return {
      ok: false,
      error: mapRpcError(error.message),
    };
  }

  revalidateExamPaths(examId);

  return {
    ok: true,
    error: null,
    message: questionId ? "Question updated." : "Question added.",
  };
}

export async function deleteSingleQuestionAction(
  examId: string,
  questionId: string
): Promise<ExamActionResult> {
  await requireAdmin();

  if (!isValidUuid(examId) || !isValidUuid(questionId)) {
    return { ok: false, error: "Invalid exam or question identifier." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_delete_exam_question", {
    p_exam_id: examId,
    p_question_id: questionId,
  });

  if (error) {
    return {
      ok: false,
      error: mapRpcError(error.message),
    };
  }

  revalidateExamPaths(examId);

  return { ok: true, error: null };
}

export async function bulkImportQuestionsAction(
  examId: string,
  mode: "replace" | "append",
  rows: QuestionDraftInput[]
): Promise<ExamActionResult> {
  await requireAdmin();

  if (!isValidUuid(examId)) {
    return { ok: false, error: "Invalid exam identifier." };
  }

  if (mode !== "replace" && mode !== "append") {
    return { ok: false, error: "Invalid import mode." };
  }

  if (!Array.isArray(rows) || rows.length === 0) {
    return { ok: false, error: "No questions provided to import." };
  }

  if (rows.length > 500) {
    return { ok: false, error: "Cannot import more than 500 questions at once." };
  }

  const sanitized: QuestionDraftInput[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row) continue;
    const validated = validateQuestionPayload(row, `Question ${i + 1}`);
    if ("error" in validated) {
      return { ok: false, error: validated.error };
    }
    sanitized.push(validated);
  }

  const supabase = await createClient();
  const { data: importedCount, error } = await supabase.rpc(
    "admin_import_exam_questions",
    {
      p_exam_id: examId,
      p_mode: mode,
      p_questions: sanitized,
    }
  );

  if (error) {
    return {
      ok: false,
      error: mapRpcError(error.message),
    };
  }

  revalidateExamPaths(examId);

  const count = typeof importedCount === "number" ? importedCount : sanitized.length;

  return {
    ok: true,
    error: null,
    message:
      mode === "replace"
        ? `Replaced exam questions with ${count} imported ${count === 1 ? "question" : "questions"}.`
        : `Added ${count} imported ${count === 1 ? "question" : "questions"}.`,
  };
}
