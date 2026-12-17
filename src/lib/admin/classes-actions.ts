"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/session";
import { logError } from "@/lib/log";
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
    await logError("admin.classes.create", error, { academicYear: parsed.academicYear });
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
    if (error) {
      await logError("admin.classes.update", error, { classId });
    }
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
    if (fetchError) {
      await logError("admin.classes.delete.fetch", fetchError, { classId });
    }
    return { ok: false, error: "Class not found." };
  }

  const [examsRes, notesRes, marksRes] = await Promise.all([
    supabase
      .from("exams")
      .select("id", { count: "exact", head: true })
      .eq("class_id", classId),
    supabase
      .from("notes")
      .select("id", { count: "exact", head: true })
      .eq("class_id", classId),
    supabase
      .from("paper_marks")
      .select("id", { count: "exact", head: true })
      .eq("class_id", classId),
  ]);

  if (examsRes.error || notesRes.error || marksRes.error) {
    await logError(
      "admin.classes.delete.counts",
      examsRes.error ?? notesRes.error ?? marksRes.error,
      { classId }
    );
    return {
      ok: false,
      error: "Could not check whether this class has linked data. Please try again.",
    };
  }

  const examCount = examsRes.count ?? 0;
  const noteCount = notesRes.count ?? 0;
  const markCount = marksRes.count ?? 0;

  const blockers: string[] = [];
  if (examCount > 0) {
    blockers.push(`${examCount} ${examCount === 1 ? "exam" : "exams"}`);
  }
  if (noteCount > 0) {
    blockers.push(`${noteCount} ${noteCount === 1 ? "note" : "notes"}`);
  }
  if (markCount > 0) {
    blockers.push(
      `${markCount} ${markCount === 1 ? "paper mark" : "paper marks"}`
    );
  }

  if (blockers.length > 0) {
    const joined =
      blockers.length === 1
        ? blockers[0]
        : blockers.length === 2
          ? `${blockers[0]} and ${blockers[1]}`
          : `${blockers.slice(0, -1).join(", ")}, and ${blockers[blockers.length - 1]}`;
    return {
      ok: false,
      error: `This class has ${joined}. Archive it instead, or delete those first.`,
    };
  }

  const { error: deleteError } = await supabase
    .from("classes")
    .delete()
    .eq("id", classId);

  if (deleteError) {
    await logError("admin.classes.delete", deleteError, { classId });
    return {
      ok: false,
      error: "Could not delete class. Please try again.",
    };
  }

  const { error: auditError } = await supabase.rpc("write_audit", {
    p_action: "class.delete",
    p_entity: "classes",
    p_entity_id: classId,
    p_before: { id: cls.id, name: cls.name },
    p_after: null,
  });
  if (auditError) {
    await logError("admin.classes.delete.audit", auditError, { classId });
  }

  revalidatePath("/admin/classes");
  revalidatePath("/admin/students");
  revalidatePath("/admin/notes");
  revalidatePath("/admin/exams");

  return { ok: true, error: null };
}

