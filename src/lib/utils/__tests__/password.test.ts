import { describe, expect, it } from "vitest";
import { generateReadablePassword } from "../password";

const EXPECTED_PATTERN = /^[a-hj-km-np-z2-9]{4}-[a-hj-km-np-z2-9]{4}-[a-hj-km-np-z2-9]{4}$/;

describe("generateReadablePassword", () => {
  it("generates xxxx-xxxx-xxxx passwords using only the unambiguous alphabet", () => {
    for (let i = 0; i < 100; i += 1) {
      const pw = generateReadablePassword();
      expect(pw).toHaveLength(14);
      expect(pw).toMatch(EXPECTED_PATTERN);
      expect(pw).not.toMatch(/[0o1li]/);
    }
  });

  it("produces 10,000 unique passwords without collisions", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 10_000; i += 1) {
      seen.add(generateReadablePassword());
    }
    expect(seen.size).toBe(10_000);
  });
});
