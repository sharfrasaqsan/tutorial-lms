import Papa from "papaparse";
import * as XLSX from "xlsx";
import {
  rebuildBulkParseResult,
  validatePreviewRow,
  type BulkParseResult,
  type PreviewQuestionRow,
} from "./bulk-validation";

export type { BulkParseResult, PreviewQuestionRow } from "./bulk-validation";

export const TEMPLATE_COLUMNS = [
  "question",
  "option_a",
  "option_b",
  "option_c",
  "option_d",
  "correct",
] as const;

export function downloadQuestionsTemplate(): void {
  const sampleData: string[][] = [
    [...TEMPLATE_COLUMNS],
    [
      "What is the SI unit of electric current?",
      "Volt",
      "Ampere",
      "Ohm",
      "Watt",
      "B",
    ],
    [
      "Which organelle is responsible for cellular respiration in eukaryotes?",
      "Ribosome",
      "Golgi apparatus",
      "Mitochondrion",
      "Lysosome",
      "C",
    ],
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(sampleData);
  worksheet["!cols"] = [
    { wch: 52 },
    { wch: 22 },
    { wch: 22 },
    { wch: 22 },
    { wch: 22 },
    { wch: 10 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Questions");
  XLSX.writeFile(workbook, "mcq-questions-template.xlsx");
}

function cellToString(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

async function readSpreadsheetRows(
  file: File
): Promise<{ matrix: unknown[][] } | { error: string }> {
  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith(".csv")) {
    const rawText = (await file.text()).replace(/^\uFEFF/, "");
    // Remove trailing single newline so final empty EOF line isn't treated as a row,
    // while keeping internal blank lines intact so spreadsheet row numbers stay exact.
    const cleanedText = rawText.replace(/\r?\n$/, "");
    const parsed = Papa.parse<string[]>(cleanedText, {
      skipEmptyLines: false,
    });

    if (parsed.errors.length > 0 && parsed.data.length === 0) {
      return {
        error: `Could not parse CSV file: ${parsed.errors[0]?.message ?? "invalid format"}.`,
      };
    }

    return { matrix: parsed.data };
  }

  if (lowerName.endsWith(".xlsx")) {
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const firstSheetName = workbook.SheetNames[0];
      const sheet = firstSheetName ? workbook.Sheets[firstSheetName] : undefined;
      if (!sheet) {
        return { error: "The Excel workbook contains no sheets." };
      }
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        defval: "",
        blankrows: true,
      });
      return { matrix };
    } catch {
      return {
        error: "Could not read Excel (.xlsx) file. Make sure it is not corrupted.",
      };
    }
  }

  return {
    error: "Unsupported file type. Upload an Excel (.xlsx) or CSV (.csv) file.",
  };
}

export async function parseAndValidateQuestionsFile(
  file: File
): Promise<BulkParseResult> {
  const loaded = await readSpreadsheetRows(file);
  if ("error" in loaded) {
    return {
      rows: [],
      validInputs: [],
      errors: [loaded.error],
    };
  }

  const { matrix } = loaded;
  if (matrix.length === 0) {
    return {
      rows: [],
      validInputs: [],
      errors: ["The uploaded file is empty."],
    };
  }

  const headerCells = (matrix[0] ?? []).map((cell) =>
    cellToString(cell).toLowerCase()
  );

  const colIndex = new Map<string, number>();
  headerCells.forEach((name, idx) => {
    if (name && !colIndex.has(name)) {
      colIndex.set(name, idx);
    }
  });

  const missingHeaders = TEMPLATE_COLUMNS.filter((col) => !colIndex.has(col));
  if (missingHeaders.length > 0) {
    return {
      rows: [],
      validInputs: [],
      errors: [
        `Row 1: missing required column(s): ${missingHeaders.join(", ")}. Expected columns: ${TEMPLATE_COLUMNS.join(", ")}.`,
      ],
    };
  }

  const qIdx = colIndex.get("question")!;
  const aIdx = colIndex.get("option_a")!;
  const bIdx = colIndex.get("option_b")!;
  const cIdx = colIndex.get("option_c")!;
  const dIdx = colIndex.get("option_d")!;
  const correctIdx = colIndex.get("correct")!;

  const rows: PreviewQuestionRow[] = [];

  for (let i = 1; i < matrix.length; i += 1) {
    const spreadsheetRow = i + 1;
    const rawRow = matrix[i] ?? [];

    const question_text = cellToString(rawRow[qIdx]);
    const option_a = cellToString(rawRow[aIdx]);
    const option_b = cellToString(rawRow[bIdx]);
    const option_c = cellToString(rawRow[cIdx]);
    const option_d = cellToString(rawRow[dIdx]);
    const correct_raw = cellToString(rawRow[correctIdx]);

    // Skip completely empty spreadsheet rows while preserving exact row numbers below them
    if (
      !question_text &&
      !option_a &&
      !option_b &&
      !option_c &&
      !option_d &&
      !correct_raw
    ) {
      continue;
    }

    rows.push(
      validatePreviewRow(spreadsheetRow, rows.length + 1, {
        question_text,
        option_a,
        option_b,
        option_c,
        option_d,
        correct_raw,
      })
    );
  }

  if (rows.length === 0) {
    return {
      rows: [],
      validInputs: [],
      errors: ["No question rows found beneath Row 1."],
    };
  }

  return rebuildBulkParseResult(rows);
}
