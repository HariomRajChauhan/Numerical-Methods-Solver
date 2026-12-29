/**
 * Regression tests for the frontend audit. Each block reproduces a problem that
 * was first seen in a real browser.
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api } from "../api/client";
import { ListField } from "../components/fields/ListField";
import { AppLayout } from "../components/layout/AppLayout";
import { Sidebar } from "../components/layout/Sidebar";
import { MathText } from "../components/MathText";
import { ResultValue } from "../components/ResultValue";
import { useResolvedTheme } from "../hooks/useResolvedTheme";
import { MethodSolverPage } from "../pages/MethodSolverPage";
import { useCatalogStore } from "../store/catalog";
import { useBackendConnectionStore } from "../store/connection";
import { useSidebarStore } from "../store/sidebar";
import { useSolverStore } from "../store/solver";
import { useThemeStore } from "../store/theme";
import type { InputField, MethodMeta, SolveResponse } from "../types/api";
import { formatCell, formatResultValue, plainText } from "../utils/format";
import { listText } from "../utils/listText";
import { validateInputs } from "../utils/validation";

function field(overrides: Partial<InputField>): InputField {
  return {
    key: "a",
    label: "a",
    type: "number",
    required: true,
    default: null,
    help: "",
    placeholder: "",
    min: null,
    max: null,
    variable: null,
    rows: null,
    cols: null,
    options: [],
    ...overrides,
  };
}

function method(id: string, name: string, fields: InputField[]): MethodMeta {
  return {
    id,
    chapter: "ch1_nonlinear",
    variables: ["x"],
    name,
    status: "available",
    summary: "",
    theory: "",
    pseudocode: "",
    formulas: [],
    input_schema: fields,
    examples: [],
    chapter_title: "Non-linear Equations",
    chapter_number: 1,
  };
}

function answer(root: number): SolveResponse {
  return {
    method: "m",
    status: "converged",
    result: { root },
    steps: [],
    tables: [],
    plot: { traces: [], layout: {} },
    errors: { absolute: null, relative_percent: null, order_of_convergence: null },
    warnings: [],
    pseudocode: "",
    python_source: "",
  };
}

const POINTS = [
  [0, 1],
  [1, 2],
  [2, 5],
];
const POINT_FIELD = field({ key: "points", label: "Points", type: "data_points" });
const FIRST = method("first", "First Method", [field({ label: "Lower bound", default: 1 })]);
const SECOND = method("second", "Second Method", [field({ label: "Lower bound", default: 2 })]);

beforeEach(() => {
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
  useBackendConnectionStore.setState({ status: "ready", error: undefined });
  useCatalogStore.setState({
    status: "ready",
    chapters: [
      {
        id: "ch1_nonlinear",
        number: 1,
        title: "Non-linear Equations",
        description: "",
        method_count: 2,
        available_count: 2,
      },
    ],
    methods: [FIRST, SECOND],
  });
  useSidebarStore.setState({ mode: "expanded", chosen: true, recent: [], favorites: [], focusMode: false });
  useSolverStore.setState({
    methodId: "",
    inputs: {},
    status: "idle",
    response: undefined,
    solvedInputs: undefined,
    error: undefined,
  });
  vi.spyOn(api, "getMethod").mockImplementation((id) =>
    Promise.resolve(id === "first" ? FIRST : SECOND),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function renderApp(path = "/methods/first") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="/" element={<p>Home page</p>} />
          <Route path="/methods/:methodId" element={<MethodSolverPage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe("data-point fields", () => {
  it("accepts the array form used by defaults and examples", () => {
    const meta = method("lagrange", "Lagrange", [POINT_FIELD]);
    expect(validateInputs(meta, { points: POINTS })).toEqual({});
    expect(validateInputs(meta, { points: "0,1\n1,2" })).toEqual({});
    expect(validateInputs(meta, { points: "0,1,1,2" })).toHaveProperty("points");
  });

  it("shows one pair per line", () => {
    expect(listText(POINTS)).toBe("0, 1\n1, 2\n2, 5");
    expect(listText([1, 2.5])).toBe("1, 2.5");
    expect(listText(null)).toBe("");
    render(<ListField field={POINT_FIELD} value={POINTS} onChange={() => {}} />);
    expect(screen.getByRole("textbox")).toHaveValue("0, 1\n1, 2\n2, 5");
    expect(screen.getByText(/3 point\(s\) detected/)).toBeInTheDocument();
  });

  it("offers list separators on the keypad, and no key the solver rejects", () => {
    const onChange = vi.fn();
    render(<ListField field={POINT_FIELD} value="1" onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Keypad" }));
    screen.getByRole<HTMLTextAreaElement>("textbox").setSelectionRange(1, 1);
    fireEvent.click(screen.getByRole("button", { name: "Insert comma" }));
    expect(onChange).toHaveBeenLastCalledWith("1,");
    screen.getByRole<HTMLTextAreaElement>("textbox").setSelectionRange(1, 1);
    fireEvent.click(screen.getByRole("button", { name: "Insert new line" }));
    expect(onChange).toHaveBeenLastCalledWith("1\n");
    expect(screen.queryByRole("button", { name: "Insert divide" })).toBeNull();
  });
});

describe("late answers", () => {
  function deferredSolve() {
    let resolve: (value: SolveResponse) => void = () => {};
    vi.spyOn(api, "solve").mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
    return (value: SolveResponse) => resolve(value);
  }

  it("does not show the answer of the previous method", async () => {
    const finish = deferredSolve();
    const store = useSolverStore.getState();
    store.initialize(FIRST);
    const running = store.run(FIRST);
    store.initialize(SECOND);
    finish(answer(1));
    await running;
    expect(useSolverStore.getState()).toMatchObject({ methodId: "second", status: "idle" });
    expect(useSolverStore.getState().response).toBeUndefined();
  });

  it("does not show the answer of a replaced problem", async () => {
    const finish = deferredSolve();
    const store = useSolverStore.getState();
    store.initialize(FIRST);
    const running = store.run(FIRST);
    store.loadExample({ a: 9 }, FIRST);
    finish(answer(1));
    await running;
    expect(useSolverStore.getState().response).toBeUndefined();
  });

  it("remembers the inputs behind the displayed answer", async () => {
    vi.spyOn(api, "solve").mockResolvedValue(answer(1));
    const store = useSolverStore.getState();
    store.initialize(FIRST);
    await store.run(FIRST);
    store.setInput("a", 7);
    expect(useSolverStore.getState().inputs).toEqual({ a: 7 });
    expect(useSolverStore.getState().solvedInputs).toEqual({ a: 1 });
  });
});

/** Open the first method and wait until its default inputs are loaded. */
async function openMethod(): Promise<HTMLElement> {
  renderApp();
  // The first test also loads the page's code, which can take over a second on a busy machine.
  await waitFor(() => expect(screen.getByLabelText(/Lower bound/)).toHaveValue(1), {
    timeout: 5000,
  });
  return screen.getByLabelText(/Lower bound/);
}

