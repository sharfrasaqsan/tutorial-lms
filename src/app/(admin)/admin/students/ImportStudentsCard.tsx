"use client";

import { useId, useRef, useState, useTransition } from "react";
import {
  Badge,
  Button,
  Card,
  UploadProgressIndicator,
} from "@/components/ui";
import {
  downloadStudentsTemplateCsv,
  parseAndValidateStudentsCsv,
  type StudentCsvParseResult,
} from "@/lib/admin/student-bulk-parser";
import {
  bulkImportStudentsAction,
  type BulkStudentImportRowResult,
} from "@/lib/admin/students-actions";
import { COLLEGE_NAME } from "@/lib/constants";
import { buildCsvContent } from "@/lib/utils/csv";
import type { ClassOption } from "./CreateStudentCard";

export function ImportStudentsCard({ classes }: { classes: ClassOption[] }) {
  const fileInputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [parseResult, setParseResult] = useState<StudentCsvParseResult | null>(
    null
  );
  const [importResults, setImportResults] = useState<
    BulkStudentImportRowResult[] | null
  >(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    setServerError(null);
    setImportResults(null);

    const file = event.target.files?.[0];
    if (!file) {
      setFileName(null);
      setParseResult(null);
      return;
    }

    setFileName(file.name);
    const parsed = await parseAndValidateStudentsCsv(file, classes);
    setParseResult(parsed);
  }

  function handleClear() {
    setFileName(null);
    setParseResult(null);
    setServerError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function handleImport() {
    if (!parseResult || parseResult.validInputs.length === 0) return;
    setServerError(null);
    setImportResults(null);

    startTransition(async () => {
      const res = await bulkImportStudentsAction(parseResult.validInputs);
      if (!res.ok) {
        setServerError(res.error ?? "Could not import students.");
        return;
      }

      setImportResults(res.results);
      handleClear();
    });
  }

  function handleDownloadCredentialsCsv() {
    if (!importResults) return;
    const created = importResults.filter((r) => r.ok && r.credentials);
    if (created.length === 0) return;

    const csv = buildCsvContent(
      ["Row", "Full Name", "Student ID", "Temporary Password"],
      created.map((r) => [
        String(r.rowNumber),
        r.credentials!.fullName,
        r.credentials!.studentCode,
        r.credentials!.password,
      ])
    );

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "new-student-credentials.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function handlePrintAllSlips() {
    const root = document.documentElement;
    root.dataset.printingSlip = "true";

    const cleanup = () => {
      delete root.dataset.printingSlip;
      window.removeEventListener("afterprint", cleanup);
    };

    window.addEventListener("afterprint", cleanup);
    window.print();
    window.setTimeout(cleanup, 1000);
  }

  const createdRows = (importResults ?? []).filter(
    (r): r is BulkStudentImportRowResult & { credentials: NonNullable<BulkStudentImportRowResult["credentials"]> } =>
      r.ok && Boolean(r.credentials)
  );
  const failedRows = (importResults ?? []).filter((r) => !r.ok);

  return (
    <div className="flex flex-col gap-5">
      {importResults ? (
        <div className="flex flex-col gap-4">
          <Card className="border-teal bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold text-ink">
                    Import summary
                  </h2>
                  <Badge variant="teal">{createdRows.length} created</Badge>
                  {failedRows.length > 0 ? (
                    <Badge variant="accent">{failedRows.length} failed</Badge>
                  ) : null}
                </div>
                <p className="mt-1 text-sm text-muted">
                  Copy, download, or print these one-time passwords now. They
                  will not be shown again once you leave this screen.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {createdRows.length > 0 ? (
                  <>
                    <Button
                      variant="primary"
                      onClick={handleDownloadCredentialsCsv}
                    >
                      Download credentials CSV
                    </Button>
                    <Button variant="secondary" onClick={handlePrintAllSlips}>
                      Print all slips
                    </Button>
                  </>
                ) : null}
                <Button
                  variant="secondary"
                  onClick={() => setImportResults(null)}
                >
                  Done
                </Button>
              </div>
            </div>

            {failedRows.length > 0 ? (
              <div
                role="alert"
                className="mt-4 rounded-[10px] border border-accent bg-bg p-3.5"
              >
                <p className="text-sm font-semibold text-accent">
                  Some rows could not be created:
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-ink">
                  {failedRows.map((row) => (
                    <li key={`fail-${row.rowNumber}`}>
                      Row {row.rowNumber} ({row.fullName}): {row.error}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </Card>

          {createdRows.length > 0 ? (
            <div
              data-login-slip="true"
              className="grid gap-4 sm:grid-cols-2"
            >
              {createdRows.map((row) => (
                <Card
                  key={row.credentials.studentCode}
                  className="border-teal bg-white"
                >
                  <p className="font-display text-xs font-semibold uppercase tracking-[0.14em] text-accent">
                    {COLLEGE_NAME}
                  </p>
                  <p className="mt-1 text-base font-semibold text-ink">
                    {row.credentials.fullName}
                  </p>
                  <dl className="mt-3 grid grid-cols-2 gap-3 rounded-[10px] border border-line bg-bg p-3">
                    <div>
                      <dt className="text-[11px] font-medium uppercase tracking-wider text-muted">
                        Student ID
                      </dt>
                      <dd className="mt-0.5 font-display text-lg font-bold text-ink">
                        {row.credentials.studentCode}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-medium uppercase tracking-wider text-muted">
                        Password
                      </dt>
                      <dd className="mt-0.5 font-mono text-base font-semibold text-ink">
                        {row.credentials.password}
                      </dd>
                    </div>
                  </dl>
                </Card>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <Card className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-ink">
              Import students from CSV
            </h2>
            <p className="mt-1 text-sm text-muted">
              Columns: <code className="text-xs">full_name</code> (required) and{" "}
              <code className="text-xs">classes</code> (optional, semicolon or
              comma-separated class names or IDs). Maximum 200 rows, 2 MB.
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            disabled={isPending}
            onClick={() => downloadStudentsTemplateCsv(classes)}
          >
            Download template
          </Button>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={fileInputId} className="text-sm font-medium text-ink">
            Choose CSV file (.csv)
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              id={fileInputId}
              type="file"
              accept=".csv,text/csv"
              disabled={isPending}
              onChange={handleFileChange}
              className="min-h-[44px] flex-1 rounded-[10px] border border-line bg-white px-3.5 py-2 text-sm text-ink file:mr-3 file:rounded-md file:border file:border-line file:bg-bg file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-ink hover:file:bg-line/50 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
            />
            {fileName ? (
              <Button
                type="button"
                variant="secondary"
                disabled={isPending}
                onClick={handleClear}
              >
                Clear
              </Button>
            ) : null}
          </div>
        </div>

        {isPending ? (
          <UploadProgressIndicator
            label="Creating student accounts..."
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
              {parseResult.errors.length > 0 ? (
                <Badge variant="accent">
                  {parseResult.errors.length}{" "}
                  {parseResult.errors.length === 1 ? "error" : "errors"}
                </Badge>
              ) : (
                <Badge variant="teal">All rows valid</Badge>
              )}
            </div>

            {parseResult.errors.length > 0 ? (
              <div
                role="alert"
                className="rounded-[10px] border border-accent bg-bg p-4"
              >
                <p className="text-sm font-semibold text-accent">
                  Fix these CSV errors before importing:
                </p>
                <ul className="mt-2 max-h-48 list-disc space-y-1 overflow-y-auto pl-5 text-sm text-ink">
                  {parseResult.errors.map((err, idx) => (
                    <li key={`${idx}-${err}`}>{err}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <>
                <div className="max-h-72 overflow-auto rounded-[10px] border border-line">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-line bg-bg text-xs font-semibold uppercase tracking-wider text-muted">
                        <th className="px-4 py-2">Row</th>
                        <th className="px-4 py-2">Full name</th>
                        <th className="px-4 py-2">Classes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line bg-white">
                      {parseResult.rows.map((row) => (
                        <tr key={row.rowNumber}>
                          <td className="px-4 py-2 font-mono text-xs text-muted">
                            {row.rowNumber}
                          </td>
                          <td className="px-4 py-2 font-medium text-ink">
                            {row.fullName}
                          </td>
                          <td className="px-4 py-2 text-xs text-muted">
                            {row.classLabels.length > 0
                              ? row.classLabels.join(", ")
                              : "None"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex justify-end">
                  <Button
                    type="button"
                    variant="primary"
                    isLoading={isPending}
                    onClick={handleImport}
                  >
                    Import {parseResult.validInputs.length}{" "}
                    {parseResult.validInputs.length === 1
                      ? "student"
                      : "students"}
                  </Button>
                </div>
              </>
            )}
          </div>
        ) : null}

        {serverError ? (
          <p role="alert" className="text-sm font-medium text-accent">
            {serverError}
          </p>
        ) : null}
      </Card>
    </div>
  );
}
