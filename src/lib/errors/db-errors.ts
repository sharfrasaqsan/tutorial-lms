export const DB_ERROR_CODES = [
  "NOT_ACTIVE_STUDENT",
  "ATTEMPT_NOT_FOUND",
  "ATTEMPT_SUBMITTED",
  "ATTEMPT_EXPIRED",
  "EXAM_NOT_OPEN",
  "EXAM_CLOSED",
  "EXAM_NOT_PUBLISHED",
  "NOT_ENROLLED",
  "NO_QUESTIONS",
  "REVIEW_NOT_AVAILABLE",
  "INVALID_OPTION",
  "ADMIN_REQUIRED",
  "EXAM_LOCKED",
] as const;

export type DbErrorCode = (typeof DB_ERROR_CODES)[number];

const DB_ERROR_CODE_SET = new Set<string>(DB_ERROR_CODES);

const FRIENDLY_MESSAGES: Record<DbErrorCode | "UNKNOWN", string> = {
  NOT_ACTIVE_STUDENT:
    "Only active student accounts can perform this action.",
  ATTEMPT_NOT_FOUND:
    "This exam attempt could not be found or you do not have access to it.",
  ATTEMPT_SUBMITTED: "You have already submitted this exam.",
  ATTEMPT_EXPIRED: "Your exam attempt time limit has expired.",
  EXAM_NOT_OPEN: "This exam has not opened yet.",
  EXAM_CLOSED: "This exam has already closed.",
  EXAM_NOT_PUBLISHED: "This exam is not available right now.",
  NOT_ENROLLED: "You are not enrolled in the class for this exam.",
  NO_QUESTIONS: "This exam has no questions configured yet.",
  REVIEW_NOT_AVAILABLE:
    "Answer review is only available after the exam closes.",
  INVALID_OPTION: "Invalid input. Please check your selection and try again.",
  ADMIN_REQUIRED: "Administrator access is required for this action.",
  EXAM_LOCKED:
    "This exam is locked because it is open, published, or already has student attempts.",
  UNKNOWN: "Something went wrong. Please try again.",
};

export function friendlyMessage(code: DbErrorCode | "UNKNOWN"): string {
  return FRIENDLY_MESSAGES[code] ?? FRIENDLY_MESSAGES.UNKNOWN;
}

export interface DbErrorInput {
  details?: string | null;
  hint?: string | null;
  message?: string | null;
  code?: string | null;
}

export function parseDbError(error: DbErrorInput | null | undefined): {
  code: DbErrorCode | "UNKNOWN";
  message: string;
} {
  if (!error) {
    return { code: "UNKNOWN", message: FRIENDLY_MESSAGES.UNKNOWN };
  }

  const candidates = [error.details, error.hint];
  for (const candidate of candidates) {
    const trimmed = typeof candidate === "string" ? candidate.trim() : "";
    if (trimmed && DB_ERROR_CODE_SET.has(trimmed)) {
      const code = trimmed as DbErrorCode;
      return { code, message: friendlyMessage(code) };
    }
  }

  if (error.message) {
    console.error("[db-error]", {
      pgCode: error.code ?? null,
      details: error.details ?? null,
      message: error.message,
    });
  }

  return { code: "UNKNOWN", message: FRIENDLY_MESSAGES.UNKNOWN };
}
