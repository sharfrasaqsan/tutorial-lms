"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { resolveLoginEmail } from "./identifier";
import {
  checkLoginRateLimit,
  clearLoginFailures,
  recordLoginFailure,
} from "./rate-limit";
import type { Profile } from "./session";

export interface SignInActionState {
  error: string | null;
}

const GENERIC_CREDENTIALS_ERROR = "Incorrect Student ID or password.";

function resolveSafeNextPath(
  rawNext: FormDataEntryValue | null,
  role: Profile["role"]
): string {
  const fallback = role === "admin" ? "/admin" : "/home";
  if (typeof rawNext !== "string") return fallback;

  const trimmed = rawNext.trim();
  if (
    !trimmed ||
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    trimmed.includes("://")
  ) {
    return fallback;
  }

  const isAdminPath = trimmed === "/admin" || trimmed.startsWith("/admin/");
  if (role === "admin") {
    return isAdminPath ? trimmed : fallback;
  }

  if (trimmed === "/" || trimmed.startsWith("/login") || isAdminPath) {
    return fallback;
  }

  return trimmed;
}

export async function signInAction(
  _prevState: SignInActionState,
  formData: FormData
): Promise<SignInActionState> {
  const rawIdentifier = formData.get("identifier");
  const rawPassword = formData.get("password");

  const identifier = typeof rawIdentifier === "string" ? rawIdentifier.trim() : "";
  const password = typeof rawPassword === "string" ? rawPassword : "";

  if (!identifier || !password) {
    return { error: "Enter your Student ID and password." };
  }

  // Reject bare "@" or empty local-part before calling Supabase Auth
  if (identifier.startsWith("@") || identifier.endsWith("@")) {
    return { error: GENERIC_CREDENTIALS_ERROR };
  }

  const email = resolveLoginEmail(identifier);

  const rateLimit = checkLoginRateLimit(email);
  if (!rateLimit.allowed) {
    return {
      error: `Too many failed sign-in attempts. Try again in ${rateLimit.retryAfterMinutes} ${rateLimit.retryAfterMinutes === 1 ? "minute" : "minutes"}.`,
    };
  }

  const supabase = await createClient();

  const { data: authData, error: authError } =
    await supabase.auth.signInWithPassword({
      email,
      password,
    });

  if (authError || !authData.user) {
    recordLoginFailure(email);
    return { error: GENERIC_CREDENTIALS_ERROR };
  }

  clearLoginFailures(email);

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, role, full_name, student_code, is_active, created_at")
    .eq("id", authData.user.id)
    .maybeSingle<Profile>();

  if (profileError || !profile) {
    await supabase.auth.signOut();
    return { error: GENERIC_CREDENTIALS_ERROR };
  }

  if (!profile.is_active) {
    await supabase.auth.signOut();
    return {
      error: "Your account is inactive. Please contact your teacher.",
    };
  }

  redirect(resolveSafeNextPath(formData.get("next"), profile.role));
}

export async function signOutAction(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
