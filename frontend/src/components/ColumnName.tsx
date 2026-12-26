/** `c_k` and `c_(k-1)` in a solver heading, but not the underscore of a longer word. */
const SUBSCRIPT = /(?<![A-Za-z])([A-Za-z])_(?:\(([^()]*)\)|([A-Za-z0-9]+))/g;

/** A table heading from the solver with its subscripts typeset. */
export function ColumnName({ name }: { name: string }) {
  const parts: (string | { base: string; sub: string })[] = [];
  let end = 0;
  for (const match of name.matchAll(SUBSCRIPT)) {
    parts.push(name.slice(end, match.index), { base: match[1], sub: match[2] ?? match[3] });
    end = match.index + match[0].length;
  }
  parts.push(name.slice(end));
  return parts.map((part, index) =>
    typeof part === "string" ? (
      part.replace(/ - /g, " − ")
    ) : (
      <span key={index}>
        {part.base}
        <sub>{part.sub.replace(/-/g, "−")}</sub>
      </span>
    ),
  );
}
