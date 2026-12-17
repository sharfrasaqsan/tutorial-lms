import { describe, expect, it } from "vitest";
import { resolveLoginEmail, studentCodeToSyntheticEmail } from "../identifier";
import { resolveSafeNextPath } from "../safe-redirect";

describe("resolveLoginEmail", () => {
  it("converts student IDs to synthetic @students.invalid emails", () => {
    expect(resolveLoginEmail("S26-001")).toBe("s26-001@students.invalid");
    expect(resolveLoginEmail("  s26-042  ")).toBe("s26-042@students.invalid");
    expect(studentCodeToSyntheticEmail("S26-100")).toBe(
      "s26-100@students.invalid"
    );
  });

  it("preserves real emails containing @ in lowercase", () => {
    expect(resolveLoginEmail("Owner@College.LK")).toBe("owner@college.lk");
  });
});

describe("resolveSafeNextPath", () => {
  it("blocks protocol-relative, backslash, and absolute URLs", () => {
    expect(resolveSafeNextPath("//evil.com", "student")).toBe("/home");
    expect(resolveSafeNextPath("//evil.com", "admin")).toBe("/admin");
    expect(resolveSafeNextPath("\\evil", "student")).toBe("/home");
    expect(resolveSafeNextPath("/foo\\bar", "student")).toBe("/home");
    expect(resolveSafeNextPath("https://evil.com", "student")).toBe("/home");
    expect(resolveSafeNextPath("/redirect?url=https://evil.com", "student")).toBe(
      "/home"
    );
  });

  it("enforces role boundaries on /admin vs student routes", () => {
    expect(resolveSafeNextPath("/admin/exams", "student")).toBe("/home");
    expect(resolveSafeNextPath("/admin", "student")).toBe("/home");
    expect(resolveSafeNextPath("/login", "student")).toBe("/home");
    expect(resolveSafeNextPath("/", "student")).toBe("/home");
    expect(resolveSafeNextPath("/exams/start/123", "student")).toBe(
      "/exams/start/123"
    );

    expect(resolveSafeNextPath("/admin/students", "admin")).toBe(
      "/admin/students"
    );
    expect(resolveSafeNextPath("/home", "admin")).toBe("/admin");

    expect(resolveSafeNextPath("/admin/notes", "assistant")).toBe(
      "/admin/notes"
    );
    expect(resolveSafeNextPath("/admin/students", "assistant")).toBe(
      "/admin/notes"
    );
  });
});
