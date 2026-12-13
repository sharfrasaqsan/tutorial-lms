"use server";

import { revalidatePath } from "next/cache";
import type { StudentCredentials } from "@/components/admin/LoginDetailsCard";
import { studentCodeToSyntheticEmail } from "@/lib/auth/identifier";
import { requireAdmin } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getCurrentColomboYear } from "@/lib/utils/datetime";
import { isValidUuid } from "@/lib/utils/uuid";

export interface StudentMutationResult {
  ok: boolean;
  error: string | null;
  message?: string;
}

export interface StudentCredentialsResult {
  ok: boolean;
  error: string | null;
  studentId?: string;
  credentials?: StudentCredentials;
}

function validateStudentName(rawName: string): { fullName: string } | { error: string } {
  const fullName = rawName.trim();
  if (fullName.length < 2) {
    return { error: "Full name must be at least 2 characters." };
  }
  if (fullName.length > 120) {
    return { error: "Full name cannot exceed 120 characters." };
  }
  return { fullName };
}

function validateStudentPassword(rawPassword: string): { password: string } | { error: string } {
  if (rawPassword.length < 6) {
    return { error: "Password must be at least 6 characters." };
  }
  if (rawPassword.length > 72) {
    return { error: "Password cannot exceed 72 characters." };
  }
  return { password: rawPassword };
}

export async function createStudentAction(input: {
  fullName: string;
  password: string;
  classIds: string[];
}): Promise<StudentCredentialsResult> {
  await requireAdmin();

  const parsedName = validateStudentName(input.fullName);
  if ("error" in parsedName) {
    return { ok: false, error: parsedName.error };
  }

  const parsedPassword = validateStudentPassword(input.password);
  if ("error" in parsedPassword) {
    return { ok: false, error: parsedPassword.error };
  }

  const uniqueClassIds = Array.from(new Set(input.classIds));
  if (uniqueClassIds.some((id) => !isValidUuid(id))) {
    return { ok: false, error: "Invalid class selection." };
  }

  const supabase = await createClient();

  if (uniqueClassIds.length > 0) {
    const { data: matchingClasses, error: classCheckError } = await supabase
      .from("classes")
      .select("id")
      .in("id", uniqueClassIds);

    if (
      classCheckError ||
      !matchingClasses ||
      matchingClasses.length !== uniqueClassIds.length
    ) {
      return {
        ok: false,
        error:
          "One or more selected classes could not be found. Refresh and try again.",
      };
    }
  }

  const admin = createAdminClient();
  const currentYear = getCurrentColomboYear();

  const { data: generatedCode, error: codeError } = await admin.rpc(
    "next_student_code",
    { year: currentYear }
  );

  if (codeError || typeof generatedCode !== "string" || !generatedCode) {
    return {
      ok: false,
      error: "Could not generate a Student ID. Please try again.",
    };
  }

  const studentCode = generatedCode;
  const syntheticEmail = studentCodeToSyntheticEmail(studentCode);

  const { data: createdAuth, error: authCreateError } =
    await admin.auth.admin.createUser({
      email: syntheticEmail,
      password: parsedPassword.password,
      email_confirm: true,
    });

  if (authCreateError || !createdAuth.user) {
    return {
      ok: false,
      error: "Could not create student login account. Please try again.",
    };
  }

  const createdUserId = createdAuth.user.id;

  try {
    const { error: profileError } = await admin.from("profiles").insert({
      id: createdUserId,
      role: "student",
      full_name: parsedName.fullName,
      student_code: studentCode,
      is_active: true,
    });

    if (profileError) {
      throw new Error(profileError.message);
    }

    if (uniqueClassIds.length > 0) {
      const enrollmentRows = uniqueClassIds.map((classId) => ({
        class_id: classId,
        student_id: createdUserId,
      }));

      const { error: enrollError } = await admin
        .from("enrollments")
        .insert(enrollmentRows);

      if (enrollError) {
        throw new Error(enrollError.message);
      }
    }
  } catch {
    // Atomic rollback: delete the Auth user (cascades profile and enrollments)
    await admin.auth.admin.deleteUser(createdUserId);
    return {
      ok: false,
      error:
        "Could not save student profile or enrollments. Changes were rolled back—please try again.",
    };
  }

  revalidatePath("/admin/students");
  revalidatePath("/admin/classes");
  for (const classId of uniqueClassIds) {
    revalidatePath(`/admin/classes/${classId}`);
  }

  return {
    ok: true,
    error: null,
    studentId: createdUserId,
    credentials: {
      fullName: parsedName.fullName,
      studentCode,
      password: parsedPassword.password,
    },
  };
}

