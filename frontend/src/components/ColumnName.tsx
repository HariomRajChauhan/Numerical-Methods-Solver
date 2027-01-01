/** `c_k`, `x_{i+1}`, `2^(i-1)` and `A^-1`, but not the underscore of a longer word. */
const SCRIPT =
  /((?<![A-Za-z])[A-Za-z]|[|)\d])(')?([_^])(?:\(([^()]*)\)|\{([^{}]*)\}|(-?[A-Za-z0-9]+))/g;

/** Text from the solver, such as a table heading, with its subscripts and powers typeset. */
export function ColumnName({ name }: { name: string }) {
  const parts: (string | { base: string; raised: boolean; script: string })[] = [];
  let end = 0;
  for (const match of name.matchAll(SCRIPT)) {
    const [whole, base, prime = "", mark, round, curly, plain] = match;
    parts.push(name.slice(end, match.index), {
      base: base + prime,
      raised: mark === "^",
      // y^(2) is the second derivative, so its brackets have a meaning.
      script: mark === "^" && /^\d+$/.test(round ?? "") ? `(${round})` : (round ?? curly ?? plain),
    });
    end = match.index + whole.length;
  }
  parts.push(name.slice(end));
  return parts.map((part, index) => {
    if (typeof part === "string") return part.replace(/ - /g, " − ");
    const Script = part.raised ? "sup" : "sub";
    return (
      <span key={index}>
        {part.base}
        <Script>{part.script.replace(/-/g, "−")}</Script>
      </span>
    );
  });
}
