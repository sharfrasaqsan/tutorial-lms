import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { buildCsvContent, escapeCsvCell } from "../csv";

export function testCsvFormulaNeutralization(): void {
  assert.equal(escapeCsvCell("=SUM(A1:A2)"), "'=SUM(A1:A2)");
  assert.equal(escapeCsvCell("+123"), "'+123");
  assert.equal(escapeCsvCell("-10"), "'-10");
  assert.equal(escapeCsvCell("@cmd"), "'@cmd");
  assert.equal(escapeCsvCell("\tfoo"), "'\tfoo");
  assert.equal(escapeCsvCell("\rbar"), "\"'\rbar\"");
  assert.equal(escapeCsvCell("Normal, text"), "\"Normal, text\"");
  assert.equal(escapeCsvCell("He said \"hi\""), "\"He said \"\"hi\"\"\"");
  assert.equal(escapeCsvCell("=1+1,2"), "\"'=1+1,2\"");

  const csv = buildCsvContent(["Name", "Formula"], [["Alice", "=1+1"]]);
  assert.equal(csv, "\uFEFFName,Formula\r\nAlice,'=1+1");
}


describe("csv helpers", () => {
  it("neutralizes formula prefixes and escapes quotes/commas/newlines", () => {
    testCsvFormulaNeutralization();
  });
});