export async function updateStudentNameAction(
  studentId: string,
  rawFullName: string
): Promise<StudentMutationResult> {
  await requireAdmin();

  if (!isValidUuid(studentId)) {
    return { ok: false, error: "Invalid student identifier." };
  }

  const parsedName = validateStudentName(rawFullName);
  if ("error" in parsedName) {
    return { ok: false, error: parsedName.error };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .update({ full_name: parsedName.fullName })
    .eq("id", studentId)
    .eq("role", "student")
    .select("id")
    .maybeSingle();

  if (error || !data) {
    return {
      ok: false,
      error: "Could not update student name. Please try again.",
    };
  }

  revalidatePath(`/admin/students/${studentId}`);
  revalidatePath("/admin/students");
  revalidatePath("/admin/classes");

  return { ok: true, error: null, message: "Student name updated." };
}

export async function enrollStudentInClassesAction(
  studentId: string,
  classIds: string[]
): Promise<StudentMutationResult> {
  await requireAdmin();

  if (!isValidUuid(studentId)) {
    return { ok: false, error: "Invalid student identifier." };
  }

  const uniqueClassIds = Array.from(new Set(classIds)).filter(isValidUuid);
  if (uniqueClassIds.length === 0) {
    return { ok: false, error: "Select at least one class to enroll in." };
  }

  const supabase = await createClient();

  const { data: student, error: studentError } = await supabase
    .from("profiles")
    .select("id")
    .eq("id", studentId)
    .eq("role", "student")
    .maybeSingle();

  if (studentError || !student) {
    return { ok: false, error: "Student not found." };
  }

  const rows = uniqueClassIds.map((classId) => ({
    class_id: classId,
    student_id: studentId,
  }));

  const { error: enrollError } = await supabase
    .from("enrollments")
    .upsert(rows, { onConflict: "class_id,student_id", ignoreDuplicates: true });

  if (enrollError) {
    return {
      ok: false,
      error: "Could not enroll student in selected classes. Please try again.",
    };
  }

  revalidatePath(`/admin/students/${studentId}`);
  revalidatePath("/admin/students");
  revalidatePath("/admin/classes");
  for (const classId of uniqueClassIds) {
    revalidatePath(`/admin/classes/${classId}`);
  }

  return {
    ok: true,
    error: null,
    message: `Enrolled in ${uniqueClassIds.length} ${uniqueClassIds.length === 1 ? "class" : "classes"}.`,
  };
}

export async function unenrollStudentFromClassAction(
  studentId: string,
  classId: string
): Promise<StudentMutationResult> {
  await requireAdmin();

  if (!isValidUuid(studentId) || !isValidUuid(classId)) {
    return { ok: false, error: "Invalid student or class identifier." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("enrollments")
    .delete()
    .eq("student_id", studentId)
    .eq("class_id", classId);

  if (error) {
    return {
      ok: false,
      error: "Could not remove class enrollment. Please try again.",
    };
  }

  revalidatePath(`/admin/students/${studentId}`);
  revalidatePath("/admin/students");
  revalidatePath("/admin/classes");
  revalidatePath(`/admin/classes/${classId}`);

  return { ok: true, error: null };
}

export async function resetStudentPasswordAction(
  studentId: string,
  rawPassword: string
): Promise<StudentCredentialsResult> {
  await requireAdmin();

  if (!isValidUuid(studentId)) {
    return { ok: false, error: "Invalid student identifier." };
  }

  const parsedPassword = validateStudentPassword(rawPassword);
  if ("error" in parsedPassword) {
    return { ok: false, error: parsedPassword.error };
  }

  const supabase = await createClient();
  const { data: student, error: studentError } = await supabase
    .from("profiles")
    .select("id, full_name, student_code")
    .eq("id", studentId)
    .eq("role", "student")
    .maybeSingle<{ id: string; full_name: string; student_code: string | null }>();

  if (studentError || !student || !student.student_code) {
    return { ok: false, error: "Student account not found." };
  }

  const admin = createAdminClient();
  const { error: resetError } = await admin.auth.admin.updateUserById(
    studentId,
    {
      password: parsedPassword.password,
    }
  );

  if (resetError) {
    return {
      ok: false,
      error: "Could not reset student password. Please try again.",
    };
  }

  return {
    ok: true,
    error: null,
    studentId,
    credentials: {
      fullName: student.full_name,
      studentCode: student.student_code,
      password: parsedPassword.password,
    },
  };
}

export async function setStudentActiveStatusAction(
  studentId: string,
  nextActive: boolean
): Promise<StudentMutationResult> {
  await requireAdmin();

  if (!isValidUuid(studentId)) {
    return { ok: false, error: "Invalid student identifier." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .update({ is_active: nextActive })
    .eq("id", studentId)
    .eq("role", "student")
    .select("id")
    .maybeSingle();

  if (error || !data) {
    return {
      ok: false,
      error: "Could not update student active status. Please try again.",
    };
  }

  revalidatePath(`/admin/students/${studentId}`);
  revalidatePath("/admin/students");
  revalidatePath("/admin/classes");

  return {
    ok: true,
    error: null,
    message: nextActive
      ? "Student account reactivated."
      : "Student account deactivated. Sign-in is now blocked.",
  };
}
