"use server";

import { revalidatePath } from "next/cache";
import { studentCodeToSyntheticEmail } from "@/lib/auth/identifier";
import { requireStudent } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export interface ChangePasswordActionState {
  ok: boolean;
  error: string | null;
  message?: string;
}

export async function changeStudentPasswordAction(
  _prevState: ChangePasswordActionState,
  formData: FormData
): Promise<ChangePasswordActionState> {
  const profile = await requireStudent({ allowMustChangePassword: true });

  const currentPassword =
    typeof formData.get("currentPassword") === "string"
      ? (formData.get("currentPassword") as string)
      : "";
  const newPassword =
    typeof formData.get("newPassword") === "string"
      ? (formData.get("newPassword") as string)
      : "";
  const confirmPassword =
    typeof formData.get("confirmPassword") === "string"
      ? (formData.get("confirmPassword") as string)
      : "";

  if (!currentPassword || !newPassword || !confirmPassword) {
    return { ok: false, error: "Fill in all password fields." };
  }

  if (newPassword.length < 8) {
    return { ok: false, error: "New password must be at least 8 characters." };
  }

  if (newPassword.length > 72) {
    return { ok: false, error: "New password cannot exceed 72 characters." };
  }

  if (newPassword !== confirmPassword) {
    return { ok: false, error: "New password and confirmation do not match." };
  }

  if (newPassword === currentPassword) {
    return {
      ok: false,
      error: "Choose a new password that is different from your current one.",
    };
  }

  if (!profile.student_code) {
    return { ok: false, error: "Student account code is missing." };
  }

  const supabase = await createClient();
  const syntheticEmail = studentCodeToSyntheticEmail(profile.student_code);

  const { error: verifyError } = await supabase.auth.signInWithPassword({
    email: syntheticEmail,
    password: currentPassword,
  });

  if (verifyError) {
    return { ok: false, error: "Current password is incorrect." };
  }

  const { error: updateError } = await supabase.auth.updateUser({
    password: newPassword,
  });

  if (updateError) {
    return {
      ok: false,
      error: "Could not update password. Choose a stronger password and try again.",
    };
  }

  const { error: clearError } = await supabase.rpc(
    "clear_must_change_password"
  );
  if (clearError) {
    return {
      ok: false,
      error: "Password changed, but could not update account status. Please reload.",
    };
  }

  revalidatePath("/account");
  revalidatePath("/home");

  return {
    ok: true,
    error: null,
    message: "Your password has been updated. You can now use all student pages.",
  };
}
