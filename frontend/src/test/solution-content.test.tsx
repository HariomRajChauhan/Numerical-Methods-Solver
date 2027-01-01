import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CodePanel } from "../components/CodePanel";
import { ColumnName } from "../components/ColumnName";
import { DataTable } from "../components/DataTable";
import { ResultPanel } from "../components/ResultPanel";
import { TheoryPanel } from "../components/TheoryPanel";
import type { DataTable as Table, SolveResponse } from "../types/api";
import { mainAnswer, otherValues } from "../utils/answer";
import { codeTokens } from "../utils/codeTokens";
import { applyHighlight, highlightedSteps, plotHighlight } from "../utils/plotHighlight";
import { linkSteps } from "../utils/stepLink";
import { cellNumber, isMarked } from "../utils/tableFormat";
import { tableExtras, tableNames } from "../utils/tableShape";

function solved(result: Record<string, unknown>, extra: Partial<SolveResponse> = {}): SolveResponse {
  return {
    method: "any",
    status: "converged",
    result,
    steps: [],
    tables: [],
    plot: { traces: [], layout: {} },
    errors: { absolute: null, relative_percent: null, order_of_convergence: null },
    warnings: [],
    pseudocode: "",
    python_source: "",
    ...extra,
  };
}

describe("the main answer", () => {
  it("finds the answer by the shape of the result", () => {
    const text = (result: Record<string, unknown>, inputs = {}) =>
      mainAnswer(solved(result), inputs)?.text;
    expect(text({ root: 1.324718, iterations: 20 })).toBe("1.324718");
    expect(text({ named_solution: { x: 1, y: 2 } })).toBe("x = 1, y = 2");
    expect(text({ solution: { x1: 2, x2: -1 } })).toBe("x1 = 2, x2 = -1");
    expect(text({ equation: "y = 1 + 2*x" })).toBe("y = 1 + 2*x");
    expect(text({ value: 2, a: 0, b: 1 })).toBe("2");
    expect(text({ value: 7.25, values: [7.25], targets: [2.5] })).toBe("7.25");
    expect(text({ x_end: 1, y_end: 3.4 })).toBe("y(1) = 3.4");
    expect(text({ classification: "elliptic", discriminant_expression: "-4" })).toBe("Elliptic");
  });

  it("gives an eigenvalue together with its vector", () => {
    const answer = mainAnswer(solved({ eigenvalue: 5, eigenvector: [1, 0.5] }));
    expect(answer?.entries[0]).toEqual({ latex: "\\lambda", value: "5" });
    expect(answer?.entries[1].valueLatex).toContain("bmatrix");
  });

  it("shows no answer after a failure and repeats nothing", () => {
    expect(mainAnswer(solved({ rank: 2 }, { status: "failed" }))).toBeNull();
    const result = { root: 1, iterations: 3, "f(root)": 0, note: "", last: null };
    expect(otherValues(result, mainAnswer(solved(result)))).toEqual([["f(root)", 0]]);
  });

  it("calls an unfinished value the last estimate, outside the double box", () => {
    const { container } = render(
      <ResultPanel response={solved({ root: 1.3, iterations: 5 }, { status: "max_iter" })} />,
    );
    expect(screen.getByText(/Last estimate/)).toBeInTheDocument();
    expect(screen.getByText(/Stopped at the iteration limit after 5 iterations/)).toBeInTheDocument();
    expect(container.querySelector(".answer-box")).toBeNull();
  });

  it("compares the error with the tolerance only where that is true and useful", () => {
    const panel = (absolute: number) => (
      <ResultPanel
        response={solved(
          { root: 1.3, iterations: 5 },
          { errors: { absolute, relative_percent: null, order_of_convergence: null } },
        )}
        tolerance={1e-3}
      />
    );
    const { rerender } = render(panel(0.0005));
    expect(screen.getByText(/smaller than the tolerance/)).toBeInTheDocument();
    // Converged, but the error is the distance to the exact solution.
    rerender(panel(0.02));
    expect(screen.queryByText(/the tolerance/)).toBeNull();
  });
});

