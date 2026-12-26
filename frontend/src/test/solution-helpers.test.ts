import { describe, expect, it } from "vitest";

import type { DataTable, Step } from "../types/api";
import { lockedLength, lockingColumns } from "../utils/lockedDigits";
import { firstStepSaysGiven, givenItems, mainResult, sameInputs } from "../utils/problem";
import { linkSteps, stepNumber } from "../utils/stepLink";
import { columnFormat, formatTableNumber } from "../utils/tableFormat";
import { splitWorking, workingBlocks } from "../utils/workingLines";
import type { MethodMeta } from "../types/api";

const step = (title: string): Step => ({ title, latex: "", note: "" });
const table = (columns: string[], rows: DataTable["rows"], title = "Iterations"): DataTable => ({
  title,
  columns,
  rows,
});

describe("step link", () => {
  it("reads the number in the title", () => {
    expect(stepNumber("Iteration 4")).toEqual({ word: "iteration", number: 4 });
    expect(stepNumber("First iteration (k = 1)")).toEqual({ word: "iteration", number: 1 });
    expect(stepNumber("Sweep 12: residual")).toEqual({ word: "sweep", number: 12 });
    expect(stepNumber("Setup")).toBeNull();
    expect(stepNumber("Step size")).toBeNull();
  });

  it("links by number and never by position", () => {
    const rows = table(["k", "x"], [[0, 1], [5, 2], ["10", 3]]);
    const steps = [step("Setup"), step("Step 5"), step("Step 10"), step("Step 7")];
    expect(linkSteps(steps, [rows])).toEqual([null, { table: 0, row: 1 }, { table: 0, row: 2 }, null]);
  });

  it("needs the table that matches the word in the title", () => {
    const sweeps = table(["Sweep", "u1"], [[1, 2]]);
    const iterations = table(["Iteration", "x"], [[1, 2]]);
    expect(linkSteps([step("Iteration 1")], [sweeps, iterations])).toEqual([{ table: 1, row: 0 }]);
    expect(linkSteps([step("Step 1")], [sweeps, iterations])).toEqual([null]);
  });
});

describe("digits that lock into place", () => {
  const converged = (result: Record<string, unknown>) => ({ status: "converged" as const, result });

  it("marks the digits of a root up to the first difference", () => {
    expect(lockedLength("1.500000", "1.324718")).toBe("1.".length);
    expect(lockedLength("1.328125", "1.324718")).toBe("1.32".length);
    expect(lockedLength("1.324718", "1.324718")).toBe("1.324718".length);
  });

  it("handles negative numbers and values that approach from below", () => {
    expect(lockedLength("-0.532000", "-0.532089")).toBe("-0.5320".length);
    expect(lockedLength("0.532000", "-0.532089")).toBe(0);
    expect(lockedLength("-1.500000", "-2.500000")).toBe(0);
    expect(lockedLength("1.999", "2.000")).toBe(0);
    expect(lockedLength("9.999", "10.000")).toBe(0);
  });

  it("finds the column whose last value is closest, further right on a tie", () => {
    const bisection = table(
      ["Iteration", "a", "b", "c", "f(c)", "Error |c|"],
      [
        [1, 1, 2, 1.5, 0.875, 0.5],
        [2, 1.3247, 1.3248, 1.324718, 1.324718, 1.324718],
      ],
    );
    expect(lockingColumns(bisection, converged({ root: 1.324718 }))).toEqual(
      new Map([[3, 1.324718]]),
    );
    const tie = table(["Iteration", "x_k", "x_(k+1)"], [[1, 2, 2]]);
    expect([...lockingColumns(tie, converged({ root: 2 })).keys()]).toEqual([2]);
  });

  it("matches vectors by name and the Power Method by its estimate", () => {
    const vector = table(["Iteration", "x1", "x2", "Largest change"], [[1, 0.9, 1.9, 1]]);
    expect(lockingColumns(vector, converged({ solution: { x1: 1, x2: 2 } }))).toEqual(
      new Map([
        [1, 1],
        [2, 2],
      ]),
    );
    const nodes = table(["Sweep", "u1", "u2"], [[1, 40, 50]]);
    expect(lockingColumns(nodes, converged({ u1: 42.8, u2: 52.6, h: 1 })).size).toBe(2);
    const power = table(["Iteration", "lambda estimate"], [[1, "4.7"]]);
    expect(lockingColumns(power, converged({ eigenvalue: 4.73, eigenvector: [1, 1] }))).toEqual(
      new Map([[1, 4.73]]),
    );
  });

  it("marks nothing without convergence or outside iteration tables", () => {
    const rows = table(["Iteration", "x"], [[1, 1.3]]);
    expect(lockingColumns(rows, { status: "max_iter", result: { root: 1.3 } }).size).toBe(0);
    const nodes = table(["k", "x"], [[1, 1.3]]);
    expect(lockingColumns(nodes, converged({ root: 1.3 })).size).toBe(0);
  });
});

