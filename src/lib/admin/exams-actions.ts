"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin, requireStaff } from "@/lib/auth/session";
import { parseDbError, type DbErrorInput } from "@/lib/errors/db-errors";
import type { McqOption } from "@/lib/exams/status";
import { logError } from "@/lib/log";
import { sendPushToClassStudents } from "@/lib/notifications/web-push";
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
  question_image_path?: string | null;
  option_a_image_path?: string | null;
  option_b_image_path?: string | null;
  option_c_image_path?: string | null;
  option_d_image_path?: string | null;
}

export interface QuestionImageUploadTokenResult {
  ok: boolean;
  error: string | null;
  objectKey?: string;
  path?: string;
  token?: string;
}

export interface QuestionImageFinalizeResult {
  ok: boolean;
  error: string | null;
  path?: string;
  signedUrl?: string;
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
  if (question_text.length > 2000) {
    return { error: `${prefix}Question text cannot exceed 2000 characters.` };
  }
  if (!option_a) return { error: `${prefix}Option A is required.` };
  if (option_a.length > 500) {
    return { error: `${prefix}Option A cannot exceed 500 characters.` };
  }
  if (!option_b) return { error: `${prefix}Option B is required.` };
  if (option_b.length > 500) {
    return { error: `${prefix}Option B cannot exceed 500 characters.` };
  }
  if (!option_c) return { error: `${prefix}Option C is required.` };
  if (option_c.length > 500) {
    return { error: `${prefix}Option C cannot exceed 500 characters.` };
  }
  if (!option_d) return { error: `${prefix}Option D is required.` };
  if (option_d.length > 500) {
    return { error: `${prefix}Option D cannot exceed 500 characters.` };
  }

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
  await requireStaff();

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
    if (classErr) {
      await logError("admin.exams.create.classCheck", classErr, {
        classId: parsed.classId,
      });
    }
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
    if (error) {
      await logError("admin.exams.create", error, { classId: parsed.classId });
    }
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

export interface KeyCorrectionResult {
  ok: boolean;
  error: string | null;
  attemptsAffected?: number;
  resultsChanged?: number;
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
  await requireStaff();

  if (!isValidUuid(examId)) {
    return { ok: false, error: "Invalid exam identifier." };
  }

  const parsed = validateExamScheduleInput(input);
  if ("error" in parsed) {
    return { ok: false, error: parsed.error };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_update_exam", {
    p_exam_id: examId,
    p_class_id: parsed.classId,
    p_title: parsed.title,
    p_opens_at: parsed.opensAtUtc,
    p_closes_at: parsed.closesAtUtc,
    p_duration_minutes: parsed.durationMinutes,
  });

