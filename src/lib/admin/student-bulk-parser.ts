import Papa from "papaparse";
import type { BulkStudentImportRowInput } from "./students-actions";

export const MAX_STUDENT_CSV_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_STUDENT_CSV_ROWS = 200;

export interface StudentClassRef {
  id: string;
  name: string;
  academic_year: number;
}

export interface PreviewStudentImportRow {
  rowNumber: number;
  fullName: string;
  classLabels: string[];
  classIds: string[];
  errors: string[];
}

export interface StudentCsvParseResult {
  rows: PreviewStudentImportRow[];
  validInputs: BulkStudentImportRowInput[];
  errors: string[];
}

export function downloadStudentsTemplateCsv(classes: StudentClassRef[]): void {
  const sampleClass = classes[0]?.name ?? "Grade 10 Science";
  const lines = [
    "full_name,classes",
    `"Kasun Perera","${sampleClass.replaceAll('"', '""')}"`,
    `"Nimali Silva",""`,
  ];
  const csv = `\uFEFF${lines.join("\r\n")}`;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "students-import-template.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function parseAndValidateStudentsCsv(
  file: File,
  classes: StudentClassRef[]
): Promise<StudentCsvParseResult> {
  if (!file.name.toLowerCase().endsWith(".csv")) {
    return {
      rows: [],
      validInputs: [],
      errors: ["Only CSV (.csv) files are supported for student import."],
    };
  }

  if (file.size > MAX_STUDENT_CSV_BYTES) {
    return {
      rows: [],
      validInputs: [],
      errors: ["CSV file cannot exceed 2 MB."],
    };
  }

  const rawText = (await file.text()).replace(/^\uFEFF/, "").replace(/\r?\n$/, "");
  const parsed = Papa.parse<string[]>(rawText, { skipEmptyLines: false });

  if (parsed.errors.length > 0 && parsed.data.length === 0) {
    return {
      rows: [],
      validInputs: [],
      errors: [
        `Could not parse CSV file: ${parsed.errors[0]?.message ?? "invalid format"}.`,
      ],
    };
  }

  const matrix = parsed.data;
  if (matrix.length === 0) {
    return {
      rows: [],
      validInputs: [],
      errors: ["The uploaded CSV file is empty."],
    };
  }

  const headers = (matrix[0] ?? []).map((cell) =>
    String(cell ?? "")
      .trim()
      .toLowerCase()
  );
  const nameIdx = headers.indexOf("full_name");
  if (nameIdx < 0) {
    return {
      rows: [],
      validInputs: [],
      errors: ['Row 1: missing required column "full_name".'],
    };
  }

  const classColIdx = headers.findIndex(
    (h) =>
      h === "classes" ||
      h === "class" ||
      h === "class_names" ||
      h === "class_ids"
  );

  // Build lookup maps for active classes (by UUID, exact name, or "name (year)")
  const classById = new Map<string, StudentClassRef>();
  const classByLowerName = new Map<string, StudentClassRef[]>();
  const classByNameYear = new Map<string, StudentClassRef>();

  for (const cls of classes) {
    classById.set(cls.id.toLowerCase(), cls);
    const lowerName = cls.name.trim().toLowerCase();
    const list = classByLowerName.get(lowerName) ?? [];
    list.push(cls);
    classByLowerName.set(lowerName, list);
    classByNameYear.set(`${lowerName} (${cls.academic_year})`, cls);
  }

  const rows: PreviewStudentImportRow[] = [];
  const validInputs: BulkStudentImportRowInput[] = [];
  const allErrors: string[] = [];

  for (let i = 1; i < matrix.length; i += 1) {
    const rowNumber = i + 1;
    const rawRow = matrix[i] ?? [];
    const fullName = String(rawRow[nameIdx] ?? "").trim();
    const rawClasses =
      classColIdx >= 0 ? String(rawRow[classColIdx] ?? "").trim() : "";

    if (!fullName && !rawClasses) {
      continue;
    }

    const rowErrors: string[] = [];
    if (fullName.length < 2) {
      rowErrors.push(
        `Row ${rowNumber}: full_name must be at least 2 characters`
      );
    } else if (fullName.length > 120) {
      rowErrors.push(
        `Row ${rowNumber}: full_name cannot exceed 120 characters`
      );
    }

    const classIds: string[] = [];
    const classLabels: string[] = [];

    if (rawClasses) {
      const tokens = rawClasses
        .split(/[;|,]/)
        .map((t) => t.trim())
        .filter(Boolean);

      for (const token of tokens) {
        const lower = token.toLowerCase();
        const byId = classById.get(lower);
        const byNameYear = classByNameYear.get(lower);
        const byNameMatches = classByLowerName.get(lower) ?? [];

        const matched =
          byId ??
          byNameYear ??
          (byNameMatches.length === 1 ? byNameMatches[0] : undefined);

        if (!matched) {
          if (byNameMatches.length > 1) {
            rowErrors.push(
              `Row ${rowNumber}: class "${token}" matches multiple years — specify "${token} (YYYY)"`
            );
          } else {
            rowErrors.push(
              `Row ${rowNumber}: class "${token}" not found or is archived`
            );
          }
        } else if (!classIds.includes(matched.id)) {
          classIds.push(matched.id);
          classLabels.push(`${matched.name} (${matched.academic_year})`);
        }
      }
    }

    rows.push({
      rowNumber,
      fullName,
      classLabels,
      classIds,
      errors: rowErrors,
    });

    if (rows.length > MAX_STUDENT_CSV_ROWS) {
      return {
        rows: [],
        validInputs: [],
        errors: [
          `CSV has more than ${MAX_STUDENT_CSV_ROWS} student rows. Split into smaller batches.`,
        ],
      };
    }

    if (rowErrors.length > 0) {
      allErrors.push(...rowErrors);
    } else {
      validInputs.push({
        rowNumber,
        fullName,
        classIds,
      });
    }
  }

  if (rows.length === 0) {
    return {
      rows: [],
      validInputs: [],
      errors: ["The uploaded CSV contains no student rows."],
    };
  }

  return {
    rows,
    validInputs: allErrors.length === 0 ? validInputs : [],
    errors: allErrors,
  };
}
