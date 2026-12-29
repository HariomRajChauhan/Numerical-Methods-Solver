import { type ReactNode, useRef } from "react";

import { type ScrollEdges, useScrollEdges } from "../../hooks/useScrollEdges";

/** Shadows at the edges of a box that has more content to the side. */
export function EdgeShadows({ edges }: { edges: ScrollEdges }) {
  return (["left", "right"] as const).map(
    (side) =>
      edges[side] && (
        <span
          key={side}
          aria-hidden="true"
          className={`no-print pointer-events-none absolute bottom-0 top-0 z-30 w-5 from-black/20 to-transparent ${
            side === "left" ? "left-0 bg-gradient-to-r" : "right-0 bg-gradient-to-l"
          }`}
        />
      ),
  );
}

interface ScrollBoxProps {
  /** What the box holds, for the keyboard user who scrolls it. */
  label: string;
  className?: string;
  children: ReactNode;
}

/** Content that may be wider than its place, such as a formula, scrolls here and not the page. */
export function ScrollBox({ label, className = "", children }: ScrollBoxProps) {
  const ref = useRef<HTMLDivElement>(null);
  const edges = useScrollEdges(ref);
  // Only a box that really scrolls takes part in the tab order.
  const scrolls = edges.left || edges.right;
  return (
    <div className="relative isolate min-w-0 max-w-full">
      <div
        ref={ref}
        role={scrolls ? "group" : undefined}
        aria-label={scrolls ? label : undefined}
        tabIndex={scrolls ? 0 : undefined}
        className={`overflow-x-auto scroll-slim focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent ${className}`}
      >
        {children}
      </div>
      <EdgeShadows edges={edges} />
    </div>
  );
}
