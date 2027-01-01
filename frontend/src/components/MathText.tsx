import { LatexView } from "./LatexView";

// `$...$`, numbers such as 4.7\times 10^{-5}, symbols such as l_{11} or A^{-1}, and
// the short forms x_k, u_xx and h^2. Longer words, such as max_iter, stay as they are.
const MATH =
  /(\$[^$]+\$|-?\d+(?:\.\d+)?\\times\s*10\^\{-?\d+\}|[A-Za-z]+[_^]\{[^}]*\}|(?<![\w\\])[A-Za-z](?:_[A-Za-z0-9]{1,3}(?:\^\d+)?|\^\d+)(?![\w{^]))/;

/** `x_kj` needs braces, or only the k is lowered. */
function braced(part: string): string {
  if (part.startsWith("$")) return part.slice(1, -1);
  return part
    .replace(/^([A-Za-z])([_^])(\w+)/, (_, base: string, mark: string, index: string) =>
      /^[a-z]{3}$/i.test(index) ? `${base}${mark}{\\text{${index}}}` : `${base}${mark}{${index}}`,
    )
    .replace(/\^(\d+)$/, "^{$1}");
}

/** A sentence from the solver with its LaTeX fragments typeset inline. */
export function MathText({ text }: { text: string }) {
  // split() with one capture group puts the matched fragments at odd positions.
  return text
    .split(MATH)
    .map((part, index) =>
      index % 2 === 1 ? <LatexView key={index} latex={braced(part)} /> : part,
    );
}
