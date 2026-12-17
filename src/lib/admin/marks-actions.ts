"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin, requireStaff } from "@/lib/auth/session";
import { parseDbError, type DbErrorInput } from "@/lib/errors/db-errors";
import { logError } from "@/lib/log";
import { createClient } from "@/lib/supabase/server";
import { isValidUuid } from "@/lib/utils/uuid";

export interface MarksActionResult {
  ok: boolean;
  error: string | null;
  message?: string;
}

export interface PaperEntryInput {
  studentId: string;
  studentLabel: string;
  marks: string;
  absent?: boolean;
}

function validatePaperMeta(
  rawTitle: string,
  rawDate: string,
  rawMaxMarks: number
): { title: string; examDate: string; maxMarks: number } | { error: string } {
  const title = rawTitle.trim();
  if (title.length < 2) {
    return { error: "Paper exam title must be at least 2 characters." };
  }
  if (title.length > 160) {
    return { error: "Paper exam title cannot exceed 160 characters." };
  }

  const examDate = rawDate.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(examDate);
  if (!match) {
    return { error: "Enter a valid exam date." };
  }

  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() + 1 !== m ||
    check.getUTCDate() !== d
  ) {
    return { error: "Enter a valid calendar date." };
  }

  if (!Number.isFinite(rawMaxMarks) || rawMaxMarks <= 0 || rawMaxMarks > 9999.99) {
    return { error: "Maximum marks must be between 1 and 9999.99." };
  }

  return {
    title,
    examDate,
    maxMarks: Math.round(rawMaxMarks * 100) / 100,
  };
}

function parseMarkValue(
  raw: string,
  maxMarks: number,
  studentLabel: string
): { value: number | null } | { error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { value: null };
  }

  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0 || num > maxMarks) {
    return {
      error: `${studentLabel}: marks must be between 0 and ${maxMarks}.`,
    };
  }

  return { value: Math.round(num * 100) / 100 };
}

function mapPaperRpcError(error: DbErrorInput, fallback: string): string {
  if (error.code === "23505") {
    return "A paper exam with this title and date already exists for this class.";
  }
  const parsed = parseDbError(error);
  return parsed.code === "UNKNOWN" ? fallback : parsed.message;
}

function revalidateAllMarksPaths() {
  revalidatePath("/admin/marks");
  revalidatePath("/admin/students");
  revalidatePath("/marks");
  revalidatePath("/home");
}

export async function reopenAttemptAction(
  attemptId: string,
  extraMinutes: number
): Promise<MarksActionResult> {
  await requireAdmin();

  if (!isValidUuid(attemptId)) {
    return { ok: false, error: "Invalid attempt identifier." };
  }

  if (
    !Number.isInteger(extraMinutes) ||
    extraMinutes < 1 ||
    extraMinutes > 600
  ) {
    return {
      ok: false,
      error: "Extra minutes must be a whole number between 1 and 600.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("reopen_attempt", {
    p_attempt_id: attemptId,
    p_extra_minutes: extraMinutes,
  });

  if (error) {
    await logError("admin.marks.reopenAttempt", error, {
      attemptId,
      extraMinutes,
    });
    return {
      ok: false,
      error: parseDbError(error).message,
    };
  }

  revalidateAllMarksPaths();
  revalidatePath("/exams");
  revalidatePath(`/exams/${attemptId}`);
  revalidatePath(`/exams/${attemptId}/result`);

  return {
    ok: true,
    error: null,
    message: `Attempt reopened for ${extraMinutes} ${extraMinutes === 1 ? "minute" : "minutes"}.`,
  };
}

