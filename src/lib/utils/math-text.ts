export interface MathSegment {
  type: "text" | "math";
  value: string;
}

/**
 * Splits plain text into literal text segments and `$...$` inline LaTeX
 * segments. Escaped `\$` renders as a literal `$`. Unmatched `$` or empty
 * `$$` delimiters are preserved as plain text.
 */
export function parseMathSegments(input: string): MathSegment[] {
  if (!input) return [];

  const segments: MathSegment[] = [];
  let textBuf = "";
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    if (ch === "\\" && input[i + 1] === "$") {
      textBuf += "$";
      i += 2;
      continue;
    }

    if (ch === "$") {
      // Find closing unescaped "$"
      let closeIdx = -1;
      let j = i + 1;
      while (j < input.length) {
        if (input[j] === "\\" && input[j + 1] === "$") {
          j += 2;
          continue;
        }
        if (input[j] === "$") {
          closeIdx = j;
          break;
        }
        j += 1;
      }

      if (closeIdx > i + 1) {
        const inner = input.slice(i + 1, closeIdx);
        if (inner.trim().length > 0) {
          if (textBuf) {
            segments.push({ type: "text", value: textBuf });
            textBuf = "";
          }
          segments.push({ type: "math", value: inner });
          i = closeIdx + 1;
          continue;
        }
      }
    }

    textBuf += ch;
    i += 1;
  }

  if (textBuf) {
    segments.push({ type: "text", value: textBuf });
  }

  return segments;
}
