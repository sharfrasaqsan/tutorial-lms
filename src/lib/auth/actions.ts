"use server";

import { redirect } from "next/navigation";
import { logError } from "@/lib/log";
import { createClient } from "@/lib/supabase/server";
import { resolveLoginEmail } from "./identifier";
import {
  checkLoginRateLimit,
  recordLoginResult,
  verifyTurnstileToken,
} from "./rate-limit";
import { resolveSafeNextPath } from "./safe-redirect";
import type { Profile } from "./session";

export interface SignInActionState {
  error: string | null;
  requiresChallenge?: boolean;
}

const GENERIC_CREDENTIALS_ERROR = "Incorrect Student ID or password.";
const AUTH_UNAVAILABLE_ERROR =
  "Sign-in is temporarily unavailable. Try again shortly.";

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

  const rateLimit = await checkLoginRateLimit(email);
  if (!rateLimit.allowed) {
    return {
      error: `Too many failed sign-in attempts. Try again in ${rateLimit.retryAfterMinutes} ${rateLimit.retryAfterMinutes === 1 ? "minute" : "minutes"}.`,
    };
  }

  if (rateLimit.requiresChallenge) {
    const rawToken = formData.get("cf-turnstile-response");
    const token = typeof rawToken === "string" ? rawToken : "";
    const verified = await verifyTurnstileToken(token);
    if (!verified) {
      return {
        error: "Please complete the verification check and try again.",
        requiresChallenge: true,
      };
    }
  }

  const supabase = await createClient();

  const { data: authData, error: authError } =
    await supabase.auth.signInWithPassword({
      email,
      password,
    });

  if (authError || !authData.user) {
    const status = authError?.status;
    if (status === 429 || (typeof status === "number" && status >= 500)) {
      await logError("auth.signIn.unavailable", authError, { status });
      return { error: AUTH_UNAVAILABLE_ERROR };
    }

    await recordLoginResult(email, false);
    return {
      error: GENERIC_CREDENTIALS_ERROR,
      requiresChallenge: rateLimit.requiresChallenge,
    };
  }

  await recordLoginResult(email, true);

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, role, full_name, student_code, is_active, must_change_password, created_at")
    .eq("id", authData.user.id)
    .maybeSingle<Profile>();

  if (profileError || !profile) {
    if (profileError) {
      await logError("auth.signIn.profile", profileError, {
        userId: authData.user.id,
      });
    }
    await supabase.auth.signOut();
    return { error: GENERIC_CREDENTIALS_ERROR };
  }

  if (!profile.is_active) {
    await supabase.auth.signOut();
    return {
      error: "Your account is inactive. Please contact your teacher.",
    };
  }

  if (profile.role === "student" && profile.must_change_password) {
    redirect("/account?forced=1");
  }

  redirect(resolveSafeNextPath(formData.get("next"), profile.role));
}

export async function signOutAction(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