describe("workspace", () => {
  it("exports the problem that is on screen", async () => {
    vi.spyOn(api, "solve").mockResolvedValue(answer(1));
    const report = vi.spyOn(api, "exportReport").mockRejectedValue(new Error("stop here"));
    const input = await openMethod();
    fireEvent.submit(input.closest("form") as HTMLFormElement);
    const button = await screen.findByRole(
      "button",
      { name: "Download CSV report" },
      // The whole page renders here, which can take over a second on a busy machine.
      { timeout: 5000 },
    );
    fireEvent.change(input, { target: { value: "7" } });
    fireEvent.click(button);
    await waitFor(() => expect(report).toHaveBeenCalledWith("first", { a: 1 }, "csv"));
  });

  it("keeps typed inputs in focus mode", async () => {
    fireEvent.change(await openMethod(), { target: { value: "42" } });
    fireEvent.click(screen.getByRole("button", { name: "Focus" }));
    expect(screen.getByLabelText(/Lower bound/)).toHaveValue(42);
    fireEvent.click(screen.getByRole("button", { name: "Exit focus mode" }));
    expect(screen.getByLabelText(/Lower bound/)).toHaveValue(42);
  });

  it("solves while the inputs are hidden", async () => {
    const solve = vi.spyOn(api, "solve").mockResolvedValue(answer(1));
    await openMethod();
    fireEvent.click(screen.getByRole("button", { name: "Hide inputs" }));
    fireEvent.click(screen.getByTitle(/^Solve \(Ctrl/));
    await waitFor(() => expect(solve).toHaveBeenCalledTimes(1));
  });

  it("shows hidden inputs again when one of them is invalid", async () => {
    const solve = vi.spyOn(api, "solve");
    const input = await openMethod();
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Hide inputs" }));
    fireEvent.click(screen.getByTitle(/^Solve \(Ctrl/));
    expect(screen.getByRole("button", { name: "Hide inputs" })).toBeInTheDocument();
    expect(input).toHaveFocus();
    expect(solve).not.toHaveBeenCalled();
  });

  it("adds and removes a favorite", async () => {
    await openMethod();
    const button = screen.getByRole("button", { name: "Favorite" });
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
    const link = screen
      .getAllByRole("link", { name: "First Method" })
      .find((item) => item.parentElement?.querySelector("button"));
    fireEvent.click(link as HTMLElement);
    expect(useSidebarStore.getState().favorites).toEqual(["first"]);
    fireEvent.click(screen.getByRole("button", { name: /Remove First Method/ }));
    expect(useSidebarStore.getState().favorites).toEqual([]);
  });
});

describe("shell", () => {
  it("leaves Ctrl+F to the browser but keeps F for focus mode", () => {
    renderApp("/");
    // fireEvent returns false when the page called preventDefault().
    expect(fireEvent.keyDown(document.body, { key: "f", ctrlKey: true })).toBe(true);
    expect(fireEvent.keyDown(document.body, { key: "f", metaKey: true })).toBe(true);
    expect(useSidebarStore.getState().focusMode).toBe(false);
    fireEvent.keyDown(document.body, { key: "f" });
    expect(useSidebarStore.getState().focusMode).toBe(true);
    expect(fireEvent.keyDown(document.body, { key: "f", ctrlKey: true })).toBe(true);
    expect(useSidebarStore.getState().focusMode).toBe(true);
  });

  it("opens the search from the button in the drawer", async () => {
    renderApp("/");
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    fireEvent.click(screen.getByRole("button", { name: /toggle navigation menu/i }));
    vi.unstubAllGlobals();
    fireEvent.click(screen.getByRole("button", { name: /search methods/i }));
    await waitFor(() => expect(screen.getByRole("combobox")).toHaveFocus());
  });

  it.each(["loading", "error"] as const)(
    "keeps the desktop sidebar off phones while the catalogue is %s",
    (status) => {
      useCatalogStore.setState({ status, chapters: [], methods: [] });
      const { container } = render(
        <MemoryRouter>
          <Sidebar className="hidden lg:block" />
        </MemoryRouter>,
      );
      expect(container.firstElementChild).toHaveClass("hidden", "lg:block");
    },
  );
});

describe("readable values", () => {
  it("cleans LaTeX in plain cells", () => {
    expect(formatCell("\\text{--}")).toBe("—");
    expect(formatCell("\\frac{14}{45}")).toBe("14/45");
    expect(plainText("A zero pivot (l_{11} = 0) appeared")).toBe("A zero pivot (l11 = 0) appeared");
    expect(formatCell("2.301133\\times 10^{-7}")).toBe("2.301133e-7");
  });

  it("formats nested results without JSON", () => {
    expect(formatResultValue({ x1: 2, x2: 3.0000000000000004 })).toBe("x1 = 2, x2 = 3");
    expect(formatResultValue([[1, 0.5]])).toBe("[[1, 0.5]]");
  });

  it("shows matrices and records as tables", () => {
    const { rerender } = render(<ResultValue value={[[1, 0], [0.5, 1]]} />);
    expect(screen.getAllByRole("cell").map((cell) => cell.textContent)).toEqual([
      "1", "0", "0.5", "1",
    ]);
    rerender(<ResultValue value={[{ method: "Secant", root: 1.5 }]} />);
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("columnheader")).toHaveLength(2);
    expect(within(table).getByRole("cell", { name: "Secant" })).toBeInTheDocument();
  });

  it("typesets LaTeX inside notes", async () => {
    const { container } = render(
      <p>
        <MathText text={"Uses $b_1 = 1$, pivot l_{11} and 4.7\\times 10^{-5}."} />
      </p>,
    );
    await waitFor(() => expect(container.querySelectorAll(".katex")).toHaveLength(3));
    expect(container.textContent).not.toMatch(/\$|\\times|_\{/);
    expect(container.textContent).toMatch(/^Uses .*, pivot .* and .*\.$/);
  });
});

describe("plot theme", () => {
  function Theme() {
    return <p>{useResolvedTheme()}</p>;
  }

  it("follows the theme switch and the operating system", () => {
    let dark = false;
    const listeners = new Set<() => void>();
    vi.stubGlobal("matchMedia", () => ({
      get matches() {
        return dark;
      },
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    }));
    act(() => useThemeStore.getState().setMode("light"));
    render(<Theme />);
    act(() => useThemeStore.getState().setMode("paper"));
    expect(screen.getByText("paper")).toBeInTheDocument();
    act(() => useThemeStore.getState().setMode("system"));
    expect(screen.getByText("light")).toBeInTheDocument();
    dark = true;
    act(() => listeners.forEach((listener) => listener()));
    expect(screen.getByText("dark")).toBeInTheDocument();
  });
});

describe("links to one section", () => {
  it.each(["theory", "flowchart"])("opens the %s section named in the address", async (id) => {
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = vi.fn(function (this: Element) {
      scrolled.push(this.id);
    });
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    renderApp(`/methods/first#section-${id}`);
    await waitFor(() =>
      expect(document.querySelector(`.section-index [href="#section-${id}"]`)).toHaveAttribute(
        "aria-current",
        "true",
      ),
    );
    expect(scrolled.length + scrollTo.mock.calls.length).toBeGreaterThan(0);
  });
});

describe("example menu", () => {
  it("works with the keyboard alone", async () => {
    const meta: MethodMeta = {
      ...FIRST,
      examples: [
        { name: "Example one", description: "", inputs: { lower_bound: 3 } },
        { name: "Example two", description: "", inputs: { lower_bound: 4 } },
      ] as MethodMeta["examples"],
    };
    vi.spyOn(api, "getMethod").mockResolvedValue(meta);
    renderApp();
    const button = await screen.findByRole("button", { name: "Example" });
    fireEvent.click(button);
    const [one, two] = screen.getAllByRole("menuitem");
    expect(one).toHaveFocus();
    fireEvent.keyDown(one, { key: "ArrowDown" });
    expect(two).toHaveFocus();
    fireEvent.keyDown(two, { key: "ArrowDown" });
    expect(one).toHaveFocus();
    fireEvent.click(one);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(button).toHaveFocus();
    fireEvent.click(button);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(button).toHaveFocus();
  });
});
