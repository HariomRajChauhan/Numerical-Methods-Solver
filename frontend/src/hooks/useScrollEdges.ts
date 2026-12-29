import { type RefObject, useEffect, useState } from "react";

export interface ScrollEdges {
  left: boolean;
  right: boolean;
}

/** Which side edges of a scrolling box hide more content. */
export function useScrollEdges(ref: RefObject<HTMLElement | null>): ScrollEdges {
  const [edges, setEdges] = useState<ScrollEdges>({ left: false, right: false });

  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    function update(): void {
      if (!box) return;
      const left = box.scrollLeft > 2;
      const right = box.scrollLeft + box.clientWidth < box.scrollWidth - 2;
      setEdges((old) => (old.left === left && old.right === right ? old : { left, right }));
    }
    update();
    box.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(box);
    return () => {
      box.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [ref]);

  return edges;
}