  if (error) {
    await logError("admin.exams.update", error, { examId });
    return { ok: false, error: mapRpcError(error) };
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
  await requireStaff();

  if (!isValidUuid(examId)) {
    return { ok: false, error: "Invalid exam identifier." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_exam_published", {
    p_exam_id: examId,
    p_published: nextPublished,
  });

  if (error) {
    await logError("admin.exams.setPublished", error, { examId, nextPublished });
    return { ok: false, error: mapRpcError(error) };
  }

  revalidateExamPaths(examId);

  if (nextPublished) {
    const { data: examRow } = await supabase
      .from("exams")
      .select("class_id, title")
      .eq("id", examId)
      .maybeSingle();

    if (examRow?.class_id && examRow?.title) {
      void sendPushToClassStudents(examRow.class_id, {
        title: "Exam scheduled",
        body: examRow.title,
        url: "/exams",
      });
    }
  }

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
  await requireStaff();

  if (!isValidUuid(examId)) {
    return { ok: false, error: "Invalid exam identifier." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_delete_exam", {
    p_exam_id: examId,
  });

  if (error) {
    await logError("admin.exams.delete", error, { examId });
    return { ok: false, error: mapRpcError(error) };
  }

  revalidateExamPaths();

  return { ok: true, error: null };
}

export async function correctAnswerKeyAction(
  examId: string,
  questionId: string,
  newOption: McqOption,
  reason: string
): Promise<KeyCorrectionResult> {
  await requireAdmin();

  if (!isValidUuid(examId) || !isValidUuid(questionId)) {
    return { ok: false, error: "Invalid exam or question identifier." };
  }

  if (!["A", "B", "C", "D"].includes(newOption)) {
    return { ok: false, error: "Select a valid option (A, B, C, or D)." };
  }

  if (reason.trim().length < 2) {
    return { ok: false, error: "Enter a brief reason for this key correction." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_correct_answer_key", {
    p_question_id: questionId,
    p_new_option: newOption,
    p_reason: reason.trim(),
  });

  if (error) {
    await logError("admin.exams.correctKey", error, { examId, questionId });
    return { ok: false, error: mapRpcError(error) };
  }

  const payload = (data ?? {}) as {
    attempts_affected?: number;
    results_changed?: number;
  };

  revalidateExamPaths(examId);
  revalidatePath("/admin/marks");
  revalidatePath("/marks");
  revalidatePath("/home");

  return {
    ok: true,
    error: null,
    attemptsAffected: payload.attempts_affected ?? 0,
    resultsChanged: payload.results_changed ?? 0,
  };
}

export async function voidQuestionAction(
  examId: string,
  questionId: string,
  policy: "award_all" | "exclude"
): Promise<KeyCorrectionResult> {
  await requireAdmin();

  if (!isValidUuid(examId) || !isValidUuid(questionId)) {
    return { ok: false, error: "Invalid exam or question identifier." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_void_question", {
    p_question_id: questionId,
    p_policy: policy,
  });

  if (error) {
    await logError("admin.exams.voidQuestion", error, {
      examId,
      questionId,
      policy,
    });
    return { ok: false, error: mapRpcError(error) };
  }

  const payload = (data ?? {}) as {
    attempts_affected?: number;
    results_changed?: number;
  };

  revalidateExamPaths(examId);
  revalidatePath("/admin/marks");
  revalidatePath("/marks");
  revalidatePath("/home");

  return {
    ok: true,
    error: null,
    attemptsAffected: payload.attempts_affected ?? 0,
    resultsChanged: payload.results_changed ?? 0,
  };
}

function mapRpcError(error: DbErrorInput): string {
  if (error.code === "PGRST202") {
    return "Run migration 20261213000005_admin_exam_questions_rpc.sql in the Supabase SQL Editor first.";
  }
  return parseDbError(error).message;
}

export async function saveSingleQuestionAction(
  examId: string,
  questionId: string | null,
  draft: QuestionDraftInput
): Promise<ExamActionResult> {
  await requireStaff();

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
    p_question_image_path: draft.question_image_path?.trim() || null,
    p_option_a_image_path: draft.option_a_image_path?.trim() || null,
    p_option_b_image_path: draft.option_b_image_path?.trim() || null,
    p_option_c_image_path: draft.option_c_image_path?.trim() || null,
    p_option_d_image_path: draft.option_d_image_path?.trim() || null,
  });

  if (error) {
    await logError("admin.exams.saveQuestion", error, {
      examId,
      questionId: questionId ?? "new",
    });
    return {
      ok: false,
      error: mapRpcError(error),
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
  await requireStaff();

  if (!isValidUuid(examId) || !isValidUuid(questionId)) {
    return { ok: false, error: "Invalid exam or question identifier." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_delete_exam_question", {
    p_exam_id: examId,
    p_question_id: questionId,
  });

  if (error) {
    await logError("admin.exams.deleteQuestion", error, { examId, questionId });
    return {
      ok: false,
      error: mapRpcError(error),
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
  await requireStaff();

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
    await logError("admin.exams.bulkImportQuestions", error, {
      examId,
      mode,
      rowCount: sanitized.length,
    });
    return {
      ok: false,
      error: mapRpcError(error),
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


export async function extendAttemptAction(
  examId: string,
  attemptId: string,
  minutes: number
): Promise<ExamActionResult> {
  await requireAdmin();

  if (!isValidUuid(examId) || !isValidUuid(attemptId)) {
    return { ok: false, error: "Invalid exam or attempt identifier." };
  }

  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180) {
    return {
      ok: false,
      error: "Extension minutes must be a whole number between 1 and 180.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_extend_attempt", {
    p_attempt_id: attemptId,
    p_minutes: minutes,
  });

  if (error) {
    await logError("admin.exams.extendAttempt", error, {
      examId,
      attemptId,
      minutes,
    });
    return { ok: false, error: mapRpcError(error) };
  }

  revalidateExamPaths(examId);
  revalidatePath(`/admin/exams/${examId}/live`);
  revalidatePath("/admin/marks");
  revalidatePath(`/exams/${attemptId}`);

  return {
    ok: true,
    error: null,
    message: `Extended attempt by ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`,
  };
}

export async function forceSubmitAttemptAction(
  examId: string,
  attemptId: string
): Promise<ExamActionResult> {
  await requireAdmin();

  if (!isValidUuid(examId) || !isValidUuid(attemptId)) {
    return { ok: false, error: "Invalid exam or attempt identifier." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_force_submit_attempt", {
    p_attempt_id: attemptId,
  });

  if (error) {
    await logError("admin.exams.forceSubmitAttempt", error, {
      examId,
      attemptId,
    });
    return { ok: false, error: mapRpcError(error) };
  }

  revalidateExamPaths(examId);
  revalidatePath(`/admin/exams/${examId}/live`);
  revalidatePath("/admin/marks");
  revalidatePath(`/exams/${attemptId}`);
  revalidatePath(`/exams/${attemptId}/result`);
  revalidatePath("/marks");

  return {
    ok: true,
    error: null,
    message: "Attempt force-submitted and graded.",
  };
}


const QUESTION_MEDIA_BUCKET = "question-media";
const MAX_QUESTION_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

function detectImageTypeFromMagic(
  bytes: Uint8Array
): "image/jpeg" | "image/png" | "image/webp" | null {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

export async function createQuestionImageUploadAction(
  examId: string,
  ext: "jpg" | "png" | "webp",
  fileSize: number
): Promise<QuestionImageUploadTokenResult> {
  await requireStaff();

  if (!isValidUuid(examId)) {
    return { ok: false, error: "Invalid exam identifier." };
  }

  if (!["jpg", "png", "webp"].includes(ext)) {
    return { ok: false, error: "Only JPEG, PNG, and WebP images are allowed." };
  }

  if (
    !Number.isFinite(fileSize) ||
    fileSize < 1 ||
    fileSize > MAX_QUESTION_IMAGE_BYTES
  ) {
    return { ok: false, error: "Image must be between 1 byte and 2 MB." };
  }

  const objectKey = `${examId}/${crypto.randomUUID()}.${ext}`;
  const supabase = await createClient();

  const { data: signed, error } = await supabase.storage
    .from(QUESTION_MEDIA_BUCKET)
    .createSignedUploadUrl(objectKey);

  if (error || !signed) {
    await logError("admin.exams.questionImage.signUpload", error, { examId });
    return {
      ok: false,
      error: "Could not prepare image upload. Ensure migration 19 is applied.",
    };
  }

  return {
    ok: true,
    error: null,
    objectKey,
    path: signed.path,
    token: signed.token,
  };
}

export async function finalizeQuestionImageAction(
  examId: string,
  objectKey: string
): Promise<QuestionImageFinalizeResult> {
  await requireStaff();

  if (!isValidUuid(examId)) {
    return { ok: false, error: "Invalid exam identifier." };
  }

  const expectedPrefix = `${examId}/`;
  if (
    !objectKey.startsWith(expectedPrefix) ||
    objectKey.includes("..") ||
    !/\.(jpg|png|webp)$/i.test(objectKey)
  ) {
    return { ok: false, error: "Invalid image path." };
  }

  const baseName = objectKey.slice(expectedPrefix.length);
  if (!baseName || baseName.includes("/")) {
    return { ok: false, error: "Invalid image path." };
  }

  const supabase = await createClient();
  const cleanup = async () => {
    await supabase.storage.from(QUESTION_MEDIA_BUCKET).remove([objectKey]);
  };

  const { data: listed, error: listErr } = await supabase.storage
    .from(QUESTION_MEDIA_BUCKET)
    .list(examId, { search: baseName, limit: 10 });

  const fileEntry = listed?.find((item) => item.name === baseName);
  const rawSize = (fileEntry?.metadata as { size?: unknown } | null)?.size;
  const actualSize = typeof rawSize === "number" ? rawSize : Number(rawSize);

  if (
    listErr ||
    !fileEntry ||
    !Number.isFinite(actualSize) ||
    actualSize < 12 ||
    actualSize > MAX_QUESTION_IMAGE_BYTES
  ) {
    await cleanup();
    return {
      ok: false,
      error: "Uploaded image could not be verified or exceeds 2 MB.",
    };
  }

  const { data: signedRead, error: signErr } = await supabase.storage
    .from(QUESTION_MEDIA_BUCKET)
    .createSignedUrl(objectKey, 300);

  if (signErr || !signedRead?.signedUrl) {
    await cleanup();
    return { ok: false, error: "Could not verify uploaded image." };
  }

  try {
    const headRes = await fetch(signedRead.signedUrl, {
      headers: { Range: "bytes=0-15" },
    });
    if (!headRes.ok) {
      await cleanup();
      return { ok: false, error: "Could not verify uploaded image bytes." };
    }
    const bytes = new Uint8Array(await headRes.arrayBuffer());
    if (!detectImageTypeFromMagic(bytes)) {
      await cleanup();
      return {
        ok: false,
        error: "File is not a valid JPEG, PNG, or WebP image.",
      };
    }
  } catch {
    await cleanup();
    return { ok: false, error: "Could not verify uploaded image bytes." };
  }

  return {
    ok: true,
    error: null,
    path: objectKey,
    signedUrl: signedRead.signedUrl,
  };
}
