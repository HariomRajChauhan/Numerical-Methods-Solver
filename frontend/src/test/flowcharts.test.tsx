import { fireEvent, render, screen } from "@testing-library/react";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

import { Flowchart } from "../components/Flowchart";
import { type FlowBlock, FLOWCHARTS } from "../content/flowcharts";
import { countSymbols, layoutFlowchart, wrapText } from "../utils/flowLayout";

/** The ids the backend registers, read from its source: `id="bisection"` in each METHOD META. */
function catalogueIds(): string[] {
  const root = resolve(process.cwd(), "../backend/app/solvers");
  return readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".py"))
    .flatMap((file) => {
      const source = readFileSync(resolve(root, file), "utf8");
      const found = /^META\b[^\n]*=\s*MethodMeta\(\s*id="([a-z0-9_]+)"/m.exec(source);
      return found ? [found[1]] : [];
    });
}

function allBlocks(blocks: FlowBlock[]): FlowBlock[] {
  return blocks.flatMap((block) => [
    block,
    ...(block.kind === "decision" ? allBlocks([...block.yes, ...block.no]) : []),
    ...(block.kind === "loop" ? allBlocks(block.body) : []),
  ]);
}

/** Whether every way through the blocks stops at an End. */
function reachesEnd(blocks: FlowBlock[]): boolean {
  const last = blocks.at(-1);
  if (last?.kind === "end") return true;
  return last?.kind === "decision" && reachesEnd(last.yes) && reachesEnd(last.no);
}

const charts = Object.entries(FLOWCHARTS);

describe("the flowchart data", () => {
  it("has a chart for every method in the catalogue and no other", () => {
    const ids = catalogueIds();
    expect(ids).toHaveLength(51);
    expect(Object.keys(FLOWCHARTS).sort()).toEqual(ids.sort());
  });

  it.each(charts)("%s starts with its input and always reaches an end", (_id, blocks) => {
    expect(blocks[0].kind).toBe("io");
    expect(reachesEnd(blocks)).toBe(true);
  });

  it.each(charts)("%s has complete decisions and short texts", (_id, blocks) => {
    for (const block of allBlocks(blocks)) {
      if (block.kind === "decision") {
        expect(Array.isArray(block.yes) && Array.isArray(block.no)).toBe(true);
        expect(block.yes.length + block.no.length, block.text).toBeGreaterThan(0);
      }
      if (block.kind === "loop") expect(block.body.length).toBeGreaterThan(0);
      if (block.kind !== "end") {
        expect(block.text.trim()).toBe(block.text);
        expect(block.text.length, block.text).toBeLessThanOrEqual(60);
      }
      if (block.kind === "decision" || block.kind === "loop") expect(block.text).toMatch(/ \?$/);
    }
  });

  it.each(charts)("%s has a readable number of symbols", (_id, blocks) => {
    expect(countSymbols(blocks)).toBeGreaterThanOrEqual(5);
    expect(countSymbols(blocks)).toBeLessThanOrEqual(16);
  });
});

describe("the flowchart drawing", () => {
  it.each(charts)("%s has no overlapping symbols and no line through a symbol", (_id, blocks) => {
    const { shapes, lines, left, width, height } = layoutFlowchart(blocks);
    const box = (item: (typeof shapes)[number]) => ({
      l: item.x - item.width / 2,
      r: item.x + item.width / 2,
      t: item.y - item.height / 2,
      b: item.y + item.height / 2,
    });
    for (const [index, shape] of shapes.entries()) {
      const a = box(shape);
      expect(a.l).toBeGreaterThanOrEqual(left);
      expect(a.r).toBeLessThanOrEqual(left + width);
      expect(a.b).toBeLessThanOrEqual(height);
      for (const other of shapes.slice(index + 1)) {
        const b = box(other);
        const apart = a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t;
        expect(apart, `${shape.lines[0]} and ${other.lines[0]}`).toBe(true);
      }
      for (const { points } of lines) {
        for (let i = 1; i < points.length; i += 1) {
          const [[x1, y1], [x2, y2]] = [points[i - 1], points[i]];
          const clear =
            Math.max(x1, x2) <= a.l + 8 ||
            Math.min(x1, x2) >= a.r - 8 ||
            Math.max(y1, y2) <= a.t + 1 ||
            Math.min(y1, y2) >= a.b - 1;
          expect(clear, `a line crosses "${shape.lines.join(" ")}"`).toBe(true);
        }
      }
    }
  });

  it("writes Yes and No on both branches of every decision", () => {
    for (const [, blocks] of charts) {
      const asked = allBlocks(blocks).filter(({ kind }) => kind === "decision" || kind === "loop");
      const { labels } = layoutFlowchart(blocks);
      expect(labels.filter(({ text }) => text === "Yes")).toHaveLength(asked.length);
      expect(labels.filter(({ text }) => text === "No")).toHaveLength(asked.length);
    }
  });

  it("breaks long texts at spaces", () => {
    expect(wrapText("a = b\nlonger than the line", 11)).toEqual(["a = b", "longer than", "the line"]);
  });
});

describe("the Flowchart component", () => {
  const show = () => render(<Flowchart title="Bisection Method" blocks={FLOWCHARTS.bisection} />);

  it("has a short label and the same content as text", () => {
    show();
    expect(screen.getByRole("img", { name: /^Flowchart of Bisection Method/ })).toBeInTheDocument();
    fireEvent.click(screen.getByText("Read as text"));
    expect(screen.getByText(/Repeat while k ≤ max:/)).toBeInTheDocument();
    expect(screen.getByText("Output c, k", { selector: "li" })).toBeInTheDocument();
  });

  it("opens full screen and zooms there", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Full screen" }));
    fireEvent.click(screen.getByRole("button", { name: "Zoom in", hidden: true }));
    expect(screen.getByText("125%")).toBeInTheDocument();
  });

  it("prints only the flowchart, then restores the page", () => {
    const print = vi.fn(() => expect(document.documentElement.dataset.print).toBe("flowchart"));
    vi.stubGlobal("print", print);
    show();
    fireEvent.click(screen.getByRole("button", { name: "Print" }));
    expect(print).toHaveBeenCalledOnce();
    window.dispatchEvent(new Event("afterprint"));
    expect(document.documentElement.dataset.print).toBeUndefined();
    vi.unstubAllGlobals();
  });
});
