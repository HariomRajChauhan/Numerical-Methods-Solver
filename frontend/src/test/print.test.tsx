import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DataTable } from "../components/DataTable";
import { StepsPanel } from "../components/StepsPanel";
import { printPage } from "../utils/print";

const TABLE = {
  title: "Iterations",
  columns: ["k", "x"],
  rows: Array.from({ length: 64 }, (_, index) => [index + 1, index / 10]),
};
const root = document.documentElement;

describe("printing", () => {
  beforeEach(() => {
    vi.stubGlobal("print", vi.fn());
    vi.stubGlobal("scrollTo", vi.fn());
  });

  afterEach(() => {
    act(() => void window.dispatchEvent(new Event("afterprint")));
    vi.unstubAllGlobals();
  });

  it("prints every row of a long table, then folds it again", () => {
    render(<DataTable table={TABLE} />);
    expect(screen.getByText("44 more rows")).toBeInTheDocument();
    act(() => void window.dispatchEvent(new Event("beforeprint")));
    expect(screen.queryByText("44 more rows")).toBeNull();
    expect(screen.getAllByRole("row")).toHaveLength(65);
    act(() => void window.dispatchEvent(new Event("afterprint")));
    expect(screen.getByText("44 more rows")).toBeInTheDocument();
    expect(root.dataset.printing).toBeUndefined();
  });

  it("opens closed steps for the paper only", () => {
    const { container } = render(
      <div className="paper">
        <StepsPanel steps={[{ title: "Set up", latex: "x = 1", note: "" }]} />
      </div>,
    );
    const details = container.querySelector("details")!;
    details.open = false;
    act(() => void window.dispatchEvent(new Event("beforeprint")));
    expect(details.open).toBe(true);
    act(() => void window.dispatchEvent(new Event("afterprint")));
    expect(details.open).toBe(false);
  });

  it.each(["solution", "everything"] as const)("marks the page for the choice %s", async (scope) => {
    await act(() => printPage(scope));
    expect(window.print).toHaveBeenCalledOnce();
    expect(root.dataset.print).toBe(scope);
    expect(root.dataset.printing).toBe("true");
    act(() => void window.dispatchEvent(new Event("afterprint")));
    expect(root.dataset.print).toBeUndefined();
    expect(root.style.getPropertyValue("--paper-zoom")).toBe("");
  });
});

describe("new values of a step", () => {
  it("keeps a power of ten with its number", () => {
    render(
      <StepsPanel
        steps={[
          { title: "One", latex: "x_1 = 1.5", note: "" },
          { title: "Two", latex: "e_2 = 7.63 \\times 10^{-6}", note: "" },
        ]}
      />,
    );
    expect(screen.getByText(/New values/)).toHaveTextContent("New values 7.63 × 10−6");
  });
});
