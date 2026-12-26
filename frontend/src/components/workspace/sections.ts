/** The eight sections of a solution, in reading order. */
export const SECTIONS = {
  answer: { label: "Answer", key: 1 },
  steps: { label: "Steps", key: 2 },
  table: { label: "Table", key: 3 },
  graph: { label: "Graph", key: 4 },
  // The flowchart came later, so the older shortcuts keep their numbers.
  flowchart: { label: "Flowchart", key: 8 },
  theory: { label: "Theory", key: 5 },
  pseudocode: { label: "Pseudocode", key: 6 },
  code: { label: "Code", key: 7 },
} as const;

export type SectionId = keyof typeof SECTIONS;
export type EvidenceId = Exclude<SectionId, "answer" | "steps">;

/** The sections on the evidence sheet, which stands beside the solution on large screens. */
export const EVIDENCE: EvidenceId[] = [
  "table",
  "graph",
  "flowchart",
  "theory",
  "pseudocode",
  "code",
];

/** The section for `Alt` and a number key, or undefined. */
export function sectionForKey(code: string): SectionId | undefined {
  const key = Number(/^Digit(\d)$/.exec(code)?.[1]);
  return (Object.keys(SECTIONS) as SectionId[]).find((id) => SECTIONS[id].key === key);
}

export function isSectionId(value: unknown): value is SectionId {
  return typeof value === "string" && Object.hasOwn(SECTIONS, value);
}

export function isEvidenceId(id: SectionId): id is EvidenceId {
  return (EVIDENCE as SectionId[]).includes(id);
}

export type SheetLayout = "one-sheet" | "side-by-side" | "two-halves";

/** The layout for a workspace width in rem. Mirrors the steps in `notebook.css`. */
export function sheetLayout(rem: number): SheetLayout {
  if (rem >= 118) return "two-halves";
  return rem >= 88 ? "side-by-side" : "one-sheet";
}

/** Which sections the evidence sheet shows. One section is never in both halves. */
export interface OpenEvidence {
  upper: EvidenceId;
  lower: EvidenceId;
}

export function openEvidence(
  open: OpenEvidence,
  id: EvidenceId,
  half: keyof OpenEvidence = "upper",
): OpenEvidence {
  const other = half === "upper" ? "lower" : "upper";
  const next = { ...open, [half]: id };
  // Choosing the section of the other half swaps the two.
  if (open[other] === id) next[other] = open[half];
  return next;
}
