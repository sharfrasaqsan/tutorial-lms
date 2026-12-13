"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { isValidUuid } from "@/lib/utils/uuid";

export interface ClassActionResult {
  ok: boolean;
  error: string | null;
  message?: string;
}

function validateClassFields(
  rawName: string,
  rawYear: number
): { name: string; academicYear: number } | { error: string } {
  const name = rawName.trim();
  if (name.length < 2) {
    return { error: "Class name must be at least 2 characters." };
  }
  if (name.length > 120) {
    return { error: "Class name cannot exceed 120 characters." };
  }
  if (
    !Number.isInteger(rawYear) ||
    rawYear < 2000 ||
    rawYear > 2100
  ) {
    return { error: "Enter a valid academic year between 2000 and 2100." };
  }
  return { name, academicYear: rawYear };
}

export async function createClassAction(
  _prevState: ClassActionResult,
  formData: FormData
): Promise<ClassActionResult> {
  await requireAdmin();

  const rawName = formData.get("name");
  const rawYear = formData.get("academicYear");

  const parsed = validateClassFields(
    typeof rawName === "string" ? rawName : "",
    typeof rawYear === "string" ? Number(rawYear.trim()) : Number.NaN
  );

  if ("error" in parsed) {
    return { ok: false, error: parsed.error };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("classes").insert({
    name: parsed.name,
    academic_year: parsed.academicYear,
  });

  if (error) {
    return {
      ok: false,
      error: "Could not create class. Please check your input and try again.",
    };
  }

  revalidatePath("/admin/classes");
  revalidatePath("/admin/students");

  return {
    ok: true,
    error: null,
    message: `Created "${parsed.name}" (${parsed.academicYear}).`,
  };
}

export async function updateClassAction(
  classId: string,
  rawName: string,
  rawYear: number
): Promise<ClassActionResult> {
  await requireAdmin();

  if (!isValidUuid(classId)) {
    return { ok: false, error: "Invalid class identifier." };
  }

  const parsed = validateClassFields(rawName, rawYear);
  if ("error" in parsed) {
    return { ok: false, error: parsed.error };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("classes")
    .update({
      name: parsed.name,
      academic_year: parsed.academicYear,
    })
    .eq("id", classId)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    return { ok: false, error: "Unable to rename class. Please try again." };
  }

  revalidatePath("/admin/classes");
  revalidatePath(`/admin/classes/${classId}`);
  revalidatePath("/admin/students");

  return { ok: true, error: null };
}

export async function deleteClassAction(
  classId: string
): Promise<ClassActionResult> {
  await requireAdmin();

  if (!isValidUuid(classId)) {
    return { ok: false, error: "Invalid class identifier." };
  }

  const supabase = await createClient();

  const { data: cls, error: fetchError } = await supabase
    .from("classes")
    .select("id, name")
    .eq("id", classId)
    .maybeSingle<{ id: string; name: string }>();

  if (fetchError || !cls) {
    return { ok: false, error: "Class not found." };
  }

  const { count: examCount, error: examError } = await supabase
    .from("exams")
    .select("id", { count: "exact", head: true })
    .eq("class_id", classId);

  if (examError) {
    return {
      ok: false,
      error: "Could not check whether this class has exams. Please try again.",
    };
  }

  if ((examCount ?? 0) > 0) {
    const noun = examCount === 1 ? "exam" : "exams";
    return {
      ok: false,
      error: `Cannot delete "${cls.name}" because it has ${examCount} ${noun}. Delete its exams first.`,
    };
  }

  const { error: deleteError } = await supabase
    .from("classes")
    .delete()
    .eq("id", classId);

  if (deleteError) {
    return {
      ok: false,
      error: "Could not delete class. Please try again.",
    };
  }

  revalidatePath("/admin/classes");
  revalidatePath("/admin/students");

  return { ok: true, error: null };
}

export async function enrollStudentsInClassAction(
  classId: string,
  studentIds: string[]
): Promise<ClassActionResult> {
  await requireAdmin();

  if (!isValidUuid(classId)) {
    return { ok: false, error: "Invalid class identifier." };
  }

  const uniqueIds = Array.from(new Set(studentIds)).filter(isValidUuid);
  if (uniqueIds.length === 0) {
    return { ok: false, error: "Select at least one active student to enroll." };
  }

  const supabase = await createClient();

  // Verify every selected profile is an active student
  const { data: validStudents, error: checkError } = await supabase
    .from("profiles")
    .select("id")
    .in("id", uniqueIds)
    .eq("role", "student")
    .eq("is_active", true);

  if (checkError || !validStudents || validStudents.length === 0) {
    return {
      ok: false,
      error: "No active students matched your selection.",
    };
  }

  const rows = validStudents.map((s) => ({
    class_id: classId,
    student_id: s.id,
  }));

  const { error: enrollError } = await supabase
    .from("enrollments")
    .upsert(rows, { onConflict: "class_id,student_id", ignoreDuplicates: true });

  if (enrollError) {
    return {
      ok: false,
      error: "Could not enroll selected students. Please try again.",
    };
  }

  revalidatePath(`/admin/classes/${classId}`);
  revalidatePath("/admin/classes");
  revalidatePath("/admin/students");

  return {
    ok: true,
    error: null,
    message: `Enrolled ${validStudents.length} ${validStudents.length === 1 ? "student" : "students"}.`,
  };
}

export async function removeStudentFromClassAction(
  classId: string,
  studentId: string
): Promise<ClassActionResult> {
  await requireAdmin();

  if (!isValidUuid(classId) || !isValidUuid(studentId)) {
    return { ok: false, error: "Invalid class or student identifier." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("enrollments")
    .delete()
    .eq("class_id", classId)
    .eq("student_id", studentId);

  if (error) {
    return {
      ok: false,
      error: "Could not remove student from class. Please try again.",
    };
  }

  revalidatePath(`/admin/classes/${classId}`);
  revalidatePath("/admin/classes");
  revalidatePath("/admin/students");

  return { ok: true, error: null };
}
