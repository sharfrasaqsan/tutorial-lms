import "server-only";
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

export async function getCurrentProfile(): Promise<Profile | null> {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return null;
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, role, full_name, student_code, is_active, created_at")
    .eq("id", user.id)
    .maybeSingle<Profile>();

  if (profileError || !profile) {
    return null;
  }

  return profile;
}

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