describe("marks on the graph", () => {
  const table: Table = {
    title: "Bisection iterations",
    columns: ["Iteration", "a", "b"],
    rows: [
      [1, 1, 2],
      [2, 1, 1.5],
    ],
  };
  const steps = ["Setup", "Iteration 1", "Iteration 2"].map((title) => ({
    title,
    latex: "",
    note: "",
  }));

  it("marks the interval, the line and the point that belong to the iteration", () => {
    const plot = {
      traces: [{ name: "f(x)" }, { name: "tangent 2" }, { name: "iterates", x: [5, 6], y: [0, 0] }],
      layout: {},
    };
    expect(plotHighlight(plot, 2, table, 1)).toEqual({
      interval: [1, 1.5],
      line: 1,
      point: { trace: 2, index: 1 },
    });
    expect([...highlightedSteps(plot, steps, [table], linkSteps(steps, [table])).keys()]).toEqual([
      1, 2,
    ]);
  });

  it("marks nothing when the result has nothing for the iteration", () => {
    expect(plotHighlight({ traces: [{ name: "f(x)" }], layout: {} }, 2)).toBeNull();
  });

  it("makes the chosen line strong and the others faint", () => {
    const traces = [{ name: "tangent 1" }, { name: "tangent 2" }];
    const drawn = applyHighlight(traces, {}, { interval: null, line: 1, point: null }, "red");
    expect(drawn.traces.map(({ opacity }) => opacity)).toEqual([0.25, 1]);
  });
});

describe("tables of the solver", () => {
  it("writes the difference operators as symbols", () => {
    const names = tableNames({
      title: "Forward difference table (D = Delta)",
      columns: ["i", "Dy", "Dy2", "Degree"],
      rows: [],
    });
    expect(names).toEqual({ title: "Forward difference table", columns: ["i", "Δy", "Δ²y", "Degree"] });
  });

  it("lines up entries that carry an asterisk", () => {
    expect(cellNumber("5.000000 *")).toBe(5);
    expect(isMarked("5.000000 *")).toBe(true);
    expect(isMarked("x *")).toBe(false);
    render(
      <DataTable table={{ title: "D", columns: ["i", "Dy"], rows: [[0, "1.500000 *"], [1, "3"]] }} />,
    );
    expect(screen.getByText("An asterisk marks the entries that are used.")).toBeInTheDocument();
  });

  it("adds up weighted values and knows the boundary of a grid", () => {
    const weights = { title: "Weights", columns: ["i", "w_i f(x_i)"], rows: [[0, 1], [1, 2.5]] };
    expect(tableExtras(weights).total).toEqual({ column: 1, value: 3.5 });
    const grid = {
      title: "Full grid",
      columns: ["y", "x = 0", "x = 1", "x = 2"],
      rows: [[2, 0, 0, 0], [1, 0, 5, 0], [0, 0, 0, 0]],
    };
    const { boundary } = tableExtras(grid);
    expect(boundary.shown).toBe(true);
    expect([boundary(1, 1), boundary(1, 2), boundary(2, 2)]).toEqual([true, false, true]);
  });

  it("sets subscripts and powers in headings", () => {
    const html = (name: string) => render(<ColumnName name={name} />).container.innerHTML;
    expect(html("x_(k-1)")).toContain("x<sub>k−1</sub>");
    expect(html("f[x_i, x_{i+1}]")).toContain("x<sub>i+1</sub>");
    expect(html("A^-1")).toContain("A<sup>−1</sup>");
    expect(html("max_iter")).toBe("max_iter");
  });
});

describe("theory and code", () => {
  it("colours only keywords and comments", () => {
    const [line, python] = [
      codeTokens(["for k = 1 to n:  # sweep"], "pseudocode")[0],
      codeTokens(['return "for ever"'], "python")[0],
    ];
    expect(line.filter(({ kind }) => kind === "keyword").map(({ text }) => text)).toEqual(["for"]);
    expect(line.at(-1)).toEqual({ kind: "comment", text: "# sweep" });
    expect(python.map(({ kind }) => kind)).toEqual(["keyword", "plain"]);
    // f' is a derivative and does not open a string.
    expect(codeTokens(["df <- f'(x); return x"], "pseudocode")[0].at(-2)?.text).toBe("return");
  });

  it("folds long code but keeps every line and its indentation", () => {
    const code = Array.from({ length: 30 }, (_, index) => `    line ${index}`).join("\n");
    const { container } = render(
      <CodePanel title="Source" language="python" code={code} foldAfter={12} />,
    );
    expect(screen.getByRole("button", { name: "Show all 30 lines" })).toBeInTheDocument();
    expect(container.querySelectorAll(".folded-line")).toHaveLength(18);
    expect(container.querySelector("code")?.textContent).toBe(`${code}\n`);
  });

  it("sets the theory in full, with every formula under its name", () => {
    render(
      <TheoryPanel
        theory={"First idea.\n\nSecond idea."}
        formulas={[{ label: "Midpoint", latex: "c" }]}
      />,
    );
    expect(screen.getByText("Second idea.")).toBeInTheDocument();
    expect(screen.getByText("Midpoint")).toBeInTheDocument();
  });
});
