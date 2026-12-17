"use client";

import { useEffect, useMemo, useRef } from "react";
import katex from "katex";
import { parseMathSegments } from "@/lib/utils/math-text";

function MathSpan({ tex }: { tex: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    try {
      katex.render(tex, el, {
        output: "mathml",
        trust: false,
        throwOnError: false,
        strict: "ignore",
      });
    } catch {
      el.textContent = tex;
    }
  }, [tex]);

  return (
    <span ref={ref} className="inline-block align-middle">
      {tex}
    </span>
  );
}

/**
 * Safely renders plain text with optional inline LaTeX (`$...$`) using KaTeX
 * (`output: "mathml"`, `trust: false`, never `dangerouslySetInnerHTML`).
 */
export function RichMathText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const segments = useMemo(() => parseMathSegments(text), [text]);

  return (
    <span className={className}>
      {segments.map((seg, idx) =>
        seg.type === "math" ? (
          <MathSpan key={idx} tex={seg.value} />
        ) : (
          <span key={idx}>{seg.value}</span>
        )
      )}
    </span>
  );
}
