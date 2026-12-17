import { describe, expect, it } from "vitest";
import { buildShuffledOptions } from "../option-shuffle";

const SAMPLE_OPTIONS = {
  option_a: "Volt",
  option_b: "Ampere",
  option_c: "Ohm",
  option_d: "Watt",
};

describe("buildShuffledOptions", () => {
  it("is deterministic for the same shuffleSeed and questionId", () => {
    const first = buildShuffledOptions(
      987654,
      "11111111-1111-1111-1111-111111111111",
      SAMPLE_OPTIONS
    );
    const second = buildShuffledOptions(
      987654,
      "11111111-1111-1111-1111-111111111111",
      SAMPLE_OPTIONS
    );
    expect(first).toEqual(second);
  });

  it("produces a valid permutation of A-D for originalKey and ordered A-D for displayLetter", () => {
    for (let seed = 1; seed <= 50; seed += 1) {
      const result = buildShuffledOptions(
        seed * 7919,
        `q-${seed}`,
        SAMPLE_OPTIONS
      );
      expect(result.map((r) => r.displayLetter)).toEqual(["A", "B", "C", "D"]);
      const sortedOriginal = [...result.map((r) => r.originalKey)].sort();
      expect(sortedOriginal).toEqual(["A", "B", "C", "D"]);

      for (const item of result) {
        const expectedText =
          item.originalKey === "A"
            ? SAMPLE_OPTIONS.option_a
            : item.originalKey === "B"
              ? SAMPLE_OPTIONS.option_b
              : item.originalKey === "C"
                ? SAMPLE_OPTIONS.option_c
                : SAMPLE_OPTIONS.option_d;
        expect(item.text).toBe(expectedText);
      }
    }
  });
});
