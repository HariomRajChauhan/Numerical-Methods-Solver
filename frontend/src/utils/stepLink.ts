import type { DataTable, Step } from "../types/api";

/** The table row that belongs to a step. */
export interface StepLink {
  table: number;
  row: number;
}

type StepWord = "iteration" | "step" | "sweep";

const COLUMNS: Record<StepWord, string[]> = {
  iteration: ["iteration"],
  sweep: ["sweep"],
  step: ["k", "step"],
};

/** "Iteration 4" is iteration 4, and "First iteration (k = 1)" is iteration 1. */
export function stepNumber(title: string): { word: StepWord; number: number } | null {
  const numbered = /^(iteration|step|sweep)\s+(\d+)\b/i.exec(title.trim());
  if (numbered) {
    return { word: numbered[1].toLowerCase() as StepWord, number: Number(numbered[2]) };
  }
  const first = /^first\s+(iteration|step|sweep)\b/i.exec(title.trim());
  return first ? { word: first[1].toLowerCase() as StepWord, number: 1 } : null;
}

/**
 * Find the row for each step by the number in its title, never by position:
 * some solvers write working for only part of their rows.
 */
export function linkSteps(steps: Step[], tables: DataTable[]): (StepLink | null)[] {
  return steps.map((step) => {
    const wanted = stepNumber(step.title);
    if (!wanted) return null;
    for (const [table, { columns, rows }] of tables.entries()) {
      if (!COLUMNS[wanted.word].includes((columns[0] ?? "").trim().toLowerCase())) continue;
      const row = rows.findIndex(
        ([first]) => first !== null && first !== "" && Number(first) === wanted.number,
      );
      if (row >= 0) return { table, row };
    }
    return null;
  });
}
