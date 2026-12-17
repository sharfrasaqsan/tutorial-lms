import assert from "node:assert/strict";
import { describe, it } from "vitest";
import * as XLSX from "xlsx";
import { readExcelWorkbookBuffer } from "../bulk-parser";
import {
  MAX_OPTION_TEXT_LENGTH,
  MAX_QUESTION_TEXT_LENGTH,
  validatePreviewRow,
} from "../bulk-validation";

export function testFormattedCellPreservation(): void {
  const wb = XLSX.utils.book_new();
  const ws: XLSX.WorkSheet = {
    A1: { t: "s", v: "question" },
    B1: { t: "s", v: "option_a" },
    C1: { t: "s", v: "option_b" },
    D1: { t: "s", v: "option_c" },
    E1: { t: "s", v: "option_d" },
    F1: { t: "s", v: "correct" },
    A2: { t: "s", v: "Select exact values" },
    B2: { t: "n", v: 0.5, z: "0.00", w: "0.50" },
    C2: { t: "n", v: 1, z: "0.0", w: "1.0" },
    D2: { t: "s", v: "007", w: "007" },
    E2: { t: "n", v: 1000, z: "#,##0", w: "1,000" },
    F2: { t: "s", v: "A" },
    A3: { t: "n", v: 46000, z: "yyyy-mm-dd", w: "2025-12-09" },
    B3: { t: "n", v: 42, f: "21*2", w: "42" },
    C3: { t: "s", v: "43" },
    D3: { t: "s", v: "44" },
    E3: { t: "s", v: "45" },
    F3: { t: "s", v: "B" },
    "!ref": "A1:F3",
  };
  XLSX.utils.book_append_sheet(wb, ws, "Questions");
  const out = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;

  const loaded = readExcelWorkbookBuffer(out);
  assert.ok("matrix" in loaded);
  const row2 = loaded.matrix[1];
  const row3 = loaded.matrix[2];
  assert.ok(row2 && row3);

  assert.equal(row2[1], "0.50");
  assert.equal(row2[2], "1.0");
  assert.equal(row2[3], "007");
  assert.equal(row2[4], "1,000");
  assert.equal(row3[0], "2025-12-09");
  assert.equal(row3[1], "42");
}

export function testQuestionLengthLimits(): void {
  const tooLongQ = "x".repeat(MAX_QUESTION_TEXT_LENGTH + 1);
  const tooLongOpt = "y".repeat(MAX_OPTION_TEXT_LENGTH + 1);

  const res = validatePreviewRow(2, 1, {
    question_text: tooLongQ,
    option_a: tooLongOpt,
    option_b: "B",
    option_c: "C",
    option_d: "D",
    correct_raw: "A",
  });

  assert.ok(
    res.errors.some((e) => e.includes(`Row 2: question cannot exceed ${MAX_QUESTION_TEXT_LENGTH}`))
  );
  assert.ok(
    res.errors.some((e) => e.includes(`Row 2: option_a cannot exceed ${MAX_OPTION_TEXT_LENGTH}`))
  );
}


describe("bulk question parser & validation", () => {
  it("preserves formatted cell text (0.50, 1.0, 007, 1,000, date, formula)", () => {
    testFormattedCellPreservation();
  });

  it("enforces question and option length limits", () => {
    testQuestionLengthLimits();
  });
});