async function setClassArchived(
  classId: string,
  isArchived: boolean
): Promise<ClassActionResult> {
  await requireAdmin();

  if (!isValidUuid(classId)) {
    return { ok: false, error: "Invalid class identifier." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("classes")
    .update({ is_archived: isArchived })
    .eq("id", classId)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    if (error) {
      await logError("admin.classes.archive", error, { classId, isArchived });
    }
    return {
      ok: false,
      error: isArchived
        ? "Could not archive class. Please try again."
        : "Could not unarchive class. Please try again.",
    };
  }

  const { error: auditError } = await supabase.rpc("write_audit", {
    p_action: isArchived ? "class.archive" : "class.unarchive",
    p_entity: "classes",
    p_entity_id: classId,
    p_before: { is_archived: !isArchived },
    p_after: { is_archived: isArchived },
  });
  if (auditError) {
    await logError("admin.classes.archive.audit", auditError, { classId });
  }

  revalidatePath("/admin/classes");
  revalidatePath(`/admin/classes/${classId}`);
  revalidatePath("/admin/students");
  revalidatePath("/admin/notes");
  revalidatePath("/admin/exams");

  return {
    ok: true,
    error: null,
    message: isArchived ? "Class archived." : "Class restored.",
  };
}

export async function archiveClassAction(
  classId: string
): Promise<ClassActionResult> {
  return setClassArchived(classId, true);
}

export async function unarchiveClassAction(
  classId: string
): Promise<ClassActionResult> {
  return setClassArchived(classId, false);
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
    if (checkError) {
      await logError("admin.classes.enroll.check", checkError, { classId });
    }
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
    await logError("admin.classes.enroll", enrollError, {
      classId,
      count: rows.length,
    });
    return {
      ok: false,
      error: "Could not enroll selected students. Please try again.",
    };
  }

  const { error: auditError } = await supabase.rpc("write_audit", {
    p_action: "enrollment.bulk_add",
    p_entity: "classes",
    p_entity_id: classId,
    p_before: null,
    p_after: {
      class_id: classId,
      student_ids: validStudents.map((s) => s.id),
    },
  });
  if (auditError) {
    await logError("admin.classes.enroll.audit", auditError, { classId });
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
    await logError("admin.classes.unenroll", error, { classId, studentId });
    return {
      ok: false,
      error: "Could not remove student from class. Please try again.",
    };
  }

  const { error: auditError } = await supabase.rpc("write_audit", {
    p_action: "enrollment.remove",
    p_entity: "enrollments",
    p_entity_id: classId,
    p_before: { class_id: classId, student_id: studentId },
    p_after: null,
  });
  if (auditError) {
    await logError("admin.classes.unenroll.audit", auditError, {
      classId,
      studentId,
    });
  }

  revalidatePath(`/admin/classes/${classId}`);
  revalidatePath("/admin/classes");
  revalidatePath("/admin/students");

  return { ok: true, error: null };
}


export interface RolloverActionResult {
  ok: boolean;
  error: string | null;
  summary?: {
    classesCreated: number;
    classesArchived: number;
    enrollmentsCreated: number;
  };
}

export async function rolloverAcademicYearAction(input: {
  sourceClassIds: string[];
  targetYear: number;
  archiveSource: boolean;
  studentIds: string[];
}): Promise<RolloverActionResult> {
  await requireAdmin();

  const sourceIds = Array.from(new Set(input.sourceClassIds)).filter(isValidUuid);
  if (sourceIds.length === 0) {
    return { ok: false, error: "Select at least one class to roll over." };
  }

  if (
    !Number.isInteger(input.targetYear) ||
    input.targetYear < 2000 ||
    input.targetYear > 2100
  ) {
    return {
      ok: false,
      error: "Target academic year must be between 2000 and 2100.",
    };
  }

  const studentIds = Array.from(new Set(input.studentIds)).filter(isValidUuid);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_rollover_academic_year", {
    p_source_class_ids: sourceIds,
    p_target_year: input.targetYear,
    p_archive_source: input.archiveSource,
    p_student_ids: studentIds,
  });

  if (error) {
    await logError("admin.classes.rollover", error, {
      targetYear: input.targetYear,
      sourceCount: sourceIds.length,
    });
    return {
      ok: false,
      error: "Could not complete academic-year rollover. Please try again.",
    };
  }

  const payload = (data ?? {}) as {
    classes_created?: number;
    classes_archived?: number;
    enrollments_created?: number;
  };

  revalidatePath("/admin/classes");
  revalidatePath("/admin/students");
  revalidatePath("/admin/notes");
  revalidatePath("/admin/exams");

  return {
    ok: true,
    error: null,
    summary: {
      classesCreated: payload.classes_created ?? 0,
      classesArchived: payload.classes_archived ?? 0,
      enrollmentsCreated: payload.enrollments_created ?? 0,
    },
  };
}
