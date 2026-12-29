import type { DataTable } from "../types/api";
import { formatNumber, plainText } from "./format";

/** How every number of one column is written, so that the decimal points line up. */
export interface ColumnFormat {
  numeric: boolean;
  decimals: number;
  /** The column has values such as 9.5e-7, so every cell leaves room for a power of ten. */
  powers: boolean;
}

export interface CellNumber {
  /** The number without its power of ten, with a plain ASCII minus. */
  digits: string;
  power: number | null;
}

type Cell = DataTable["rows"][number][number];

/** Difference tables end an entry that the formula uses with an asterisk: `5.000000 *`. */
const MARKED = /\s\*$/;

export function isMarked(cell: Cell | undefined): boolean {
  return typeof cell === "string" && MARKED.test(cell) && cellNumber(cell) !== null;
}

/** The number in a cell. Solvers also send numbers as text, such as `2.3\times 10^{-7}`. */
export function cellNumber(cell: Cell | undefined): number | null {
  if (typeof cell === "number") return Number.isFinite(cell) ? cell : null;
  if (typeof cell !== "string" || cell.trim() === "") return null;
  const value = Number(plainText(cell).replace(MARKED, ""));
  return Number.isFinite(value) ? value : null;
}

function needsPower(value: number): boolean {
  return value !== 0 && (Math.abs(value) >= 1e6 || Math.abs(value) < 1e-4);
}

export function columnFormat(table: DataTable, column: number, precision = 6): ColumnFormat {
  const values = table.rows
    .map((row) => cellNumber(row[column]))
    .filter((value): value is number => value !== null);
  if (values.length === 0) return { numeric: false, decimals: 0, powers: false };
  if (values.every(Number.isInteger)) return { numeric: true, decimals: 0, powers: false };

  const decimals = values.map((value) => {
    const text = formatNumber(value, precision).split("e")[0];
    return text.split(".")[1]?.replace(/0+$/, "").length ?? 0;
  });
  return { numeric: true, decimals: Math.max(...decimals), powers: values.some(needsPower) };
}

export function formatTableNumber(value: number, format: ColumnFormat): CellNumber {
  if (format.powers && needsPower(value)) {
    const [digits, power] = value.toExponential(format.decimals).split("e");
    return { digits, power: Number(power) };
  }
  // A value that rounds to zero must not read "-0.000000".
  return { digits: value.toFixed(format.decimals).replace(/^-(?=0(\.0*)?$)/, ""), power: null };
}

/** The shown number as plain text, for a cell's accessible name. */
export function cellLabel({ digits, power }: CellNumber): string {
  const text = digits.replace("-", "−");
  return power === null ? text : `${text} × 10^${String(power).replace("-", "−")}`;
}
