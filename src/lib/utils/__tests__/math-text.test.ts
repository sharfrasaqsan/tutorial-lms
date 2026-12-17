import katex from "katex";
import { describe, expect, it } from "vitest";
import { parseMathSegments } from "../math-text";

describe("parseMathSegments", () => {
  it("parses plain text, inline $...$, escaped \\$, and unmatched $", () => {
    expect(parseMathSegments("Plain text only")).toEqual([
      { type: "text", value: "Plain text only" },
    ]);

    expect(parseMathSegments("Solve $x^2 + 2x + 1 = 0$ for $x$.")).toEqual([
      { type: "text", value: "Solve " },
      { type: "math", value: "x^2 + 2x + 1 = 0" },
      { type: "text", value: " for " },
      { type: "math", value: "x" },
      { type: "text", value: "." },
    ]);

    expect(parseMathSegments("Costs \\$50 and $a+b$")).toEqual([
      { type: "text", value: "Costs $50 and " },
      { type: "math", value: "a+b" },
    ]);

    expect(parseMathSegments("Unclosed $10 price")).toEqual([
      { type: "text", value: "Unclosed $10 price" },
    ]);

    expect(parseMathSegments("Empty $$ delimiters")).toEqual([
      { type: "text", value: "Empty $$ delimiters" },
    ]);
  });
});

describe("KaTeX mathml + trust:false safety", () => {
  it("blocks javascript: hrefs and raw HTML payloads when trust is false", () => {
    const renderedHref = katex.renderToString("\\href{javascript:alert(1)}{click}", {
      output: "mathml",
      trust: false,
      throwOnError: false,
      strict: "ignore",
    });
    expect(renderedHref).not.toContain("<a ");
    expect(renderedHref).not.toContain("href=");
    expect(renderedHref).not.toContain("<script");
    expect(renderedHref).toContain("<mtext>\\href</mtext>");

    const renderedHtml = katex.renderToString("<img src=x onerror=alert(1)>", {
      output: "mathml",
      trust: false,
      throwOnError: false,
      strict: "ignore",
    });
    expect(renderedHtml).not.toContain("<img");
    expect(renderedHtml).toContain("&lt;img");
  });

  it("renders valid math as MathML without HTML spans", () => {
    const output = katex.renderToString("\\frac{a}{b}", {
      output: "mathml",
      trust: false,
      throwOnError: false,
    });
    expect(output).toContain("<math");
    expect(output).toContain("<mfrac>");
    expect(output).not.toContain("katex-html");
  });
});
