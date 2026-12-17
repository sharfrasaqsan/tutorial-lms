import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { redactContext, redactText } from "../redact";

export function testRedactHelpers(): void {
  const safeCtx = redactContext({
    examId: "11111111-1111-4111-8111-111111111111",
    password: "super-secret-password",
    signedUrl: "https://example.supabase.co/storage/v1/object/sign/notes/a.pdf?token=abc123",
    correct_option: "B",
    answerKey: "C",
    attemptCount: 5,
  });

  assert.deepEqual(safeCtx, {
    examId: "11111111-1111-4111-8111-111111111111",
    password: "[REDACTED]",
    signedUrl: "[REDACTED]",
    correct_option: "[REDACTED]",
    answerKey: "[REDACTED]",
    attemptCount: 5,
  });

  assert.equal(
    redactText("GET https://x.supabase.co/obj?token=secret123"),
    "GET https://x.supabase.co/obj?token=[REDACTED]"
  );

  assert.equal(
    redactText("Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3OCJ9.sig12345678"),
    "Bearer [REDACTED_JWT]"
  );
}


describe("redact helpers", () => {
  it("redacts sensitive context keys and tokens/JWTs in text", () => {
    testRedactHelpers();
  });
});
