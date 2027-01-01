import { useExpressionLatex } from "../hooks/useExpressionLatex";
import type { GivenItem } from "../utils/problem";
import { shortNumber } from "../utils/format";
import { LatexView } from "./LatexView";
import { NumberText } from "./NumberText";

/** One given value: an expression, a matrix or a plain number. */
function GivenValue({ item }: { item: GivenItem }) {
  const { latex } = useExpressionLatex(item.kind === "math" ? item.value : "");
  if (item.kind === "latex") return <LatexView latex={item.value} />;
  if (latex) return <LatexView latex={latex} />;
  const number = item.value.trim() === "" ? NaN : Number(item.value);
  return <NumberText text={Number.isFinite(number) ? shortNumber(number) : item.value} />;
}

/** The problem in the student's own words: `f(x) = x³ − x − 1`, `Lower bound a = 1`, … */
export function GivenList({ items, className = "" }: { items: GivenItem[]; className?: string }) {
  return (
    <ul className={`flex flex-wrap items-center gap-x-6 gap-y-1 ${className}`}>
      {items.map((item) => (
        <li key={item.key} className="max-w-full overflow-x-auto">
          {item.kind === "math" && /\(/.test(item.label) ? (
            <LatexView latex={item.label.replace(/′/g, "'")} />
          ) : (
            item.label
          )}
          {" = "}
          <GivenValue item={item} />
        </li>
      ))}
    </ul>
  );
}
