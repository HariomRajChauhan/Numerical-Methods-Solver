import type { DataTable } from "../types/api";

/** Human-readable formatting for solver results and table cells. */

export function formatNumber(value: number, precision = 6): string {
  if (!Number.isFinite(value)) return String(value);
  if (value === 0) return "0";
  const magnitude = Math.abs(value);
  if (magnitude >= 1e6 || magnitude < 1e-4) {
    return value.toExponential(Math.min(precision, 6));
  }
  const fixed = value.toFixed(precision);
  return fixed.includes(".") ? fixed.replace(/\.?0+$/, "") : fixed;
}

/** A number without filler zeros: `1.000000e-6` becomes `1e-6`. */
export function shortNumber(value: number, digits = 10): string {
  return formatNumber(Number(value.toPrecision(digits)), 10).replace(/\.?0+e/, "e");
}

/** Solver text shown without KaTeX: `2.3\times 10^{-7}` becomes `2.3e-7`, `l_{11}` becomes `l11`. */
export function plainText(text: string): string {
  return text
    .replace(/\\text\{--\}/g, "—")
    .replace(/\\text\{([^}]*)\}/g, "$1")
    .replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, "$1/$2")
    .replace(/(\d)\s*\\times\s*10\^\{(-?\d+)\}/g, "$1e$2")
    .replace(/([A-Za-z])_\{(\w+)\}/g, "$1$2");
}

export function formatCell(value: unknown, precision = 6): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "number") return formatNumber(value, precision);
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "string") return plainText(value);
  return JSON.stringify(value);
}

export function formatResultValue(value: unknown, precision = 6): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "number") return formatNumber(value, precision);
  if (Array.isArray(value)) {
    return `[${value.map((item) => formatResultValue(item, precision)).join(", ")}]`;
  }
  if (typeof value === "object") {
    return Object.entries(value)
      .map(([key, item]) => `${key} = ${formatResultValue(item, precision)}`)
      .join(", ");
  }
  return formatCell(value, precision);
}

/** Turn a solver table into CSV text (RFC-4180-ish: quote fields with commas). */
export function tableToCsv(table: DataTable, precision = 6): string {
  const escape = (text: string): string =>
    /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  const lines = [
    table.columns.map((column) => escape(column)).join(","),
    ...table.rows.map((row) => row.map((cell) => escape(formatCell(cell, precision))).join(",")),
  ];
  return lines.join("\n");
}
