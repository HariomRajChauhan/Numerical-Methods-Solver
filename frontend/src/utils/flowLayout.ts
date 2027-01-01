import type { FlowBlock } from "../content/flowcharts";

/**
 * Places the symbols of a flowchart. Lengths are in units of 1/16 rem, so the
 * drawing grows with the display size. The main path runs straight down at x = 0.
 */

export type ShapeKind = "terminal" | "io" | "process" | "decision";

export interface FlowShape {
  kind: ShapeKind;
  /** The middle of the symbol. */
  x: number;
  y: number;
  width: number;
  height: number;
  lines: string[];
}

export interface FlowLine {
  points: [number, number][];
  arrow: boolean;
}

export interface FlowLabel {
  text: "Yes" | "No";
  x: number;
  y: number;
}

export interface FlowLayout {
  shapes: FlowShape[];
  lines: FlowLine[];
  labels: FlowLabel[];
  left: number;
  width: number;
  height: number;
}

/** 0.875 rem mono text. */
export const FLOW_FONT = 14;
export const FLOW_LINE = 20;
export const FLOW_SLANT = 14;
const CHAR = FLOW_FONT * 0.64;
const GAP = 26;
/** Room for a "Yes" or "No" beside a line that runs down. */
const LABEL_GAP = 34;
/** Room for a "Yes" or "No" above a line that runs sideways. */
const SIDE_GAP = 44;
const LANE = 26;
const JOIN = 14;
const COLUMN_GAP = 28;
const PADDING = 6;

/** A placed piece of the chart. The way in is at the top and the way out at the bottom, both at x = 0. */
interface Part {
  shapes: FlowShape[];
  lines: FlowLine[];
  labels: FlowLabel[];
  left: number;
  right: number;
  height: number;
  /** How far below the top the first symbol starts. */
  entry: number;
  /** Whether the path goes on after this piece. */
  open: boolean;
}

function emptyPart(): Part {
  return { shapes: [], lines: [], labels: [], left: 0, right: 0, height: 0, entry: 0, open: true };
}

/** Breaks a text at its own line breaks, and at spaces where a line is too long. */
export function wrapText(text: string, max: number): string[] {
  return text.split("\n").flatMap((statement) => {
    const lines: string[] = [];
    let line = "";
    for (const word of statement.split(" ")) {
      if (line && line.length + word.length + 1 > max) {
        lines.push(line);
        line = word;
      } else {
        line = line ? `${line} ${word}` : word;
      }
    }
    return [...lines, line];
  });
}

function shape(kind: ShapeKind, text: string): FlowShape {
  const lines = wrapText(text, kind === "decision" ? 22 : 38);
  const textWidth = Math.max(...lines.map((line) => line.length)) * CHAR;
  const textHeight = lines.length * FLOW_LINE;
  const at = { kind, x: 0, y: 0, lines };
  if (kind === "decision") {
    const width = textWidth * 1.45 + 36;
    // The corners of the text must stay inside the diamond.
    return { ...at, width, height: textHeight / (1 - textWidth / width) + 6 };
  }
  if (kind === "terminal") return { ...at, width: textWidth + 40, height: textHeight + 14 };
  const slant = kind === "io" ? 2 * FLOW_SLANT : 0;
  return { ...at, width: Math.max(96, textWidth + 28) + slant, height: textHeight + 18 };
}

function add(target: Part, part: Part, dx: number, dy: number): void {
  target.shapes.push(...part.shapes.map((item) => ({ ...item, x: item.x + dx, y: item.y + dy })));
  target.labels.push(...part.labels.map((item) => ({ ...item, x: item.x + dx, y: item.y + dy })));
  target.lines.push(
    ...part.lines.map((line) => ({
      ...line,
      points: line.points.map(([x, y]): [number, number] => [x + dx, y + dy]),
    })),
  );
  target.left = Math.max(target.left, part.left - dx);
  target.right = Math.max(target.right, part.right + dx);
  target.height = Math.max(target.height, part.height + dy);
}

