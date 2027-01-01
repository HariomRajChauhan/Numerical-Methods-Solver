import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

import { toast } from "../store/toast";

/** What a printed page contains. The print styles read it from the root element. */
export type PrintScope = "solution" | "everything" | "flowchart";

/** How long to wait for the loaded library to draw the graph, in milliseconds. */
const GRAPH_WAIT = 15_000;

/** The size of 1 rem on paper, in px. */
const PAPER_REM = 13.5;

const listeners = new Set<() => void>();
let printing = false;
let restore: (() => void) | null = null;

function setPrinting(next: boolean): void {
  printing = next;
  flushSync(() => listeners.forEach((listener) => listener()));
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** True while the page is laid out for paper, where nothing may stay folded. */
export function usePrinting(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => printing,
    () => false,
  );
}

/** Formulas smaller than this part of their size are hard to read, so they wrap first. */
const SMALLEST_FORMULA = 0.75;

function widthScale(box: HTMLElement): number {
  if (box.clientWidth === 0 || box.scrollWidth <= box.clientWidth + 1) return 1;
  return (box.clientWidth / box.scrollWidth) * 0.98;
}

/** Make a formula, table or listing that is wider than the paper fit on it. Returns the undo. */
function fitWideBoxes(): () => void {
  const boxes = [
    ...document.querySelectorAll<HTMLElement>(".paper :is(.overflow-x-auto, .table-scroll)"),
  ];
  const wrapped = boxes.filter((box) => box.querySelector(".katex") && widthScale(box) < SMALLEST_FORMULA);
  for (const box of wrapped) box.dataset.wrap = "true";
  const scaled = boxes.map((box) => ({ box, scale: widthScale(box) })).filter(({ scale }) => scale < 1);
  for (const { box, scale } of scaled) box.style.setProperty("zoom", scale.toFixed(3));
  return () => {
    for (const box of wrapped) delete box.dataset.wrap;
    for (const { box } of scaled) box.style.removeProperty("zoom");
  };
}

/** Lay the page out as one sheet of A4. The browser's own print command comes here too. */
function prepare(): void {
  if (restore) return;
  const root = document.documentElement;
  const top = window.scrollY;
  setPrinting(true);
  root.dataset.printing = "true";
  // The text size of the screen, which can be that of a TV, must not reach the paper.
  // Chrome applies a new root size only in the next frame, but a zoom at once.
  const rem = parseFloat(getComputedStyle(root).fontSize) || 16;
  root.style.fontSize = `${rem}px`;
  root.style.setProperty("--paper-zoom", String(PAPER_REM / rem));
  const folded = [...document.querySelectorAll<HTMLDetailsElement>(".paper details:not([open])")];
  for (const details of folded) details.open = true;
  const unfit = fitWideBoxes();
  restore = () => {
    unfit();
    for (const details of folded) details.open = false;
    root.style.removeProperty("font-size");
    root.style.removeProperty("--paper-zoom");
    delete root.dataset.printing;
    delete root.dataset.print;
    setPrinting(false);
    window.scrollTo({ top, behavior: "instant" });
  };
}

function finish(): void {
  restore?.();
  restore = null;
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeprint", prepare);
  window.addEventListener("afterprint", finish);
}

const GRAPH = '.paper section[data-section="graph"] .plot-reserve';

function graphIsReady(): boolean {
  const box = document.querySelector(GRAPH);
  return !box || box.querySelector(".main-svg") !== null;
}

/**
 * The library that draws the graph is large and may not be here yet. The page stays
 * as it is while it loads. Without it, everything but the graph is printed.
 */
async function loadGraph(): Promise<void> {
  if (graphIsReady()) return;
  const notice = window.setTimeout(
    () => toast({ tone: "info", title: "Preparing the page for print", duration: 3000 }),
    300,
  );
  await import("react-plotly.js").catch(() => undefined);
  window.clearTimeout(notice);
}

/** Opens the print dialog for one part of the page and restores the page after it. */
export async function printPage(scope: PrintScope): Promise<void> {
  if (scope !== "flowchart") await loadGraph();
  document.documentElement.dataset.print = scope;
  prepare();
  if (scope !== "flowchart") {
    const end = Date.now() + GRAPH_WAIT;
    while (!graphIsReady() && Date.now() < end) await pause(50);
    // The graph needs a moment more to redraw itself at the size of the paper.
    await pause(150);
  }
  window.print();
}

function pause(ms: number): Promise<void> {
  return new Promise((done) => window.setTimeout(done, ms));
}
