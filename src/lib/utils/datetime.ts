export const COLOMBO_TIME_ZONE = "Asia/Colombo";
// Sri Lanka Standard Time is UTC+05:30 year-round (no DST)
const COLOMBO_OFFSET = "+05:30";

export function getCurrentColomboYear(): number {
  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone: COLOMBO_TIME_ZONE,
    year: "numeric",
  }).format(new Date());

  return Number(formatted);
}

export function formatColomboDate(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("en-GB", {
    timeZone: COLOMBO_TIME_ZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function formatColomboDateTime(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("en-GB", {
    timeZone: COLOMBO_TIME_ZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

/**
 * Converts a UTC ISO timestamp into "YYYY-MM-DDTHH:mm" in Asia/Colombo
 * for `<input type="datetime-local">`.
 */
export function utcIsoToColomboDateTimeLocal(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: COLOMBO_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const lookup = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";

  const year = lookup("year");
  const month = lookup("month");
  const day = lookup("day");
  // Some engines emit "24" for midnight in h23; normalize to "00"
  const rawHour = lookup("hour");
  const hour = rawHour === "24" ? "00" : rawHour;
  const minute = lookup("minute");

  return `${year}-${month}-${day}T${hour}:${minute}`;
}

/**
 * Converts an `<input type="datetime-local">` value ("YYYY-MM-DDTHH:mm")
 * interpreted in Asia/Colombo (+05:30) into a UTC ISO string for Postgres.
 */
export function colomboDateTimeLocalToUtcIso(localValue: string): string | null {
  const trimmed = localValue.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    return null;
  }

  const parsed = new Date(`${trimmed}:00${COLOMBO_OFFSET}`);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  // Reject impossible calendar dates that rolled over (e.g. Feb 30)
  if (utcIsoToColomboDateTimeLocal(parsed.toISOString()) !== trimmed) {
    return null;
  }

  return parsed.toISOString();
}

export function getCurrentColomboDateInput(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: COLOMBO_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const lookup = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";

  return `${lookup("year")}-${lookup("month")}-${lookup("day")}`;
}

export function formatDateOnly(dateValue: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue.trim());
  if (!match) {
    return dateValue || "—";
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcDate = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));

  if (Number.isNaN(utcDate.getTime())) {
    return dateValue;
  }

  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(utcDate);
}
