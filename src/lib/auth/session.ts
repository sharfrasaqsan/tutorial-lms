import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";

export type UserRole = "admin" | "student";

export interface Profile {
  id: string;
  role: UserRole;
  full_name: string;
  student_code: string | null;
  is_active: boolean;
  created_at: string;
}

/**
 * Cached per-request via React.cache() and uses JWT signature verification
 * (`getClaims()`) so Layout, Page, and nested Server Components share one
 * profile lookup with zero redundant Auth server round-trips.
 */
export const getCurrentProfile = cache(async (): Promise<Profile | null> => {
  await connection();
  const supabase = await createClient();
  const { data: claimsData, error: claimsError } =
    await supabase.auth.getClaims();

  const userId = claimsData?.claims?.sub;
  if (claimsError || !userId) {
    return null;
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, role, full_name, student_code, is_active, created_at")
    .eq("id", userId)
    .maybeSingle<Profile>();

  if (profileError || !profile) {
    return null;
  }

  return profile;
});

export async function requireAdmin(): Promise<Profile> {
  const profile = await getCurrentProfile();

  if (!profile || !profile.is_active) {
    redirect("/login");
  }

  if (profile.role !== "admin") {
    redirect("/home");
  }

  return profile;
}

export async function requireStudent(): Promise<Profile> {
  const profile = await getCurrentProfile();

  if (!profile || !profile.is_active) {
    redirect("/login");
  }

  if (profile.role !== "student") {
    redirect("/admin");
  }

  return profile;
}
