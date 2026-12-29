import type { DataTable } from "../types/api";
import { cellNumber } from "./tableFormat";

const OPERATORS: Record<string, string> = { Delta: "Δ", nabla: "∇", delta: "δ" };

/**
 * The title and the headings as a student writes them. The solver sends a difference
 * table as "… (D = Delta)" with the columns Dy, Dy2, which are Δy and Δ²y.
 */
export function tableNames({ title, columns }: DataTable): { title: string; columns: string[] } {
  const match = /(\w) = (Delta|nabla|delta)\b/.exec(title);
  if (!match) return { title, columns };
  const operator = OPERATORS[match[2]];
  const name = new RegExp(`^${match[1]}y(\\d*)$`);
  const power = (order: string): string => order.replace(/\d/g, (digit) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(digit)]);
  return {
    title: title.replace(/\s*\([^()]*\)$/, ""),
    columns: columns.map((column) =>
      column.replace(name, (_, order: string) => `${operator}${power(order)}y`),
    ),
  };
}

export interface TableExtras {
  /** Whether a cell is a given boundary or starting value. */
  boundary: ((row: number, column: number) => boolean) & { shown: boolean };
  /** The sum of the weighted function values, below their column. */
  total: { column: number; value: number } | null;
}

const POSITION = /^x = /;

/** What a table needs besides its rows. The rules read its columns, never the method. */
export function tableExtras({ title, columns, rows }: DataTable): TableExtras {
  const first = columns.findIndex((name) => POSITION.test(name));
  const isGrid = first > 0 && columns.slice(first).every((name) => POSITION.test(name));
  // On a full grid all four edges are given. In time, the last row is a result.
  const full = columns[0].trim() === "y";
  const boundary = Object.assign(
    (row: number, column: number): boolean =>
      isGrid &&
      column >= first &&
      (column === first ||
        column === columns.length - 1 ||
        row === 0 ||
        (full && row === rows.length - 1)),
    { shown: isGrid },
  );

  const column = columns.findIndex((name) => /^w_i f\(x_i\)$/.test(name.trim()));
  const values = column < 0 ? [] : rows.map((row) => cellNumber(row[column]));
  const numbers = values.filter((value): value is number => value !== null);
  const total =
    column > 0 && numbers.length > 1 && numbers.length === rows.length && !/rows? shown/i.test(title)
      ? { column, value: numbers.reduce((sum, value) => sum + value, 0) }
      : null;
  return { boundary, total };
}
