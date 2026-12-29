import { type ReactNode, useEffect, useRef, useState } from "react";

import { SECTIONS, type OpenEvidence, type SectionId } from "./sections";
import { usePrinting } from "../../utils/print";

interface SectionProps {
  id: SectionId;
  /** Extra text after the heading, such as "22 steps". */
  detail?: string;
  /** The half of the evidence sheet that shows this section on large screens. */
  half?: keyof OpenEvidence;
  children: ReactNode;
}

/** One of the eight sections. Each exists once in the page, at every screen size. */
export function Section({ id, detail, half, children }: SectionProps) {
  return (
    <section
      id={`section-${id}`}
      data-section={id}
      data-half={half}
      aria-labelledby={`heading-${id}`}
    >
      <h2
        id={`heading-${id}`}
        tabIndex={-1}
        className="mb-3 flex flex-wrap items-baseline gap-x-3 text-xl font-bold text-ink focus:outline-none"
      >
        {SECTIONS[id].label}
        {detail && <span className="font-sans text-sm font-normal text-ink-muted">{detail}</span>}
      </h2>
      {children}
    </section>
  );
}

/** Mounts heavy content, such as the graph, only when it is about to be seen. */
export function WhenNear({ reserve, children }: { reserve: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(() => typeof IntersectionObserver === "undefined");
  const printing = usePrinting();

  useEffect(() => {
    const element = ref.current;
    if (!element || near) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin: "600px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [near]);

  return (
    <div ref={ref} className={reserve ? "plot-reserve" : undefined}>
      {(near || printing) && children}
    </div>
  );
}
