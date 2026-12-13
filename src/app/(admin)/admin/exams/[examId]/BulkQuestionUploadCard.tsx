"use client";

import { useId, useRef, useState, useTransition } from "react";
import { Badge, Button, Card } from "@/components/ui";
import { bulkImportQuestionsAction } from "@/lib/admin/exams-actions";
import type { BulkParseResult } from "@/lib/exams/bulk-parser";

export function BulkQuestionUploadCard({
  examId,
  existingQuestionCount,
}: {
  examId: string;
  existingQuestionCount: number;
}) {
  const fileInputId = useId();
  const modeRadioName = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [parseResult, setParseResult] = useState<BulkParseResult | null>(null);
  const [mode, setMode] = useState<"append" | "replace">("append");
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    setServerError(null);
    setSuccessMessage(null);

    const file = event.target.files?.[0];
    if (!file) {
      setFileName(null);
      setParseResult(null);
      return;
    }

    setFileName(file.name);
    setIsParsing(true);

    try {
      const { parseAndValidateQuestionsFile } = await import(
        "@/lib/exams/bulk-parser"
      );
      const result = await parseAndValidateQuestionsFile(file);
      setParseResult(result);
    } finally {
      setIsParsing(false);
    }
  }

  async function handleDownloadTemplate() {
    const { downloadQuestionsTemplate } = await import(
      "@/lib/exams/bulk-parser"
    );
    downloadQuestionsTemplate();
  }

  function handleClearSelection() {
    setFileName(null);
    setParseResult(null);
    setServerError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function handleConfirmImport() {
    if (!parseResult || parseResult.errors.length > 0) return;

    setServerError(null);
    setSuccessMessage(null);

    startTransition(async () => {
      const result = await bulkImportQuestionsAction(
        examId,
        mode,
        parseResult.validInputs
      );

      if (!result.ok) {
        setServerError(result.error);
        return;
      }

      setSuccessMessage(result.message ?? "Questions imported.");
      setFileName(null);
      setParseResult(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    });
  }

  const hasErrors = Boolean(parseResult && parseResult.errors.length > 0);
  const canImport = Boolean(
    parseResult &&
      parseResult.errors.length === 0 &&
      parseResult.validInputs.length > 0
  );

  return (
    <Card className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-ink">
            Bulk upload questions (.xlsx or .csv)
          </h2>
          <p className="mt-1 text-sm text-muted">
            Columns required: <code>question</code>, <code>option_a</code>,{" "}
            <code>option_b</code>, <code>option_c</code>, <code>option_d</code>,{" "}
            <code>correct</code> (A, B, C, or D). Every row is validated before
            importing.
          </p>
        </div>

        <Button
          type="button"
          variant="secondary"
          onClick={() => void handleDownloadTemplate()}
        >
          Download template
        </Button>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={fileInputId} className="text-sm font-medium text-ink">
          Choose spreadsheet (.xlsx or .csv)
        </label>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            ref={fileInputRef}
            id={fileInputId}
            type="file"
            accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            disabled={isPending || isParsing}
            onChange={handleFileChange}
            className="min-h-[44px] w-full rounded-[10px] border border-line bg-white px-3.5 py-2 text-sm text-ink file:mr-3 file:rounded-md file:border file:border-line file:bg-bg file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-ink hover:file:bg-line/50 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
          />
          {fileName ? (
            <Button
              type="button"
              variant="secondary"
              disabled={isPending || isParsing}
              onClick={handleClearSelection}
            >
              Clear file
            </Button>
          ) : null}
        </div>
      </div>

      {parseResult ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="ink">
              {parseResult.rows.length}{" "}
              {parseResult.rows.length === 1 ? "row" : "rows"} parsed
            </Badge>
            {hasErrors ? (
              <Badge variant="accent">
                {parseResult.errors.length}{" "}
                {parseResult.errors.length === 1 ? "error" : "errors"} — fix
                before importing
              </Badge>
            ) : (
              <Badge variant="teal">All rows valid</Badge>
            )}
          </div>

          {hasErrors ? (
            <div
              role="alert"
              className="rounded-[10px] border border-accent bg-bg p-4"
            >
              <p className="text-sm font-semibold text-accent">
                Fix all validation errors in your file and upload again (nothing
                was imported):
              </p>
              <ul className="mt-2 max-h-56 list-disc space-y-1 overflow-y-auto pl-5 text-sm text-ink">
                {parseResult.errors.map((err, idx) => (
                  <li key={`${idx}-${err}`}>{err}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {parseResult.rows.length > 0 ? (
            <div className="overflow-x-auto rounded-[10px] border border-line">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-line bg-bg text-xs font-semibold uppercase tracking-wider text-muted">
                    <th className="px-3 py-2.5">Row</th>
                    <th className="px-3 py-2.5">#</th>
                    <th className="px-3 py-2.5">Question</th>
                    <th className="px-3 py-2.5">A</th>
                    <th className="px-3 py-2.5">B</th>
                    <th className="px-3 py-2.5">C</th>
                    <th className="px-3 py-2.5">D</th>
                    <th className="px-3 py-2.5">Correct</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line bg-white">
                  {parseResult.rows.map((row) => {
                    const rowInvalid = row.errors.length > 0;
                    return (
                      <tr
                        key={row.spreadsheetRow}
                        className={rowInvalid ? "bg-accent/5" : undefined}
                      >
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs text-muted">
                          {row.spreadsheetRow}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-display font-semibold text-ink">
                          {row.position}
                        </td>
                        <td className="max-w-xs px-3 py-2.5 text-ink">
                          <p className="line-clamp-2">
                            {row.question_text || (
                              <span className="font-medium text-accent">
                                (empty)
                              </span>
                            )}
                          </p>
                        </td>
                        <td className="max-w-[140px] truncate px-3 py-2.5 text-ink">
                          {row.option_a || (
                            <span className="font-medium text-accent">
                              (empty)
                            </span>
                          )}
                        </td>
                        <td className="max-w-[140px] truncate px-3 py-2.5 text-ink">
                          {row.option_b || (
                            <span className="font-medium text-accent">
                              (empty)
                            </span>
                          )}
                        </td>
                        <td className="max-w-[140px] truncate px-3 py-2.5 text-ink">
                          {row.option_c || (
                            <span className="font-medium text-accent">
                              (empty)
                            </span>
                          )}
                        </td>
                        <td className="max-w-[140px] truncate px-3 py-2.5 text-ink">
                          {row.option_d || (
                            <span className="font-medium text-accent">
                              (empty)
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          {row.correct_option ? (
                            <Badge variant="teal">{row.correct_option}</Badge>
                          ) : (
                            <Badge variant="accent">
                              {row.correct_raw || "Invalid"}
                            </Badge>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}

          {canImport ? (
            <div className="flex flex-col gap-4 rounded-[10px] border border-line bg-bg p-4 sm:flex-row sm:items-center sm:justify-between">
              <fieldset className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                <legend className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted sm:mb-0">
                  Import mode
                </legend>
                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-medium text-ink">
                  <input
                    type="radio"
                    name={modeRadioName}
                    value="append"
                    checked={mode === "append"}
                    disabled={isPending}
                    onChange={() => setMode("append")}
                    className="h-4 w-4 accent-accent"
                  />
                  <span>Add to existing ({existingQuestionCount})</span>
                </label>

                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-medium text-ink">
                  <input
                    type="radio"
                    name={modeRadioName}
                    value="replace"
                    checked={mode === "replace"}
                    disabled={isPending}
                    onChange={() => setMode("replace")}
                    className="h-4 w-4 accent-accent"
                  />
                  <span>Replace all existing questions</span>
                </label>
              </fieldset>

              <Button
                type="button"
                variant="primary"
                isLoading={isPending}
                onClick={handleConfirmImport}
              >
                Confirm import ({parseResult.validInputs.length})
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {serverError ? (
        <p role="alert" className="text-sm font-medium text-accent">
          {serverError}
        </p>
      ) : successMessage ? (
        <p role="status" className="text-sm font-medium text-teal">
          {successMessage}
        </p>
      ) : null}
    </Card>
  );
}
