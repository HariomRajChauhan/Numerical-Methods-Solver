import type { DataTable, SolveResponse } from "../types/api";
import { cellNumber } from "./tableFormat";

/** Columns that hold errors or function values, never estimates of the answer. */
const NOT_AN_ESTIMATE = /^(Error|Largest change|f\(|f'\(|\|)/;
const SCALAR_RESULTS = ["root", "fixed_point", "value"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function namedValues(result: Record<string, unknown>): [string, number][] {
  const named = isRecord(result.named_solution)
    ? result.named_solution
    : isRecord(result.solution)
      ? result.solution
      : Object.fromEntries(Object.entries(result).filter(([key]) => /^u\d+$/.test(key)));
  const entries = Object.entries(named).filter((entry): entry is [string, number] =>
    Number.isFinite(entry[1]),
  );
  if (entries.length === 0 && Number.isFinite(result.eigenvalue)) {
    return [["lambda estimate", result.eigenvalue as number]];
  }
  return entries;
}

/** The column whose last value is closest to the answer; the one further right wins a tie. */
function closestColumn(table: DataTable, answer: number): number {
  let best = -1;
  let distance = Infinity;
  for (let column = 1; column < table.columns.length; column += 1) {
    if (NOT_AN_ESTIMATE.test(table.columns[column].trim())) continue;
    const values = table.rows
      .map((row) => cellNumber(row[column]))
      .filter((value) => value !== null);
    const last = values.at(-1);
    if (last === undefined) continue;
    if (Math.abs(last - answer) <= distance) {
      best = column;
      distance = Math.abs(last - answer);
    }
  }
  return best;
}

/** For each column that approaches the answer, the final value it approaches. */
export function lockingColumns(
  table: DataTable,
  response: Pick<SolveResponse, "status" | "result">,
): Map<number, number> {
  const columns = new Map<number, number>();
  const iterative =
    /^(iteration|sweep)$/i.test((table.columns[0] ?? "").trim()) ||
    table.title.startsWith("Diagonal convergence");
  if (response.status !== "converged" || !iterative) return columns;

  for (const [name, value] of namedValues(response.result)) {
    const column = table.columns.indexOf(name);
    if (column > 0) columns.set(column, value);
  }
  if (columns.size > 0) return columns;

  const key = SCALAR_RESULTS.find((name) => Number.isFinite(response.result[name]));
  if (!key) return columns;
  const answer = response.result[key] as number;
  const column = closestColumn(table, answer);
  if (column > 0) columns.set(column, answer);
  return columns;
}

/**
 * How many leading characters of a value already match the answer. Both must be
 * written with the same number of decimals. Nothing matches when the sign or the
 * number of digits before the decimal point differs, so 1.999 is not "almost" 2.000.
 */
export function lockedLength(value: string, answer: string): number {
  const whole = (text: string): string => text.split(".")[0].replace(/\d/g, "0");
  if (whole(value) !== whole(answer)) return 0;
  let length = 0;
  while (length < value.length && value[length] === answer[length]) length += 1;
  // A minus sign alone is not a matching digit.
  return /\d/.test(value.slice(0, length)) ? length : 0;
}
