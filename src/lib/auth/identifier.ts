export const STUDENT_EMAIL_DOMAIN = "students.invalid";

/**
 * Converts a student code like "S26-001" into "s26-001@students.invalid".
 */
export function studentCodeToSyntheticEmail(studentCode: string): string {
  return `${studentCode.trim().toLowerCase()}@${STUDENT_EMAIL_DOMAIN}`;
}

/**
 * Resolves the login form identifier to an email for Supabase Auth:
 * - Contains "@" -> treated as the owner/admin's real email.
 * - Otherwise -> treated as a student ID and converted to a synthetic email.
 */
export function resolveLoginEmail(identifier: string): string {
  const trimmed = identifier.trim();
  if (trimmed.includes("@")) {
    return trimmed.toLowerCase();
  }
  return studentCodeToSyntheticEmail(trimmed);
}
