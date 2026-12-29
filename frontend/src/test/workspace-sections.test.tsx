import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DataTable } from "../components/DataTable";
import { DisplayControls } from "../components/layout/DisplayControls";
import { SectionIndex } from "../components/workspace/SectionIndex";
import {
  openEvidence,
  sectionForKey,
  sheetLayout,
  type SectionId,
} from "../components/workspace/sections";
import { applyDisplaySize, useDisplayStore } from "../store/display";

beforeEach(() => {
  localStorage.clear();
});

describe("section index", () => {
  it("lists the eight sections as links and marks the one being read", () => {
    const onOpen = vi.fn();
    render(
      <SectionIndex
        isCurrent={(id: SectionId) => id === "steps"}
        counts={{ steps: 22 }}
        onOpen={onOpen}
      />,
    );
    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      "Answer",
      "Steps22",
      "Table",
      "Graph",
      "Flowchart",
      "Theory",
      "Pseudocode",
      "Code",
    ]);
    expect(links.filter((link) => link.getAttribute("aria-current") === "true")).toEqual([
      links[1],
    ]);
    fireEvent.click(links[4]);
    expect(onOpen).toHaveBeenCalledWith("flowchart");
  });

  it("leaves out sections that have nothing to show yet", () => {
    render(
      <SectionIndex
        isCurrent={(id: SectionId) => id === "answer"}
        counts={{}}
        isShown={(id: SectionId) => id === "answer" || id === "theory"}
        onOpen={vi.fn()}
      />,
    );
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual([
      "Answer",
      "Theory",
    ]);
  });

  it("keeps Alt 1 to 7 and adds Alt 8 for the flowchart", () => {
    expect(
      [1, 2, 3, 4, 5, 6, 7, 8, 9].map((number) => sectionForKey(`Digit${number}`)),
    ).toEqual([
      "answer",
      "steps",
      "table",
      "graph",
      "theory",
      "pseudocode",
      "code",
      "flowchart",
      undefined,
    ]);
    expect(sectionForKey("KeyA")).toBeUndefined();
  });

  it("never shows one section in both halves of the evidence sheet", () => {
    const open = { upper: "table", lower: "graph" } as const;
    expect(openEvidence(open, "theory")).toEqual({ upper: "theory", lower: "graph" });
    expect(openEvidence(open, "graph")).toEqual({ upper: "graph", lower: "table" });
    expect(openEvidence(open, "table", "lower")).toEqual({ upper: "graph", lower: "table" });
  });

  it("chooses the layout by the width of the workspace", () => {
    expect([24, 64, 87.9, 88, 117, 118].map(sheetLayout)).toEqual([
      "one-sheet",
      "one-sheet",
      "one-sheet",
      "side-by-side",
      "side-by-side",
      "two-halves",
    ]);
  });
});

describe("display size", () => {
  it("scales the page and remembers the choice", () => {
    applyDisplaySize("normal");
    render(<DisplayControls />);
    fireEvent.click(screen.getByRole("button", { name: "TV" }));
    const root = document.documentElement;
    expect(root.style.getPropertyValue("--display-scale")).toBe("1.6");
    expect(root.dataset.size).toBe("tv");
    expect(localStorage.getItem("nms-display-size")).toContain('"size":"tv"');
    expect(screen.getByRole("button", { name: "TV" })).toHaveAttribute("aria-pressed", "true");
  });

  it("ignores a saved value it does not know", async () => {
    localStorage.setItem("nms-display-size", '{"state":{"size":"cinema"},"version":0}');
    await useDisplayStore.persist.rehydrate();
    expect(useDisplayStore.getState().size).toBe("normal");
  });
});

describe("data table", () => {
  const rows = Array.from({ length: 64 }, (_, index) => [index + 1, index / 8]);
  const table = { title: "Steps", columns: ["k", "x"], rows };

  it("shortens a long table until the student asks for all rows", () => {
    const { container } = render(<DataTable table={table} />);
    const shown = () => container.querySelectorAll("tr[data-row]").length;
    expect(shown()).toBe(20);
    expect(screen.getByText("44 more rows")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show all 64 rows" }));
    expect(shown()).toBe(64);
  });

  it("shows the row of the chosen step even when it was hidden", () => {
    const { container } = render(<DataTable table={table} activeRow={30} />);
    expect(container.querySelector('tr[aria-selected="true"]')).toHaveAttribute("data-row", "30");
  });

  it("reads a marked number as one plain value", () => {
    render(
      <DataTable
        table={{ title: "Iterations", columns: ["Iteration", "x"], rows: [[1, 1.5], [2, 1.25]] }}
        response={{ status: "converged", result: { root: 1.25 } }}
      />,
    );
    expect(screen.getByRole("button", { name: "Copy x value 1.50" })).toBeInTheDocument();
    expect(screen.getByText("Strong digits")).toBeInTheDocument();
  });
});
