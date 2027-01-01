/** Splits a solver step into its lines of working and lines up the equals signs. */

const RELATION = /^(=|<|>|\\approx|\\leq?(?![a-zA-Z])|\\geq?(?![a-zA-Z])|\\equiv(?![a-zA-Z]))/;
/** A longer left side pushes the equals signs too far across the page. */
const MAX_LEFT_LENGTH = 18;

/** Call `visit` for each position outside braces, \left…\right and \begin…\end. */
function scanTopLevel(latex: string, visit: (index: number) => number | void): boolean {
  let depth = 0;
  let index = 0;
  while (index < latex.length) {
    const rest = latex.slice(index);
    const group = /^\\(begin|end|left|right)(?![a-zA-Z])/.exec(rest);
    if (group) {
      depth += group[1] === "begin" || group[1] === "left" ? 1 : -1;
      index += group[0].length;
    } else if (rest[0] === "{" || rest[0] === "}") {
      depth += rest[0] === "{" ? 1 : -1;
      index += 1;
    } else {
      if (depth === 0) {
        const next = visit(index);
        if (next !== undefined) {
          index = next;
          continue;
        }
      }
      // Skip a whole command, so "\\" and "\{" are never read as something else.
      index += /^\\([a-zA-Z]+|.)/s.exec(rest)?.[0].length ?? 1;
    }
    if (depth < 0) return false;
  }
  return depth === 0;
}

/** The lines of a step. Matrices and other blocks are never broken. */
export function splitWorking(latex: string): string[] {
  const lines: string[] = [];
  let start = 0;
  const safe = scanTopLevel(latex, (index) => {
    const lineBreak = /^\\\\(\s*\[-?[\d.]+\s*(?:pt|em|ex|mu|mm)\])?/.exec(latex.slice(index));
    if (!lineBreak) return undefined;
    lines.push(latex.slice(start, index));
    start = index + lineBreak[0].length;
    return start;
  });
  if (!safe) return [latex];
  lines.push(latex.slice(start));
  return lines.map((line) => line.trim()).filter(Boolean);
}

/** The line with an alignment mark before its first relation, or null when it has none. */
function markRelation(line: string): string | null {
  // An existing "&" would add a second column to the block.
  if (line.includes("&")) return null;
  let position = -1;
  scanTopLevel(line, (index) => {
    if (position < 0 && RELATION.test(line.slice(index))) position = index;
  });
  if (position <= 0) return null;
  const left = line
    .slice(0, position)
    .replace(/\\[a-zA-Z]+|[{}_^\\\s]/g, "");
  return left.length > MAX_LEFT_LENGTH
    ? null
    : `${line.slice(0, position)}&${line.slice(position)}`;
}

/**
 * The step as blocks to typeset one below the other. Neighbouring lines with a
 * relation share one block, so that their equals signs stand under each other.
 */
export function workingBlocks(latex: string): string[] {
  const blocks: string[] = [];
  let group: { marked: string; line: string }[] = [];

  function flush(): void {
    if (group.length === 1) blocks.push(group[0].line);
    else if (group.length > 1) {
      const rows = group.map(({ marked }) => marked).join("\\\\[0.35em] ");
      blocks.push(`\\begin{aligned}${rows}\\end{aligned}`);
    }
    group = [];
  }

  for (const line of splitWorking(latex)) {
    const marked = markRelation(line);
    if (marked) group.push({ marked, line });
    else {
      flush();
      blocks.push(line);
    }
  }
  flush();
  return blocks;
}
