import { type RefObject, useEffect, useRef, useState } from "react";

import {
  isEvidenceId,
  isSectionId,
  type SectionId,
  sheetLayout,
  type SheetLayout,
} from "../components/workspace/sections";

/** How far below the parts that stay in view a section counts as "being read". */
const READING_LINE = 96;
/** The page moves in several steps while a device turns. Until then the place is kept. */
const SETTLE_MS = 300;

/** Printing lays the page out for paper and puts it back itself. */
function isPrinting(): boolean {
  return document.documentElement.dataset.printing === "true";
}

function stickyBottom(root: HTMLElement): number {
  const parts = root.querySelectorAll<HTMLElement>(".workspace-toolbar, .section-index, .index-list");
  let bottom = 0;
  for (const part of parts) {
    const box = part.getBoundingClientRect();
    // Only a bar across the top counts, not one at the bottom or down the side.
    if (box.height > 0 && box.top < 200 && box.width > 2 * box.height) {
      bottom = Math.max(bottom, box.bottom);
    }
  }
  return Math.min(bottom, window.innerHeight / 2);
}

/**
 * Follows the width of the workspace and the section being read. When the width
 * changes (turning the device, a new display size), the student keeps their place.
 */
export function useSheetLayout(
  ref: RefObject<HTMLElement | null>,
  ready: boolean,
  onRead: (id: SectionId) => void,
): SheetLayout {
  const [layout, setLayout] = useState<SheetLayout>("one-sheet");
  const onReadRef = useRef(onRead);

  useEffect(() => {
    onReadRef.current = onRead;
  }, [onRead]);

  useEffect(() => {
    const root = ref.current;
    if (!root || !ready) return;
    let place: { element: Element; top: number } | null = null;
    let width = root.clientWidth;
    let windowWidth = window.innerWidth;
    let frame = 0;
    let settling = 0;

    function read(): void {
      frame = 0;
      if (!root || isPrinting()) return;
      const line = stickyBottom(root) + READING_LINE;
      const above = (element: Element): boolean => {
        const box = element.getBoundingClientRect();
        return box.height > 0 && box.top <= line;
      };
      const sideBySide = sheetLayout(remWidth(root)) !== "one-sheet";
      const sections = [...root.querySelectorAll<HTMLElement>("section[data-section]")].filter(
        ({ dataset }) =>
          isSectionId(dataset.section) && !(sideBySide && isEvidenceId(dataset.section)),
      );
      const atEnd =
        !sideBySide &&
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      const section = (atEnd ? sections : sections.filter(above)).at(-1) ?? sections[0];
      if (section && window.scrollY > 0) onReadRef.current(section.dataset.section as SectionId);

      // While the page settles, a scroll is not the student's own.
      if (settling) return;
      const steps = [...root.querySelectorAll("[data-step]")].filter(above);
      const element = section?.dataset.section === "steps" ? (steps.at(-1) ?? section) : section;
      place =
        element && above(element) ? { element, top: element.getBoundingClientRect().top } : null;
    }

    function handleScroll(): void {
      frame ||= window.requestAnimationFrame(read);
    }

    function restorePlace(): void {
      if (!place?.element.isConnected) return;
      const moved = place.element.getBoundingClientRect().top - place.top;
      if (Math.abs(moved) > 1) window.scrollBy({ top: moved, behavior: "instant" });
    }

    function settle(): void {
      window.clearTimeout(settling);
      settling = window.setTimeout(() => {
        restorePlace();
        settling = 0;
        read();
      }, SETTLE_MS);
    }

    /**
     * Comes before the first scroll of a turning device. A phone's keyboard changes
     * only the height, and then the browser itself brings the field into view.
     */
    function handleWindow(): void {
      if (isPrinting() || window.innerWidth === windowWidth) return;
      windowWidth = window.innerWidth;
      settle();
    }

    function handleResize(): void {
      if (!root || isPrinting()) return;
      setLayout(sheetLayout(remWidth(root)));
      if (Math.abs(root.clientWidth - width) < 1) return;
      width = root.clientWidth;
      restorePlace();
      settle();
    }

    handleResize();
    const observer = new ResizeObserver(handleResize);
    observer.observe(root);
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleWindow);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleWindow);
      window.clearTimeout(settling);
      window.cancelAnimationFrame(frame);
    };
  }, [ref, ready]);

  return layout;
}

function remWidth(element: HTMLElement): number {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  return element.clientWidth / rem;
}