function line(target: Part, arrow: boolean, ...points: [number, number][]): void {
  target.lines.push({ points, arrow });
  for (const [x] of points) {
    target.left = Math.max(target.left, -x);
    target.right = Math.max(target.right, x);
  }
}

function single(kind: ShapeKind, text: string): Part {
  const item = shape(kind, text);
  const half = item.width / 2;
  return {
    ...emptyPart(),
    shapes: [{ ...item, y: item.height / 2 }],
    left: half,
    right: half,
    height: item.height,
    open: kind !== "terminal",
  };
}

function simplePart(block: FlowBlock): Part | null {
  if (block.kind === "process" || block.kind === "io") return single(block.kind, block.text);
  if (block.kind === "end") return single("terminal", block.text ?? "End");
  return null;
}

/** An ending of one or two symbols, which fits beside the main path. */
function isShortEnding(blocks: FlowBlock[]): boolean {
  return blocks.length > 0 && blocks.length <= 3 && blocks.at(-1)?.kind === "end" &&
    blocks.every((block) => block.kind !== "decision" && block.kind !== "loop");
}

interface Diamond {
  half: number;
  /** The height of its left and right corners. */
  middle: number;
  bottom: number;
  /** Where the row ends, including an ending beside the diamond. */
  rowEnd: number;
}

/** A diamond at the top of the piece, with an optional short ending to its right. */
function placeDiamond(
  part: Part,
  text: string,
  top: number,
  ending?: { label: "Yes" | "No"; blocks: FlowBlock[] },
): Diamond {
  const item = shape("decision", text);
  const sides = (ending?.blocks ?? []).map((block) => simplePart(block)!);
  const row = Math.max(item.height, ...sides.map((side) => side.height));
  const middle = top + row / 2;
  const half = item.width / 2;
  part.shapes.push({ ...item, y: middle });
  part.left = Math.max(part.left, half);
  part.right = Math.max(part.right, half);
  part.height = Math.max(part.height, top + row);
  let x = half;
  sides.forEach((side, index) => {
    const gap = index === 0 ? SIDE_GAP : GAP;
    // The slanted sides of a symbol start further in at half its height.
    const inset = side.shapes[0].kind === "io" ? FLOW_SLANT / 2 : 0;
    line(part, true, [x, middle], [x + gap + inset, middle]);
    add(part, side, x + gap + side.left, middle - side.height / 2);
    x += gap + side.left + side.right - inset;
  });
  if (ending) part.labels.push({ text: ending.label, x: half + 16, y: middle - 9 });
  return { half, middle, bottom: middle + item.height / 2, rowEnd: top + row };
}

/** The line down from a diamond to the next piece, with its label. */
function placeBelow(part: Part, diamond: Diamond, label: "Yes" | "No", next: Part): number {
  const top = Math.max(diamond.bottom, diamond.rowEnd) + (next.shapes.length ? LABEL_GAP : GAP);
  line(part, next.shapes.length > 0, [0, diamond.bottom], [0, top + next.entry]);
  part.labels.push({ text: label, x: 18, y: diamond.bottom + 17 });
  add(part, next, 0, top);
  return top + next.height;
}

