import type { DataTable, PlotPayload, PlotTrace, Step } from "../types/api";
import { type StepLink, stepNumber } from "./stepLink";
import { cellNumber } from "./tableFormat";

/** What the graph adds for one iteration. Only things the result itself contains. */
export interface PlotHighlight {
  /** The interval [a, b] of this iteration. */
  interval: [number, number] | null;
  /** The tangent or secant of this iteration. */
  line: number | null;
  /** The point of this iteration in the trace of iterates. */
  point: { trace: number; index: number } | null;
}

const LINE = /^(tangent|secant)\s+(\d+)$/i;

function lineNumber(trace: PlotTrace): number | null {
  const match = LINE.exec(String(trace.name ?? "").trim());
  return match ? Number(match[2]) : null;
}

/** Find the marks of one iteration, or null when the graph has none for it. */
export function plotHighlight(
  plot: PlotPayload,
  iteration: number,
  table?: DataTable,
  row?: number,
): PlotHighlight | null {
  let interval: [number, number] | null = null;
  if (table && row !== undefined) {
    const [from, to] = ["a", "b"].map((name) => {
      const column = table.columns.findIndex((title) => title.trim() === name);
      return column < 0 ? null : cellNumber(table.rows[row]?.[column]);
    });
    if (from !== null && to !== null) interval = [from, to];
  }

  const line = plot.traces.findIndex((trace) => lineNumber(trace) === iteration);
  const trace = plot.traces.findIndex(({ name }) => name === "iterates");
  const xs: unknown = trace < 0 ? null : plot.traces[trace].x;
  const count = Array.isArray(xs) ? xs.length : 0;
  // Some solvers put the starting value first, so that trace has one point more.
  const start = table && count > table.rows.length ? 0 : 1;
  const index = iteration - start;
  const point = index >= 0 && index < count ? { trace, index } : null;

  return interval || line >= 0 || point ? { interval, line: line < 0 ? null : line, point } : null;
}

/** The steps that have marks on the graph, for the slider below it. */
export function highlightedSteps(
  plot: PlotPayload,
  steps: Step[],
  tables: DataTable[],
  links: (StepLink | null)[],
): Map<number, PlotHighlight> {
  const marks = new Map<number, PlotHighlight>();
  steps.forEach((step, index) => {
    const wanted = stepNumber(step.title);
    const link = links[index];
    if (!wanted || !link) return;
    const mark = plotHighlight(plot, wanted.number, tables[link.table], link.row);
    if (mark) marks.set(index, mark);
  });
  return marks;
}

/** Draw the chosen iteration: its line strong, the others faint, its point ringed. */
export function applyHighlight(
  traces: PlotTrace[],
  layout: Record<string, unknown>,
  mark: PlotHighlight,
  color: string,
  scale = 1,
): { traces: PlotTrace[]; layout: Record<string, unknown> } {
  const drawn = traces.map((trace, index): PlotTrace => {
    if (mark.line === null || lineNumber(trace) === null) return trace;
    const line = (trace.line ?? {}) as Record<string, unknown>;
    return index === mark.line
      ? { ...trace, opacity: 1, line: { ...line, width: 3.5 * scale, dash: "solid" } }
      : { ...trace, opacity: 0.25 };
  });
  if (mark.point) {
    const source = traces[mark.point.trace];
    const at = (key: "x" | "y"): unknown[] => [(source[key] as unknown[])[mark.point!.index]];
    drawn.push({
      type: "scatter",
      mode: "markers",
      name: "chosen iteration",
      x: at("x"),
      y: at("y"),
      xaxis: source.xaxis,
      yaxis: source.yaxis,
      hoverinfo: "skip",
      marker: {
        size: 16 * scale,
        symbol: "circle-open",
        color,
        line: { width: 3 * scale, color },
      },
    });
  }
  if (!mark.interval) return { traces: drawn, layout };
  const shapes = Array.isArray(layout.shapes) ? layout.shapes : [];
  const [x0, x1] = mark.interval;
  return {
    traces: drawn,
    layout: {
      ...layout,
      shapes: [
        ...shapes,
        {
          type: "rect",
          xref: "x",
          yref: "paper",
          x0,
          x1,
          y0: 0,
          y1: 1,
          layer: "below",
          fillcolor: color,
          opacity: 0.18,
          line: { width: 0 },
        },
        // A late interval is thinner than a pixel, so its ends are drawn as lines.
        ...[x0, x1].map((x) => ({
          type: "line",
          xref: "x",
          yref: "paper",
          x0: x,
          x1: x,
          y0: 0,
          y1: 1,
          line: { width: 1.5 * scale, color, dash: "dot" },
        })),
      ],
    },
  };
}
