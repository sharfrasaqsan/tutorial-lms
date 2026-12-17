import type { Profile } from "./session";

export function resolveSafeNextPath(
  rawNext: FormDataEntryValue | string | null,
  role: Profile["role"]
): string {
  const fallback =
    role === "admin"
      ? "/admin"
      : role === "assistant"
        ? "/admin/notes"
        : "/home";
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

  if (role === "assistant") {
    const isAssistantAllowed =
      trimmed.startsWith("/admin/notes") ||
      trimmed.startsWith("/admin/exams") ||
      trimmed.startsWith("/admin/marks");
    return isAssistantAllowed ? trimmed : fallback;
  }

  if (trimmed === "/" || trimmed.startsWith("/login") || isAdminPath) {
    return fallback;
  }

  return trimmed;
}
