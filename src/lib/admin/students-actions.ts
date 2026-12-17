"use server";

import { revalidatePath } from "next/cache";
import type { StudentCredentials } from "@/components/admin/LoginDetailsCard";
import { studentCodeToSyntheticEmail } from "@/lib/auth/identifier";
import { requireAdmin } from "@/lib/auth/session";
import { logError } from "@/lib/log";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getCurrentColomboYear } from "@/lib/utils/datetime";
import { generateReadablePassword } from "@/lib/utils/password";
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
  if (rawPassword.length < 8) {
    return { error: "Password must be at least 8 characters." };
  }
  if (rawPassword.length > 72) {
    return { error: "Password cannot exceed 72 characters." };
  }
  return { password: rawPassword };
}

async function createStudentInternal(
  admin: ReturnType<typeof createAdminClient>,
  validClassIds: Set<string> | null,
  supabase: Awaited<ReturnType<typeof createClient>>,
  input: {
    fullName: string;
    password: string;
    classIds: string[];
  }
): Promise<StudentCredentialsResult> {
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

  if (uniqueClassIds.length > 0) {
    if (validClassIds) {
      if (uniqueClassIds.some((id) => !validClassIds.has(id))) {
        return {
          ok: false,
          error: "One or more selected classes were not found or are archived.",
        };
      }
    } else {
      const { data: matchingClasses, error: classCheckError } = await supabase
        .from("classes")
        .select("id")
        .eq("is_archived", false)
        .in("id", uniqueClassIds);

      if (
        classCheckError ||
        !matchingClasses ||
        matchingClasses.length !== uniqueClassIds.length
      ) {
        if (classCheckError) {
          await logError("admin.students.create.classCheck", classCheckError);
        }
        return {
          ok: false,
          error:
            "One or more selected classes could not be found. Refresh and try again.",
        };
      }
    }
  }

  const currentYear = getCurrentColomboYear();

  const { data: generatedCode, error: codeError } = await admin.rpc(
    "next_student_code",
    { year: currentYear }
  );

  if (codeError || typeof generatedCode !== "string" || !generatedCode) {
    if (codeError) {
      await logError("admin.students.create.nextCode", codeError, { currentYear });
    }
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
    if (authCreateError) {
      await logError("admin.students.create.authUser", authCreateError);
    }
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
      must_change_password: true,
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
  } catch (err) {
    await logError("admin.students.create.rollback", err, {
      studentId: createdUserId,
    });
    // Atomic rollback: delete the Auth user (cascades profile and enrollments)
    await admin.auth.admin.deleteUser(createdUserId);
    return {
      ok: false,
      error:
        "Could not save student profile or enrollments. Changes were rolled back—please try again.",
    };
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

export async function createStudentAction(input: {
  fullName: string;
  password: string;
  classIds: string[];
}): Promise<StudentCredentialsResult> {
  await requireAdmin();

  const supabase = await createClient();
  const admin = createAdminClient();
  const result = await createStudentInternal(admin, null, supabase, input);

  if (!result.ok) {
    return result;
  }

  revalidatePath("/admin/students");
  revalidatePath("/admin/classes");
  for (const classId of Array.from(new Set(input.classIds))) {
    revalidatePath(`/admin/classes/${classId}`);
  }

  return result;
}

export interface BulkStudentImportRowInput {
  rowNumber: number;
  fullName: string;
  classIds: string[];
}

export interface BulkStudentImportRowResult {
  rowNumber: number;
  fullName: string;
  ok: boolean;
  error: string | null;
  credentials?: StudentCredentials;
}

export interface BulkStudentImportResult {
  ok: boolean;
  error: string | null;
  results: BulkStudentImportRowResult[];
}

const MAX_BULK_STUDENT_ROWS = 200;

export async function bulkImportStudentsAction(
  rows: BulkStudentImportRowInput[]
): Promise<BulkStudentImportResult> {
  await requireAdmin();

  if (!Array.isArray(rows) || rows.length === 0) {
    return { ok: false, error: "No student rows to import.", results: [] };
  }

  if (rows.length > MAX_BULK_STUDENT_ROWS) {
    return {
      ok: false,
      error: `Cannot import more than ${MAX_BULK_STUDENT_ROWS} students at once.`,
      results: [],
    };
  }

  const supabase = await createClient();
  const { data: activeClasses, error: classErr } = await supabase
    .from("classes")
    .select("id")
    .eq("is_archived", false);

  if (classErr) {
    await logError("admin.students.bulkImport.classes", classErr);
    return {
      ok: false,
      error: "Could not verify active classes.",
      results: [],
    };
  }

  const validClassIds = new Set((activeClasses ?? []).map((c) => c.id));
  const admin = createAdminClient();
  const results: BulkStudentImportRowResult[] = [];
  const touchedClassIds = new Set<string>();

  for (const row of rows) {
    const password = generateReadablePassword();
    const res = await createStudentInternal(admin, validClassIds, supabase, {
      fullName: row.fullName,
      password,
      classIds: row.classIds,
    });

    if (res.ok && res.credentials) {
      for (const cid of row.classIds) {
        touchedClassIds.add(cid);
      }
      results.push({
        rowNumber: row.rowNumber,
        fullName: res.credentials.fullName,
        ok: true,
        error: null,
        credentials: res.credentials,
      });
    } else {
      results.push({
        rowNumber: row.rowNumber,
        fullName: row.fullName,
        ok: false,
        error: res.error ?? "Failed to create student.",
      });
    }
  }

  revalidatePath("/admin/students");
  revalidatePath("/admin/classes");
  for (const classId of touchedClassIds) {
    revalidatePath(`/admin/classes/${classId}`);
  }

  return { ok: true, error: null, results };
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
    if (error) {
      await logError("admin.students.updateName", error, { studentId });
    }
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
    if (studentError) {
      await logError("admin.students.enroll.find", studentError, { studentId });
    }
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
    await logError("admin.students.enroll", enrollError, {
      studentId,
      count: uniqueClassIds.length,
    });
    return {
      ok: false,
      error: "Could not enroll student in selected classes. Please try again.",
    };
  }

  const { error: auditError } = await supabase.rpc("write_audit", {
    p_action: "enrollment.add",
    p_entity: "profiles",
    p_entity_id: studentId,
    p_before: null,
    p_after: { student_id: studentId, class_ids: uniqueClassIds },
  });
  if (auditError) {
    await logError("admin.students.enroll.audit", auditError, { studentId });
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
    await logError("admin.students.unenroll", error, { studentId, classId });
    return {
      ok: false,
      error: "Could not remove class enrollment. Please try again.",
    };
  }

  const { error: auditError } = await supabase.rpc("write_audit", {
    p_action: "enrollment.remove",
    p_entity: "enrollments",
    p_entity_id: classId,
    p_before: { student_id: studentId, class_id: classId },
    p_after: null,
  });
  if (auditError) {
    await logError("admin.students.unenroll.audit", auditError, {
      studentId,
      classId,
    });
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
  const adminProfile = await requireAdmin();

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
    if (studentError) {
      await logError("admin.students.resetPassword.find", studentError, {
        studentId,
      });
    }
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
    await logError("admin.students.resetPassword.auth", resetError, {
      studentId,
    });
    return {
      ok: false,
      error: "Could not reset student password. Please try again.",
    };
  }

  const { error: flagError } = await admin
    .from("profiles")
    .update({ must_change_password: true })
    .eq("id", studentId);

  if (flagError) {
    await logError("admin.students.resetPassword.flag", flagError, {
      studentId,
    });
    return {
      ok: false,
      error: "Password was reset, but could not flag required password change.",
    };
  }

  await admin.rpc("revoke_user_sessions", { p_user_id: studentId });

  const { error: notifyErr } = await admin.rpc(
    "admin_enqueue_password_reset_notification",
    { p_student_id: studentId }
  );
  if (notifyErr) {
    await logError("admin.students.resetPassword.notify", notifyErr, {
      studentId,
    });
  }

  const { error: auditError } = await admin.rpc("write_audit", {
    p_action: "student.password_reset",
    p_entity: "profiles",
    p_entity_id: studentId,
    p_before: null,
    p_after: {
      student_code: student.student_code,
      must_change_password: true,
    },
    p_actor_id: adminProfile.id,
  });
  if (auditError) {
    await logError("admin.students.resetPassword.audit", auditError, {
      studentId,
    });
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
    if (error) {
      await logError("admin.students.setActiveStatus", error, {
        studentId,
        nextActive,
      });
    }
    return {
      ok: false,
      error: "Could not update student active status. Please try again.",
    };
  }

  const { error: auditError } = await supabase.rpc("write_audit", {
    p_action: nextActive ? "student.activate" : "student.deactivate",
    p_entity: "profiles",
    p_entity_id: studentId,
    p_before: { is_active: !nextActive },
    p_after: { is_active: nextActive },
  });
  if (auditError) {
    await logError("admin.students.setActiveStatus.audit", auditError, {
      studentId,
    });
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


export type StudentNotifyBy = "none" | "email" | "sms" | "whatsapp" | "all";

export async function updateStudentContactPreferencesAction(
  studentId: string,
  input: {
    contactEmail: string;
    contactPhone: string;
    notifyBy: StudentNotifyBy;
  }
): Promise<StudentMutationResult> {
  await requireAdmin();

  if (!isValidUuid(studentId)) {
    return { ok: false, error: "Invalid student identifier." };
  }

  const email = input.contactEmail.trim();
  const phone = input.contactPhone.trim();
  const notifyBy = input.notifyBy;

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Enter a valid contact email address." };
  }

  if (phone && !/^\+?[0-9\s-]{7,20}$/.test(phone)) {
    return { ok: false, error: "Enter a valid contact phone number." };
  }

  if (!["none", "email", "sms", "whatsapp", "all"].includes(notifyBy)) {
    return { ok: false, error: "Select a valid notification preference." };
  }

  if ((notifyBy === "email" || notifyBy === "all") && !email) {
    return {
      ok: false,
      error: "Add a contact email before enabling email notifications.",
    };
  }

  if ((notifyBy === "sms" || notifyBy === "whatsapp" || notifyBy === "all") && !phone) {
    return {
      ok: false,
      error: "Add a contact phone number before enabling SMS or WhatsApp.",
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .update({
      contact_email: email || null,
      contact_phone: phone || null,
      notify_by: notifyBy,
    })
    .eq("id", studentId)
    .eq("role", "student")
    .select("id")
    .maybeSingle();

  if (error || !data) {
    if (error) {
      await logError("admin.students.updateContact", error, { studentId });
    }
    return {
      ok: false,
      error: "Could not update contact preferences. Please try again.",
    };
  }

  revalidatePath(`/admin/students/${studentId}`);

  return {
    ok: true,
    error: null,
    message: "Contact and notification preferences saved.",
  };
}
