import { describe, expect, it } from "vitest";
import {
  colomboDateTimeLocalToUtcIso,
  formatDateOnly,
  utcIsoToColomboDateTimeLocal,
} from "../datetime";

describe("colomboDateTimeLocalToUtcIso", () => {
  it("converts Asia/Colombo local datetime to UTC ISO and round-trips", () => {
    const local = "2026-12-20T09:30";
    const utcIso = colomboDateTimeLocalToUtcIso(local);
    expect(utcIso).toBe("2026-12-20T04:00:00.000Z");
    expect(utcIsoToColomboDateTimeLocal(utcIso!)).toBe(local);
  });

  it("handles midnight boundary across UTC date change", () => {
    const local = "2026-01-01T00:15";
    const utcIso = colomboDateTimeLocalToUtcIso(local);
    expect(utcIso).toBe("2025-12-31T18:45:00.000Z");
    expect(utcIsoToColomboDateTimeLocal(utcIso!)).toBe(local);
  });

  it("rejects malformed strings and impossible calendar dates", () => {
    expect(colomboDateTimeLocalToUtcIso("")).toBeNull();
    expect(colomboDateTimeLocalToUtcIso("2026-12-20")).toBeNull();
    expect(colomboDateTimeLocalToUtcIso("2026-02-30T10:00")).toBeNull();
    expect(colomboDateTimeLocalToUtcIso("2026-13-01T10:00")).toBeNull();
    expect(colomboDateTimeLocalToUtcIso("2026-04-31T10:00")).toBeNull();
  });
});

describe("formatDateOnly", () => {
  it("formats YYYY-MM-DD in en-GB format", () => {
    expect(formatDateOnly("2026-12-17")).toBe("17 Dec 2026");
    expect(formatDateOnly("2026-01-05")).toBe("05 Jan 2026");
  });

  it("falls back cleanly for invalid strings", () => {
    expect(formatDateOnly("")).toBe("—");
    expect(formatDateOnly("not-a-date")).toBe("not-a-date");
  });
});
