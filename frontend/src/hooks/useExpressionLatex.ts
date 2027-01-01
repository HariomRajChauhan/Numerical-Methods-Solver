import { useEffect, useState } from "react";

import { normalizeMath } from "../utils/mathNormalize";

interface ExpressionLatex {
  latex: string;
  error: string | null;
}

const EMPTY: ExpressionLatex = { latex: "", error: null };

/**
 * Typesets what a student typed, such as `x^3 - x - 1`. mathjs is only a
 * preview; the backend parser decides what is accepted.
 */
export function useExpressionLatex(text: string): ExpressionLatex {
  const [rendered, setRendered] = useState<ExpressionLatex & { text: string }>({
    ...EMPTY,
    text: "",
  });

  useEffect(() => {
    if (!text.trim()) return;
    let active = true;
    void import("mathjs")
      .then(({ parse }) => {
        const node = parse(normalizeMath(text));
        const latex = node.toTex({ parenthesis: "keep", implicit: "hide" });
        if (active) setRendered({ text, latex, error: null });
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : "Preview engine unavailable.";
        if (active) setRendered({ text, latex: "", error: message });
      });
    return () => {
      active = false;
    };
  }, [text]);

  return text.trim() && rendered.text === text ? rendered : EMPTY;
}
