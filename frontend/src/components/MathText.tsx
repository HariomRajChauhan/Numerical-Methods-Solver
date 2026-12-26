import { LatexView } from "./LatexView";

// `$...$`, numbers such as 4.7\times 10^{-5}, and symbols such as l_{11} or A^{-1}.
const MATH = /(\$[^$]+\$|-?\d+(?:\.\d+)?\\times\s*10\^\{-?\d+\}|[A-Za-z]+[_^]\{[^}]*\})/;

/** A sentence from the solver with its LaTeX fragments typeset inline. */
export function MathText({ text }: { text: string }) {
  // split() with one capture group puts the matched fragments at odd positions.
  return text
    .split(MATH)
    .map((part, index) =>
      index % 2 === 1 ? <LatexView key={index} latex={part.replace(/^\$|\$$/g, "")} /> : part,
    );
}
