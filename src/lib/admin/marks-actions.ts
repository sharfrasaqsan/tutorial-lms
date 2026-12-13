"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { isValidUuid } from "@/lib/utils/uuid";

export interface MarksActionResult {
  ok: boolean;
  error: string | null;
  message?: string;
}

function validatePaperMeta(
  rawTitle: string,
  rawDate: string
): { title: string; examDate: string } | { error: string } {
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

  return { title, examDate };
}

function parseMarkValue(
  raw: string,
  studentLabel: string
): { value: number | null } | { error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { value: null };
  }

  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0 || num > 100) {
    return {
      error: `${studentLabel}: marks must be between 0 and 100.`,
    };
  }

  return { value: Math.round(num * 100) / 100 };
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
    return {
      ok: false,
      error: error.message || "Could not reopen attempt.",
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
  entries: Array<{ studentId: string; studentLabel: string; marks: string }>;
}): Promise<MarksActionResult> {
  await requireAdmin();

  if (!isValidUuid(input.classId)) {
    return { ok: false, error: "Select a valid class." };
  }

  const meta = validatePaperMeta(input.title, input.examDate);
  if ("error" in meta) {
    return { ok: false, error: meta.error };
  }

  const rowsToInsert: Array<{
    student_id: string;
    class_id: string;
    title: string;
    exam_date: string;
    marks: number;
  }> = [];

  for (const entry of input.entries) {
    if (!isValidUuid(entry.studentId)) {
      return { ok: false, error: "Invalid student identifier." };
    }
    const parsed = parseMarkValue(entry.marks, entry.studentLabel);
    if ("error" in parsed) {
      return { ok: false, error: parsed.error };
    }
    if (parsed.value !== null) {
      rowsToInsert.push({
        student_id: entry.studentId,
        class_id: input.classId,
        title: meta.title,
        exam_date: meta.examDate,
        marks: parsed.value,
      });
    }
  }

  if (rowsToInsert.length === 0) {
    return {
      ok: false,
      error: "Enter marks (0 to 100) for at least one student before saving.",
    };
  }

  const supabase = await createClient();

  // Prevent accidental duplicate paper-exam group with identical (class, title, date)
  const { count: existingCount, error: checkError } = await supabase
    .from("paper_marks")
    .select("id", { count: "exact", head: true })
    .eq("class_id", input.classId)
    .eq("title", meta.title)
    .eq("exam_date", meta.examDate);

  if (checkError) {
    return { ok: false, error: "Could not verify paper exam uniqueness." };
  }

  if ((existingCount ?? 0) > 0) {
    return {
      ok: false,
      error: `A paper exam titled "${meta.title}" on ${meta.examDate} already exists for this class. Edit it in the list below instead.`,
    };
  }

  const { error: insertError } = await supabase
    .from("paper_marks")
    .insert(rowsToInsert);

  if (insertError) {
    return {
      ok: false,
      error: "Could not save paper marks. Please check your inputs and try again.",
    };
  }

  revalidateAllMarksPaths();

  return {
    ok: true,
    error: null,
    message: `Saved marks for ${rowsToInsert.length} ${rowsToInsert.length === 1 ? "student" : "students"}.`,
  };
}

export async function updatePaperExamMarksAction(input: {
  classId: string;
  originalTitle: string;
  originalExamDate: string;
  title: string;
  examDate: string;
  entries: Array<{
    markId: string | null;
    studentId: string;
    studentLabel: string;
    marks: string;
  }>;
}): Promise<MarksActionResult> {
  await requireAdmin();

  if (!isValidUuid(input.classId)) {
    return { ok: false, error: "Invalid class identifier." };
  }

  const meta = validatePaperMeta(input.title, input.examDate);
  if ("error" in meta) {
    return { ok: false, error: meta.error };
  }

  const toUpdate: Array<{ id: string; marks: number }> = [];
  const toInsert: Array<{
    student_id: string;
    class_id: string;
    title: string;
    exam_date: string;
    marks: number;
  }> = [];
  const toDeleteIds: string[] = [];

  for (const entry of input.entries) {
    if (!isValidUuid(entry.studentId)) {
      return { ok: false, error: "Invalid student identifier." };
    }
    if (entry.markId !== null && !isValidUuid(entry.markId)) {
      return { ok: false, error: "Invalid mark record identifier." };
    }

    const parsed = parseMarkValue(entry.marks, entry.studentLabel);
    if ("error" in parsed) {
      return { ok: false, error: parsed.error };
    }

    if (entry.markId) {
      if (parsed.value === null) {
        toDeleteIds.push(entry.markId);
      } else {
        toUpdate.push({ id: entry.markId, marks: parsed.value });
      }
    } else if (parsed.value !== null) {
      toInsert.push({
        student_id: entry.studentId,
        class_id: input.classId,
        title: meta.title,
        exam_date: meta.examDate,
        marks: parsed.value,
      });
    }
  }

  if (toUpdate.length + toInsert.length === 0) {
    return {
      ok: false,
      error:
        "At least one student must have marks. Use Delete if you want to remove this paper exam.",
    };
  }

  const supabase = await createClient();

  if (toDeleteIds.length > 0) {
    const { error } = await supabase
      .from("paper_marks")
      .delete()
      .in("id", toDeleteIds);
    if (error) {
      return { ok: false, error: "Failed to remove cleared mark rows." };
    }
  }

  for (const item of toUpdate) {
    const { error } = await supabase
      .from("paper_marks")
      .update({
        title: meta.title,
        exam_date: meta.examDate,
        marks: item.marks,
      })
      .eq("id", item.id);
    if (error) {
      return { ok: false, error: "Failed to update paper marks." };
    }
  }

  if (toInsert.length > 0) {
    const { error } = await supabase.from("paper_marks").insert(toInsert);
    if (error) {
      return { ok: false, error: "Failed to add new student marks." };
    }
  }

  revalidateAllMarksPaths();

  return {
    ok: true,
    error: null,
    message: `Updated "${meta.title}".`,
  };
}

export async function deletePaperExamMarksAction(input: {
  classId: string;
  title: string;
  examDate: string;
}): Promise<MarksActionResult> {
  await requireAdmin();

  if (!isValidUuid(input.classId)) {
    return { ok: false, error: "Invalid class identifier." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("paper_marks")
    .delete()
    .eq("class_id", input.classId)
    .eq("title", input.title)
    .eq("exam_date", input.examDate);

  if (error) {
    return {
      ok: false,
      error: "Could not delete paper exam marks. Please try again.",
    };
  }

  revalidateAllMarksPaths();

  return { ok: true, error: null };
}
