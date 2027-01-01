import type { DataTable, SolveResponse } from "../types/api";
import { formatNumber, formatResultValue, shortNumber } from "./format";
import { matrixLatex, numberLatex, symbolLatex } from "./symbols";

/** One line of an answer: a name in words or in LaTeX, and its value. */
export interface AnswerEntry {
  label?: string;
  latex?: string;
  /** Plain text, with powers of ten as `1e-6`. */
  value?: string;
  /** A value that has to be typeset, such as a vector. */
  valueLatex?: string;
}

/** What the student was asked for, taken from the shape of the result. */
export interface Answer {
  entries: AnswerEntry[];
  /** Node values stand in as many columns as the grid has. */
  columns?: number;
  /** An expression in the solver's own syntax that belongs in the answer. */
  expression?: { role: "integrand" | "equation"; text: string };
  /** What "Copy answer" copies. */
  text: string;
  /** Result keys that the answer already shows. */
  keys: string[];
}

type Result = SolveResponse["result"];

const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isNumbers = (value: unknown): value is number[] =>
  Array.isArray(value) && value.length > 0 && value.every(isNumber);

export const isNumberMatrix = (value: unknown): value is number[][] =>
  Array.isArray(value) && value.length > 0 && value.every(isNumbers);

const place = (value: number): string => shortNumber(value, 6);

/** A limit or an end point, with multiples of π written as such. */
function placeLatex(value: number): string {
  const times = value / Math.PI;
  if (value !== 0 && Math.abs(times) <= 10 && Math.abs(times - Math.round(times)) < 1e-9) {
    const factor = Math.round(times);
    return `${factor === 1 ? "" : factor === -1 ? "-" : factor}\\pi`;
  }
  return numberLatex(place(value));
}

/** Names that students know by their capitals. */
const SHORT_NAMES: Record<string, string> = { sse: "SSE", rmse: "RMSE", r_squared: "R²" };

