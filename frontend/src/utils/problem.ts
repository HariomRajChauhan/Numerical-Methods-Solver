import type { InputField, MethodMeta, SolveResponse, Step } from "../types/api";
import { listText } from "./listText";

/** One input as a student would write it under "Given". */
export interface GivenItem {
  key: string;
  label: string;
  /** `math` is an expression in the solver's own syntax, `latex` is ready to typeset. */
  kind: "math" | "latex" | "text";
  value: string;
}

function isMatrix(value: unknown): value is unknown[][] {
  return Array.isArray(value) && value.length > 0 && value.every(Array.isArray);
}

function shortLabel(field: InputField): string {
  if (field.type === "function") {
    // "Function f(x)" is written as "f(x)".
    const name = /[A-Za-z]\w*['′]*\s*\([^)]*\)/.exec(field.label)?.[0];
    if (name) return name;
  }
  return field.label.replace(/\s*\([^)]*\)\s*$/, "");
}

export function givenItems(meta: MethodMeta, inputs: Record<string, unknown>): GivenItem[] {
  return meta.input_schema.flatMap((field): GivenItem[] => {
    const value = inputs[field.key];
    if (value === null || value === undefined || value === "") return [];
    if (field.type === "boolean" && typeof value === "boolean") {
      return [{ key: field.key, label: shortLabel(field), kind: "text", value: value ? "yes" : "no" }];
    }
    const base = { key: field.key, label: shortLabel(field) };
    if (field.type === "function") return [{ ...base, kind: "math", value: String(value) }];
    if (field.type === "matrix" && isMatrix(value)) {
      const rows = value.map((row) => row.map(String).join(" & ")).join("\\\\ ");
      return [{ ...base, kind: "latex", value: `\\begin{bmatrix}${rows}\\end{bmatrix}` }];
    }
    if (field.type === "data_points") {
      const pairs = listText(value).split("\n").filter(Boolean);
      return [{ ...base, kind: "text", value: pairs.map((pair) => `(${pair})`).join(", ") }];
    }
    const option = field.options.find((item) => item.value === value);
    return [{ ...base, kind: "text", value: option?.label ?? listText(value) }];
  });
}

/** Whether the solver's first step already lists every given number. */
export function firstStepSaysGiven(items: GivenItem[], first: Step | undefined): boolean {
  if (!first) return false;
  const numbers = (text: string): number[] =>
    (text.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi) ?? []).map(Number);
  const known = new Set(numbers(first.latex));
  return items
    .filter((item) => item.kind !== "math")
    .flatMap((item) => numbers(item.value))
    .every((value) => known.has(value));
}

/** Result keys that answer the question, in order. Other keys describe the run. */
const MAIN_KEYS = [
  "root",
  "fixed_point",
  "named_solution",
  "solution",
  "eigenvalue",
  "inverse",
  "equation",
  "value",
  "y_end",
];

/** The value a student is asked for. Falls back to the first value of the result. */
export function mainResult(
  result: SolveResponse["result"],
): { key: string; value: unknown } | null {
  const key = MAIN_KEYS.find((name) => result[name] !== undefined && result[name] !== null);
  const found = key ?? Object.keys(result)[0];
  return found === undefined ? null : { key: found, value: result[found] };
}

/** Whether the form still holds the problem behind the displayed answer. */
export function sameInputs(
  left: Record<string, unknown>,
  right: Record<string, unknown> | undefined,
): boolean {
  if (!right) return true;
  const text = (value: unknown): string => listText(value).replace(/\s+/g, "");
  return [...new Set([...Object.keys(left), ...Object.keys(right)])].every(
    (key) => text(left[key]) === text(right[key]),
  );
}