function placeDecision(block: Extract<FlowBlock, { kind: "decision" }>): Part {
  const part = emptyPart();
  const { yes, no, text } = block;
  const side = isShortEnding(yes) ? "Yes" : isShortEnding(no) ? "No" : null;
  if (side) {
    const [ending, rest] = side === "Yes" ? [yes, no] : [no, yes];
    const diamond = placeDiamond(part, text, 0, { label: side, blocks: ending });
    const next = placeSequence(rest);
    part.height = placeBelow(part, diamond, side === "Yes" ? "No" : "Yes", next);
    part.open = next.open;
    return part;
  }

  const diamond = placeDiamond(part, text, 0);
  const { half, middle } = diamond;
  const first = placeSequence(yes);
  const second = placeSequence(no);
  if ((yes.length === 0 && second.open) || (no.length === 0 && first.open)) {
    // One branch does nothing: it passes the other one on the right.
    const [label, next] = yes.length ? (["Yes", first] as const) : (["No", second] as const);
    const end = placeBelow(part, diamond, label, next);
    const lane = Math.max(next.right, half) + LANE;
    const join = end + JOIN;
    line(part, false, [0, end], [0, join]);
    line(part, false, [half, middle], [lane, middle], [lane, join], [0, join]);
    part.labels.push({ text: label === "Yes" ? "No" : "Yes", x: half + 14, y: middle - 9 });
    part.height = join;
    return part;
  }

  // Two branches with work of their own stand side by side.
  const top = diamond.rowEnd + GAP;
  const columns = [
    { label: "Yes" as const, next: first, x: -Math.max(first.right + COLUMN_GAP / 2, half + 16) },
    { label: "No" as const, next: second, x: Math.max(second.left + COLUMN_GAP / 2, half + 16) },
  ];
  const join = top + Math.max(first.height, second.height) + JOIN;
  part.open = first.open || second.open;
  for (const { label, next, x } of columns) {
    const direction = Math.sign(x);
    line(
      part,
      next.shapes.length > 0,
      [direction * half, middle],
      [x, middle],
      [x, top + next.entry],
    );
    part.labels.push({ text: label, x: direction * (half + 14), y: middle - 9 });
    add(part, next, x, top);
    if (next.open) line(part, false, [x, top + next.height], [x, join], [0, join]);
  }
  part.height = part.open ? join : join - JOIN;
  return part;
}

function placeLoop(block: Extract<FlowBlock, { kind: "loop" }>, rest: FlowBlock[]): Part {
  const part = emptyPart();
  const short = isShortEnding(rest);
  // The way back joins the main path just above the diamond.
  part.entry = GAP;
  const diamond = placeDiamond(
    part,
    block.text,
    GAP,
    short ? { label: "No", blocks: rest } : undefined,
  );
  const body = placeSequence(block.body);
  const end = placeBelow(part, diamond, "Yes", body);
  const turn = end + JOIN;
  const back = -(Math.max(body.left, diamond.half) + LANE);
  line(part, true, [0, end], [0, turn], [back, turn], [back, GAP / 3], [0, GAP / 3]);
  part.height = turn;
  part.open = !short;
  if (!short) {
    const lane = Math.max(body.right, diamond.half) + LANE;
    const join = turn + JOIN;
    line(
      part,
      false,
      [diamond.half, diamond.middle],
      [lane, diamond.middle],
      [lane, join],
      [0, join],
    );
    part.labels.push({ text: "No", x: diamond.half + 14, y: diamond.middle - 9 });
    part.height = join;
  }
  return part;
}

function placeSequence(blocks: FlowBlock[]): Part {
  const part = emptyPart();
  for (const [index, block] of blocks.entries()) {
    const next =
      block.kind === "decision"
        ? placeDecision(block)
        : block.kind === "loop"
          ? placeLoop(block, blocks.slice(index + 1))
          : simplePart(block)!;
    if (index === 0) {
      part.entry = next.entry;
      add(part, next, 0, 0);
    } else {
      const from = part.height;
      line(part, true, [0, from], [0, from + GAP + next.entry]);
      add(part, next, 0, from + GAP);
    }
    if (!next.open) {
      part.open = false;
      break;
    }
  }
  return part;
}

export function layoutFlowchart(blocks: FlowBlock[]): FlowLayout {
  const part = single("terminal", "Start");
  const rest = placeSequence(blocks);
  const from = part.height;
  line(part, true, [0, from], [0, from + GAP + rest.entry]);
  add(part, rest, 0, from + GAP);
  return {
    shapes: part.shapes,
    lines: part.lines,
    labels: part.labels,
    left: -part.left - PADDING,
    width: part.left + part.right + 2 * PADDING,
    height: part.height + PADDING,
  };
}

/** The number of symbols, without Start and End. */
export function countSymbols(blocks: FlowBlock[]): number {
  return blocks.reduce((sum, block) => {
    if (block.kind === "end") return sum;
    if (block.kind === "decision") return sum + 1 + countSymbols(block.yes) + countSymbols(block.no);
    if (block.kind === "loop") return sum + 1 + countSymbols(block.body);
    return sum + 1;
  }, 0);
}