export function humanize(key: string): string {
  // "f(root)" is a formula, not a sentence.
  if (key.includes("(")) return key;
  const known = SHORT_NAMES[key];
  if (known) return known;
  const label = key.replace(/_/g, " ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function valuesLatex(values: unknown[][], precision = 6): string {
  return matrixLatex(
    values.map((row) => row.map((cell) => numberLatex(formatResultValue(cell, precision)))),
  );
}

/** The name the solver gives its polynomial: P(x) or S(x). */
function polynomialName(tables: DataTable[]): string {
  const column = tables
    .filter(({ columns }) => columns[0]?.trim() === "x")
    .flatMap(({ columns }) => columns)
    .find((name) => /^[A-Z]\(x\)$/.test(name.trim()));
  return column ? column.trim()[0] : "P";
}

/** How many nodes stand side by side on the grid. */
function gridColumns(tables: DataTable[], count: number): number {
  const nodes = tables.find(({ columns }) => columns[0] === "Node" && columns[1] === "x");
  const across = nodes ? new Set(nodes.rows.map((row) => row[1])).size : 0;
  return across > 0 && count % across === 0 ? across : 0;
}

function derivative(order: number): string {
  return order <= 3 ? `y${"'".repeat(order)}` : `y^{(${order})}`;
}

/** Entries without a plain text of their own, joined for the clipboard. */
function joined(names: string[], entries: AnswerEntry[]): string {
  return entries.map((entry, index) => `${names[index]} = ${entry.value}`).join(", ");
}

function named(record: Record<string, unknown>, precision: number): AnswerEntry[] {
  return Object.entries(record).map(([name, value]) => ({
    ...(symbolLatex(name) ? { latex: symbolLatex(name) as string } : { label: name }),
    value: formatResultValue(value, precision),
  }));
}

/** The value of y (or of every variable) at the end and at the points asked for. */
function odeAnswer(result: Result, precision: number): Answer | null {
  const targets = isNumbers(result.target_x) ? result.target_x : [];
  const values = Array.isArray(result.target_values) ? result.target_values : [];
  const entries: AnswerEntry[] = [];
  const names: string[] = [];
  const add = (name: string, x: number, value: unknown): void => {
    names.push(`${name}(${place(x)})`);
    entries.push({
      latex: `${symbolLatex(name) ?? name}(${placeLatex(x)})`,
      value: formatResultValue(value, precision),
    });
  };
  const variables = Array.isArray(result.variables) ? result.variables.map(String) : ["y"];
  const addAll = (x: number, value: unknown): void => {
    if (isNumber(value)) add("y", x, value);
    else if (Array.isArray(value)) value.forEach((item, i) => add(variables[i] ?? "y", x, item));
  };
  targets.forEach((x, index) => addAll(x, values[index]));
  if (isNumber(result.x_end)) addAll(result.x_end, result.y_end);
  if (entries.length === 0) return null;
  return {
    entries,
    text: joined(names, entries),
    keys: ["x_end", "y_end", "target_x", "target_values", "variables"],
  };
}

const KNOWN_WORDS: Record<string, string> = {
  absolute_error: "Absolute error",
  relative_error: "Relative error",
  relative_error_percent: "Relative error in %",
};

/**
 * Find the main answer. The rules look only at the shape and the names of the
 * result, so a new method needs no change here.
 */
export function mainAnswer(
  response: Pick<SolveResponse, "status" | "result" | "tables">,
  inputs: Record<string, unknown> = {},
  precision = 6,
): Answer | null {
  const { result, tables } = response;
  const number = (value: unknown): string => formatResultValue(value, precision);
  const single = (key: string, label: string | null, latex?: string): Answer => ({
    entries: [{ ...(latex ? { latex } : { label: label ?? humanize(key) }), value: number(result[key]) }],
    text: number(result[key]),
    keys: [key],
  });

  for (const key of ["root", "fixed_point"]) {
    if (isNumber(result[key])) return single(key, null);
  }

  // One value for each unknown of a non-linear system.
  if (isRecord(result.named_solution)) {
    return {
      entries: named(result.named_solution, precision),
      text: formatResultValue(result.named_solution, precision),
      keys: ["named_solution", "solution", "variables"],
    };
  }

  // The solution of A x = b, as a vector in brackets.
  if (isRecord(result.solution) && Object.keys(result.solution).length > 0) {
    const names = Object.keys(result.solution);
    const values = Object.values(result.solution);
    return {
      entries: [
        {
          latex: matrixLatex(names.map((name) => [symbolLatex(name) ?? `\\text{${name}}`])),
          valueLatex: valuesLatex(values.map((value) => [value]), precision),
        },
      ],
      text: formatResultValue(result.solution, precision),
      keys: ["solution", "solution_vector", "variable_order"],
    };
  }

  if (isNumber(result.eigenvalue)) {
    const vector = isNumbers(result.eigenvector) ? result.eigenvector : null;
    return {
      entries: [
        { latex: "\\lambda", value: number(result.eigenvalue) },
        ...(vector
          ? [
              {
                latex: "\\mathbf{x}",
                valueLatex: valuesLatex(vector.map((value) => [value]), precision),
              },
            ]
          : []),
      ],
      text: `${number(result.eigenvalue)}${vector ? `, eigenvector ${number(vector)}` : ""}`,
      keys: ["eigenvalue", "eigenvector", "lambda_estimate"],
    };
  }

  if (isNumberMatrix(result.inverse)) {
    return {
      entries: [{ latex: "A^{-1}", valueLatex: valuesLatex(result.inverse, precision) }],
      text: number(result.inverse),
      keys: ["inverse"],
    };
  }

  if (typeof result.equation === "string") {
    return {
      entries: [],
      expression: { role: "equation", text: result.equation },
      text: result.equation,
      keys: ["equation"],
    };
  }

  // Node values u1, u2, … in the places they have on the grid.
  const nodes = Object.keys(result).filter((key) => /^u\d+$/.test(key));
  if (nodes.length > 0) {
    const entries = nodes.map((key) => ({
      latex: symbolLatex(key) as string,
      value: number(result[key]),
    }));
    return {
      entries,
      columns: gridColumns(tables, nodes.length),
      text: joined(nodes, entries),
      keys: nodes,
    };
  }

  if (isNumber(result.value) && isNumber(result.a) && isNumber(result.b)) {
    const expression = inputs.source === "table" ? "" : String(inputs.function ?? "");
    return {
      entries: [
        {
          latex: `\\int_{${placeLatex(result.a)}}^{${placeLatex(result.b)}}`,
          value: number(result.value),
        },
      ],
      expression: { role: "integrand", text: expression },
      text: number(result.value),
      keys: ["value", "a", "b"],
    };
  }

  if (isNumbers(result.targets)) {
    const values = (Array.isArray(result.values) ? result.values : [result.value]) as unknown[];
    const name = polynomialName(tables);
    const entries = result.targets.map((x, index) => ({
      latex: `${name}(${placeLatex(x)})`,
      value: number(values[index]),
    }));
    if (values.length > 0) {
      const names = result.targets.map((x) => `${name}(${place(x)})`);
      return {
        entries,
        text: entries.length === 1 ? entries[0].value : joined(names, entries),
        keys: ["value", "values", "targets"],
      };
    }
  }

  if (isNumber(result.value) && isNumber(result.order) && isNumber(result.base_x)) {
    const x = isNumber(result.x)
      ? result.x
      : result.base_x + Number(result.p ?? 0) * Number(result.step ?? 0);
    return single("value", null, `${derivative(result.order)}(${placeLatex(x)})`);
  }

  const ode = odeAnswer(result, precision);
  if (ode) return ode;

  if (isNumber(result.u_mid_final) && isNumber(result.x_mid) && isNumber(result.t_final)) {
    return {
      ...single("u_mid_final", null, `u(${placeLatex(result.x_mid)},\\ ${placeLatex(result.t_final)})`),
      keys: ["u_mid_final", "x_mid", "t_final"],
    };
  }

  // The class of a PDE is a word.
  if (typeof result.classification === "string" && "discriminant_expression" in result) {
    return {
      entries: [{ label: "Type", value: humanize(result.classification) }],
      text: humanize(result.classification),
      keys: ["classification"],
    };
  }

  if (Array.isArray(result.extrema)) {
    const found = result.extrema.filter(isRecord);
    const entries = found.map(({ type, x, y }) => ({
      label: `${humanize(String(type))} at`,
      latex: `y(${placeLatex(Number(x))})`,
      value: number(y),
    }));
    return {
      entries: entries.length > 0 ? entries : [{ label: "Maxima and minima", value: "none" }],
      text: found.map(({ type, x, y }) => `${type} at x = ${number(x)}, y = ${number(y)}`).join("; "),
      keys: ["extrema", "count", "x", "y"],
    };
  }

  // Difference formulas give one value for each derivative.
  const derivatives = Object.keys(result).filter((key) =>
    /^u_[xyt]{1,2}(_(forward|backward|central))?$/.test(key),
  );
  if (derivatives.length > 0) {
    const names = derivatives.map((key) => key.replace(/^(u_[xyt]+)_(\w+)$/, "$1 ($2)"));
    const entries = derivatives.map((key) => {
      const [, symbol, scheme] = /^u_([xyt]+)(?:_(\w+))?$/.exec(key) as RegExpExecArray;
      return {
        latex: `u_{${symbol}}${scheme ? `\\ \\text{(${scheme})}` : ""}`,
        value: number(result[key]),
      };
    });
    return { entries, text: joined(names, entries), keys: derivatives };
  }

  if (isNumbers(result.leading_differences)) {
    const [symbol, node] =
      result.operator === "backward" ? ["\\nabla", "n"] : result.operator === "central" ? ["\\delta", "0"] : ["\\Delta", "0"];
    const values = result.leading_differences;
    return {
      entries: values.map((value, order) => ({
        latex: `${order === 0 ? "" : `${symbol}${order === 1 ? "" : `^{${order}}`}`} y_{${node}}`,
        value: number(value),
      })),
      text: number(values),
      keys: ["leading_differences", "operator"],
    };
  }

  const errors = Object.keys(KNOWN_WORDS).filter((key) => isNumber(result[key]));
  if (errors.length === 3 && isNumber(result.true_value)) {
    const entries = errors.map((key) => ({ label: KNOWN_WORDS[key], value: number(result[key]) }));
    return { entries, text: joined(errors.map((key) => KNOWN_WORDS[key]), entries), keys: errors };
  }

  if (response.status === "failed") return null;
  const key = ["reference_root", "value"].find((name) => isNumber(result[name])) ?? Object.keys(result)[0];
  return key === undefined ? null : single(key, null);
}

/** Values that a table already shows in full, or that only drive the page. */
const IN_A_TABLE = new Set([
  "central_differences",
  "cotes_latex",
  "comparison",
  "methods",
  "ranking",
  "coefficients",
  "converged",
]);

/** The other values of the result, without empty ones and without repeats. */
export function otherValues(result: Result, answer: Answer | null): [string, unknown][] {
  const shown = new Set([...(answer?.keys ?? []), "iterations"]);
  return Object.entries(result).filter(([key, value]) => {
    if (shown.has(key) || IN_A_TABLE.has(key)) return false;
    return value !== null && value !== undefined && value !== "" && !(Array.isArray(value) && value.length === 0);
  });
}

/** An interval such as [1.3247175, 1.3247185] needs enough decimals to tell its ends apart. */
export function formatDistinct(value: unknown, precision: number): string {
  let text = formatResultValue(value, precision);
  if (!Array.isArray(value) || value.length !== 2 || value[0] === value[1]) return text;
  for (let digits = precision; digits <= 12; digits += 1) {
    text = formatResultValue(value, digits);
    if (!isNumber(value[0]) || !isNumber(value[1])) break;
    if (formatNumber(value[0], digits) !== formatNumber(value[1], digits)) break;
  }
  return text;
}
