"use client";

import { useId, useRef, useState, useTransition } from "react";
import {
  Badge,
  Button,
  Card,
  Input,
  UploadProgressIndicator,
} from "@/components/ui";
import { bulkImportQuestionsAction } from "@/lib/admin/exams-actions";
import {
  rebuildBulkParseResult,
  type BulkParseResult,
  type PreviewQuestionRow,
} from "@/lib/exams/bulk-validation";
import { MCQ_OPTIONS } from "@/lib/exams/status";
import { cn } from "@/lib/utils/cn";

function PencilIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-4 w-4"
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-4 w-4"
    >
      <path d="M3 6h18" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </svg>
  );
}

interface RowDraft {
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_raw: string;
}

export function BulkQuestionUploadCard({
  examId,
  existingQuestionCount,
}: {
  examId: string;
  existingQuestionCount: number;
}) {
  const fileInputId = useId();
  const modeRadioName = useId();
  const editQuestionId = useId();
  const editCorrectId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [parseResult, setParseResult] = useState<BulkParseResult | null>(null);
  const [editingRowNumber, setEditingRowNumber] = useState<number | null>(null);
  const [rowDraft, setRowDraft] = useState<RowDraft | null>(null);
  const [mode, setMode] = useState<"append" | "replace">("append");
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    setServerError(null);
    setSuccessMessage(null);
    setEditingRowNumber(null);
    setRowDraft(null);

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
    setEditingRowNumber(null);
    setRowDraft(null);
    setServerError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function handleStartEdit(row: PreviewQuestionRow) {
    setEditingRowNumber(row.spreadsheetRow);
    setRowDraft({
      question_text: row.question_text,
      option_a: row.option_a,
      option_b: row.option_b,
      option_c: row.option_c,
      option_d: row.option_d,
      correct_raw: row.correct_option ?? row.correct_raw,
    });
  }

  function handleCancelEdit() {
    setEditingRowNumber(null);
    setRowDraft(null);
  }

  function handleSaveRowEdit(spreadsheetRow: number) {
    if (!parseResult || !rowDraft) return;

    const updatedRows = parseResult.rows.map((row) =>
      row.spreadsheetRow === spreadsheetRow
        ? { ...row, ...rowDraft }
        : row
    );
    setParseResult(rebuildBulkParseResult(updatedRows));
    setEditingRowNumber(null);
    setRowDraft(null);
  }

  function handleRemoveRow(spreadsheetRow: number) {
    if (!parseResult) return;

    if (editingRowNumber === spreadsheetRow) {
      setEditingRowNumber(null);
      setRowDraft(null);
    }

    const remainingRows = parseResult.rows.filter(
      (row) => row.spreadsheetRow !== spreadsheetRow
    );
    setParseResult(rebuildBulkParseResult(remainingRows));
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
      setEditingRowNumber(null);
      setRowDraft(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    });
  }

  const hasErrors = Boolean(parseResult && parseResult.errors.length > 0);
  const canImport = Boolean(
    parseResult &&
      parseResult.errors.length === 0 &&
      parseResult.validInputs.length > 0 &&
      editingRowNumber === null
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
            <code>correct</code> (A, B, C, or D), plus optional{" "}
            <code>image</code>. Bundling images inside a ZIP is not supported;
            attach images per question in the editor after import.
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

      {isParsing ? (
        <UploadProgressIndicator
          label="Reading and validating spreadsheet..."
          detail={fileName}
        />
      ) : null}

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
                Fix or remove invalid rows below before importing (nothing was
                imported):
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
              <table className="w-full min-w-[780px] border-collapse text-left text-xs sm:text-sm">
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
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line bg-white">
                  {parseResult.rows.map((row) => {
                    const rowInvalid = row.errors.length > 0;
                    const isEditing =
                      editingRowNumber === row.spreadsheetRow &&
                      rowDraft !== null;

                    if (isEditing && rowDraft) {
                      return (
                        <tr key={row.spreadsheetRow} className="bg-bg/70">
                          <td colSpan={9} className="p-4">
                            <div className="flex flex-col gap-3">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-display text-sm font-semibold text-ink">
                                  Editing Row {row.spreadsheetRow} (Question #
                                  {row.position})
                                </span>
                              </div>

                              <div className="flex flex-col gap-1.5">
                                <label
                                  htmlFor={editQuestionId}
                                  className="text-xs font-medium text-ink"
                                >
                                  Question
                                </label>
                                <textarea
                                  id={editQuestionId}
                                  rows={2}
                                  value={rowDraft.question_text}
                                  onChange={(e) =>
                                    setRowDraft({
                                      ...rowDraft,
                                      question_text: e.target.value,
                                    })
                                  }
                                  disabled={isPending}
                                  className="w-full rounded-[10px] border border-line bg-white px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                                />
                              </div>

                              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                                <Input
                                  label="Option A"
                                  value={rowDraft.option_a}
                                  onChange={(e) =>
                                    setRowDraft({
                                      ...rowDraft,
                                      option_a: e.target.value,
                                    })
                                  }
                                  disabled={isPending}
                                />
                                <Input
                                  label="Option B"
                                  value={rowDraft.option_b}
                                  onChange={(e) =>
                                    setRowDraft({
                                      ...rowDraft,
                                      option_b: e.target.value,
                                    })
                                  }
                                  disabled={isPending}
                                />
                                <Input
                                  label="Option C"
                                  value={rowDraft.option_c}
                                  onChange={(e) =>
                                    setRowDraft({
                                      ...rowDraft,
                                      option_c: e.target.value,
                                    })
                                  }
                                  disabled={isPending}
                                />
                                <Input
                                  label="Option D"
                                  value={rowDraft.option_d}
                                  onChange={(e) =>
                                    setRowDraft({
                                      ...rowDraft,
                                      option_d: e.target.value,
                                    })
                                  }
                                  disabled={isPending}
                                />
                                <div className="flex flex-col gap-1.5">
                                  <label
                                    htmlFor={editCorrectId}
                                    className="text-sm font-medium text-ink"
                                  >
                                    Correct
                                  </label>
                                  <select
                                    id={editCorrectId}
                                    value={
                                      MCQ_OPTIONS.includes(
                                        rowDraft.correct_raw.toUpperCase() as
                                          | "A"
                                          | "B"
                                          | "C"
                                          | "D"
                                      )
                                        ? rowDraft.correct_raw.toUpperCase()
                                        : ""
                                    }
                                    onChange={(e) =>
                                      setRowDraft({
                                        ...rowDraft,
                                        correct_raw: e.target.value,
                                      })
                                    }
                                    disabled={isPending}
                                    className="min-h-[44px] w-full rounded-[10px] border border-line bg-white px-3 py-2 text-base text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                                  >
                                    <option value="">Select</option>
                                    {MCQ_OPTIONS.map((opt) => (
                                      <option key={opt} value={opt}>
                                        {opt}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center justify-end gap-2">
                                <Button
                                  type="button"
                                  variant="secondary"
                                  disabled={isPending}
                                  onClick={handleCancelEdit}
                                >
                                  Cancel
                                </Button>
                                <Button
                                  type="button"
                                  variant="primary"
                                  disabled={isPending}
                                  onClick={() =>
                                    handleSaveRowEdit(row.spreadsheetRow)
                                  }
                                >
                                  Save row
                                </Button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      );
                    }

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
                        <td className="whitespace-nowrap px-3 py-2 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              aria-label={`Edit row ${row.spreadsheetRow}`}
                              title="Edit row"
                              disabled={isPending}
                              onClick={() => handleStartEdit(row)}
                              className={cn(
                                "inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[10px] border border-line bg-white text-ink transition-colors hover:bg-bg",
                                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                                "disabled:cursor-not-allowed disabled:opacity-50"
                              )}
                            >
                              <PencilIcon />
                            </button>

                            <button
                              type="button"
                              aria-label={`Remove row ${row.spreadsheetRow}`}
                              title="Remove row"
                              disabled={isPending}
                              onClick={() =>
                                handleRemoveRow(row.spreadsheetRow)
                              }
                              className={cn(
                                "inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[10px] border border-line bg-white text-accent transition-colors hover:bg-accent/5",
                                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                                "disabled:cursor-not-allowed disabled:opacity-50"
                              )}
                            >
                              <TrashIcon />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}

          {editingRowNumber !== null ? (
            <p className="text-xs font-medium text-muted">
              Finish saving or cancelling the row edit above before confirming
              import.
            </p>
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

          {isPending ? (
            <UploadProgressIndicator
              label={`Uploading ${parseResult.validInputs.length} ${
                parseResult.validInputs.length === 1 ? "question" : "questions"
              }...`}
              detail={fileName}
            />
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