export async function createPaperExamMarksAction(input: {
  classId: string;
  title: string;
  examDate: string;
  maxMarks?: number;
  entries: PaperEntryInput[];
}): Promise<MarksActionResult> {
  await requireStaff();

  if (!isValidUuid(input.classId)) {
    return { ok: false, error: "Select a valid class." };
  }

  const meta = validatePaperMeta(
    input.title,
    input.examDate,
    input.maxMarks ?? 100
  );
  if ("error" in meta) {
    return { ok: false, error: meta.error };
  }

  const rpcEntries: Array<{
    student_id: string;
    status: "present" | "absent";
    marks: number | null;
  }> = [];

  for (const entry of input.entries) {
    if (!isValidUuid(entry.studentId)) {
      return { ok: false, error: "Invalid student identifier." };
    }

    if (entry.absent) {
      rpcEntries.push({
        student_id: entry.studentId,
        status: "absent",
        marks: null,
      });
      continue;
    }

    const parsed = parseMarkValue(entry.marks, meta.maxMarks, entry.studentLabel);
    if ("error" in parsed) {
      return { ok: false, error: parsed.error };
    }
    if (parsed.value !== null) {
      rpcEntries.push({
        student_id: entry.studentId,
        status: "present",
        marks: parsed.value,
      });
    }
  }

  if (rpcEntries.length === 0) {
    return {
      ok: false,
      error: `Enter marks (0 to ${meta.maxMarks}) or mark Absent for at least one student before saving.`,
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_save_paper_exam", {
    p_paper_exam_id: null,
    p_class_id: input.classId,
    p_title: meta.title,
    p_exam_date: meta.examDate,
    p_max_marks: meta.maxMarks,
    p_entries: rpcEntries,
  });

  if (error) {
    await logError("admin.marks.createPaperExam", error, {
      classId: input.classId,
      entryCount: rpcEntries.length,
    });
    return {
      ok: false,
      error: mapPaperRpcError(
        error,
        "Could not save paper marks. Please check your inputs and try again."
      ),
    };
  }

  revalidateAllMarksPaths();

  return {
    ok: true,
    error: null,
    message: `Saved marks for ${rpcEntries.length} ${rpcEntries.length === 1 ? "student" : "students"}.`,
  };
}

export async function updatePaperExamMarksAction(input: {
  paperExamId: string;
  classId: string;
  title: string;
  examDate: string;
  maxMarks?: number;
  entries: Array<PaperEntryInput & { markId: string | null }>;
}): Promise<MarksActionResult> {
  await requireStaff();

  if (!isValidUuid(input.paperExamId) || !isValidUuid(input.classId)) {
    return { ok: false, error: "Invalid paper exam or class identifier." };
  }

  const meta = validatePaperMeta(
    input.title,
    input.examDate,
    input.maxMarks ?? 100
  );
  if ("error" in meta) {
    return { ok: false, error: meta.error };
  }

  const rpcEntries: Array<{
    student_id: string;
    status: "present" | "absent" | "remove";
    marks: number | null;
  }> = [];
  let activeEntryCount = 0;

  for (const entry of input.entries) {
    if (!isValidUuid(entry.studentId)) {
      return { ok: false, error: "Invalid student identifier." };
    }

    if (entry.absent) {
      activeEntryCount += 1;
      rpcEntries.push({
        student_id: entry.studentId,
        status: "absent",
        marks: null,
      });
      continue;
    }

    const parsed = parseMarkValue(entry.marks, meta.maxMarks, entry.studentLabel);
    if ("error" in parsed) {
      return { ok: false, error: parsed.error };
    }

    if (parsed.value !== null) {
      activeEntryCount += 1;
      rpcEntries.push({
        student_id: entry.studentId,
        status: "present",
        marks: parsed.value,
      });
    } else if (entry.markId) {
      rpcEntries.push({
        student_id: entry.studentId,
        status: "remove",
        marks: null,
      });
    }
  }

  if (activeEntryCount === 0) {
    return {
      ok: false,
      error:
        "At least one student must have marks or be marked Absent. Use Delete if you want to remove this paper exam.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_save_paper_exam", {
    p_paper_exam_id: input.paperExamId,
    p_class_id: input.classId,
    p_title: meta.title,
    p_exam_date: meta.examDate,
    p_max_marks: meta.maxMarks,
    p_entries: rpcEntries,
  });

  if (error) {
    await logError("admin.marks.updatePaperExam", error, {
      paperExamId: input.paperExamId,
      classId: input.classId,
    });
    return {
      ok: false,
      error: mapPaperRpcError(error, "Could not update paper exam marks."),
    };
  }

  revalidateAllMarksPaths();

  return {
    ok: true,
    error: null,
    message: `Updated "${meta.title}".`,
  };
}

export async function deletePaperExamMarksAction(
  paperExamId: string
): Promise<MarksActionResult> {
  await requireStaff();

  if (!isValidUuid(paperExamId)) {
    return { ok: false, error: "Invalid paper exam identifier." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_delete_paper_exam", {
    p_id: paperExamId,
  });

  if (error) {
    await logError("admin.marks.deletePaperExam", error, { paperExamId });
    return {
      ok: false,
      error: mapPaperRpcError(
        error,
        "Could not delete paper exam marks. Please try again."
      ),
    };
  }

  revalidateAllMarksPaths();

  return { ok: true, error: null };
}
