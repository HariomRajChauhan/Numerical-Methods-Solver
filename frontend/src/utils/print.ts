/** What a printed page contains. The print styles read it from the root element. */
export type PrintScope = "solution" | "everything" | "flowchart";

/** Opens the print dialog for one part of the page and restores the page after it. */
export function printPage(scope: PrintScope): void {
  const root = document.documentElement;
  root.dataset.print = scope;
  window.addEventListener("afterprint", () => delete root.dataset.print, { once: true });
  window.print();
}
