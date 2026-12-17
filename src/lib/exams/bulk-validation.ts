import type { QuestionDraftInput } from "@/lib/admin/exams-actions";
import type { McqOption } from "./status";

export const MAX_QUESTION_TEXT_LENGTH = 2000;
export const MAX_OPTION_TEXT_LENGTH = 500;
export const MAX_BULK_QUESTION_ROWS = 500;

export interface PreviewQuestionRow {
  spreadsheetRow: number;
  position: number;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_raw: string;
  correct_option: McqOption | null;
  errors: string[];
}

export interface BulkParseResult {
  rows: PreviewQuestionRow[];
  validInputs: QuestionDraftInput[];
  errors: string[];
}

export function validatePreviewRow(
  spreadsheetRow: number,
  position: number,
  fields: {
    question_text: string;
    option_a: string;
    option_b: string;
    option_c: string;
    option_d: string;
    correct_raw: string;
  }
): PreviewQuestionRow {
  const question_text = fields.question_text.trim();
  const option_a = fields.option_a.trim();
  const option_b = fields.option_b.trim();
  const option_c = fields.option_c.trim();
  const option_d = fields.option_d.trim();
  const correct_raw = fields.correct_raw.trim();

  const rowErrors: string[] = [];

  if (!question_text) {
    rowErrors.push(`Row ${spreadsheetRow}: question is empty`);
  } else if (question_text.length > MAX_QUESTION_TEXT_LENGTH) {
    rowErrors.push(
      `Row ${spreadsheetRow}: question cannot exceed ${MAX_QUESTION_TEXT_LENGTH} characters`
    );
  }

  if (!option_a) {
    rowErrors.push(`Row ${spreadsheetRow}: option_a is empty`);
  } else if (option_a.length > MAX_OPTION_TEXT_LENGTH) {
    rowErrors.push(
      `Row ${spreadsheetRow}: option_a cannot exceed ${MAX_OPTION_TEXT_LENGTH} characters`
    );
  }

  if (!option_b) {
    rowErrors.push(`Row ${spreadsheetRow}: option_b is empty`);
  } else if (option_b.length > MAX_OPTION_TEXT_LENGTH) {
    rowErrors.push(
      `Row ${spreadsheetRow}: option_b cannot exceed ${MAX_OPTION_TEXT_LENGTH} characters`
    );
  }

  if (!option_c) {
    rowErrors.push(`Row ${spreadsheetRow}: option_c is empty`);
  } else if (option_c.length > MAX_OPTION_TEXT_LENGTH) {
    rowErrors.push(
      `Row ${spreadsheetRow}: option_c cannot exceed ${MAX_OPTION_TEXT_LENGTH} characters`
    );
  }

  if (!option_d) {
    rowErrors.push(`Row ${spreadsheetRow}: option_d is empty`);
  } else if (option_d.length > MAX_OPTION_TEXT_LENGTH) {
    rowErrors.push(
      `Row ${spreadsheetRow}: option_d cannot exceed ${MAX_OPTION_TEXT_LENGTH} characters`
    );
  }

  const nonEmptyOptions = [option_a, option_b, option_c, option_d]
    .filter((opt) => opt.length > 0)
    .map((opt) => opt.toLowerCase());

  if (new Set(nonEmptyOptions).size !== nonEmptyOptions.length) {
    rowErrors.push(`Row ${spreadsheetRow}: duplicate options`);
  }

  const upperCorrect = correct_raw.toUpperCase();
  const isValidCorrect =
    upperCorrect === "A" ||
    upperCorrect === "B" ||
    upperCorrect === "C" ||
    upperCorrect === "D";

  if (!isValidCorrect) {
    rowErrors.push(`Row ${spreadsheetRow}: correct must be A, B, C or D`);
  }

  const correct_option: McqOption | null = isValidCorrect
    ? (upperCorrect as McqOption)
    : null;

  return {
    spreadsheetRow,
    position,
    question_text,
    option_a,
    option_b,
    option_c,
    option_d,
    correct_raw,
    correct_option,
    errors: rowErrors,
  };
}

export function rebuildBulkParseResult(
  rawRows: PreviewQuestionRow[]
): BulkParseResult {
  const rows: PreviewQuestionRow[] = [];
  const validInputs: QuestionDraftInput[] = [];
  const allErrors: string[] = [];

  rawRows.forEach((raw, idx) => {
    const validated = validatePreviewRow(raw.spreadsheetRow, idx + 1, raw);
    rows.push(validated);

    if (validated.errors.length > 0) {
      allErrors.push(...validated.errors);
    } else if (validated.correct_option !== null) {
      validInputs.push({
        question_text: validated.question_text,
        option_a: validated.option_a,
        option_b: validated.option_b,
        option_c: validated.option_c,
        option_d: validated.option_d,
        correct_option: validated.correct_option,
      });
    }
  });

  if (rows.length === 0) {
    allErrors.push("No question rows remaining.");
  }

  if (rows.length > MAX_BULK_QUESTION_ROWS) {
    allErrors.push(
      `Too many rows (${rows.length}). Maximum allowed per upload is ${MAX_BULK_QUESTION_ROWS}.`
    );
  }

  return {
    rows,
    validInputs: allErrors.length === 0 ? validInputs : [],
    errors: allErrors,
  };
}
