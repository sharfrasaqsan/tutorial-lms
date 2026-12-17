/**
 * Neutralizes spreadsheet formula injection (CSV/Excel) by prefixing cells
 * starting with =, +, -, @, tab, or CR with a single quote before escaping.
 */
export function escapeCsvCell(value: string): string {
  const neutralized = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replaceAll('"', '""')}"`;
  }
  return neutralized;
}

export function buildCsvContent(
  header: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<string>>
): string {
  const lines = [
    header.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];
  return `\uFEFF${lines.join("\r\n")}`;
}