describe("lines of working", () => {
  it("breaks at the solver's own line breaks only", () => {
    expect(splitWorking("a = 1\\\\ b = 2\\\\[4pt] c = 3")).toEqual(["a = 1", "b = 2", "c = 3"]);
    const matrix = "A = \\begin{bmatrix}1 & 2\\\\ 3 & 4\\end{bmatrix}\\\\ \\{x\\}";
    expect(splitWorking(matrix)).toEqual([
      "A = \\begin{bmatrix}1 & 2\\\\ 3 & 4\\end{bmatrix}",
      "\\{x\\}",
    ]);
    // An interval on a new line is not a spacing option.
    expect(splitWorking("a\\\\ [1, 2]")).toEqual(["a", "[1, 2]"]);
  });

  it("keeps a step that cannot be split safely as one block", () => {
    const broken = "\\begin{bmatrix}1\\\\ 2";
    expect(splitWorking(broken)).toEqual([broken]);
    expect(workingBlocks(broken)).toEqual([broken]);
  });

  it("lines up neighbouring equals signs and leaves other lines alone", () => {
    expect(workingBlocks("c = 1\\\\ f(c) = 2\\\\ \\text{Stop}")).toEqual([
      "\\begin{aligned}c &= 1\\\\[0.35em] f(c) &= 2\\end{aligned}",
      "\\text{Stop}",
    ]);
    // The relation inside braces or \left…\right is not the one to align.
    expect(workingBlocks("\\sum_{k=1} x = 3\\\\ y \\approx 4")[0]).toContain(
      "\\sum_{k=1} x &= 3",
    );
    expect(workingBlocks("")).toEqual([]);
  });
});

describe("table numbers", () => {
  const rows = table(["Iteration", "x", "note"], [
    [1, 1.5, "start"],
    [2, "2.5\\times 10^{-7}", null],
    [3, -0.00000001, "end"],
  ]);

  it("gives each column one number of decimals", () => {
    expect(columnFormat(rows, 0)).toEqual({ numeric: true, decimals: 0, powers: false });
    const format = columnFormat(rows, 1);
    expect(format).toEqual({ numeric: true, decimals: 1, powers: true });
    expect(formatTableNumber(1.5, format)).toEqual({ digits: "1.5", power: null });
    expect(formatTableNumber(2.5e-7, format)).toEqual({ digits: "2.5", power: -7 });
    expect(columnFormat(rows, 2).numeric).toBe(false);
  });

  it("never shows a negative zero", () => {
    const format = { numeric: true, decimals: 3, powers: false };
    expect(formatTableNumber(-0.0000001, format).digits).toBe("0.000");
    expect(formatTableNumber(-0.5, format).digits).toBe("-0.500");
  });
});

describe("the problem and its answer", () => {
  const field = { required: true, help: "", placeholder: "", options: [], default: null };
  const meta = {
    input_schema: [
      { ...field, key: "function", label: "Function f(x)", type: "function" },
      { ...field, key: "A", label: "Matrix A", type: "matrix" },
      { ...field, key: "tolerance", label: "Tolerance (stopping error)", type: "tolerance" },
    ],
  } as unknown as MethodMeta;
  const inputs = { function: "x^2", A: [[1, 2]], tolerance: 1e-6 };

  it("writes the inputs as given values", () => {
    expect(givenItems(meta, inputs)).toEqual([
      { key: "function", label: "f(x)", kind: "math", value: "x^2" },
      {
        key: "A",
        label: "Matrix A",
        kind: "latex",
        value: "\\begin{bmatrix}1 & 2\\end{bmatrix}",
      },
      { key: "tolerance", label: "Tolerance", kind: "text", value: "0.000001" },
    ]);
  });

  it("leaves the given values out only when the first step has them all", () => {
    const items = givenItems(meta, inputs);
    expect(firstStepSaysGiven(items, { title: "", latex: "A = 1, 2", note: "" })).toBe(false);
    expect(firstStepSaysGiven(items, { title: "", latex: "1, 2, 0.000001", note: "" })).toBe(true);
    expect(firstStepSaysGiven(items, undefined)).toBe(false);
  });

  it("picks the value the student asked for", () => {
    expect(mainResult({ x0: 0, y_end: 2.5 })).toEqual({ key: "y_end", value: 2.5 });
    expect(mainResult({ u_mid_final: 1 })).toEqual({ key: "u_mid_final", value: 1 });
    expect(mainResult({})).toBeNull();
  });

  it("notices edits after solving, but not a change of notation", () => {
    expect(sameInputs({ a: "1" }, { a: 1 })).toBe(true);
    expect(sameInputs({ p: "0, 1\n1, 2" }, { p: [[0, 1], [1, 2]] })).toBe(true);
    expect(sameInputs({ a: "2" }, { a: 1 })).toBe(false);
  });
});
