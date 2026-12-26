import type { IconName } from "../components/ui/Icon";
import type { ChapterId } from "../types/api";

export interface ChapterVisual {
  icon: IconName;
  /** The kind of problem the chapter solves, in LaTeX. */
  problem: string;
  /** Fill of the chapter progress bar. */
  gradient: string;
  /** Soft tinted surface for icons and badges. */
  tint: string;
  /** Accent text colour that pairs with the tint. */
  accent: string;
  /** Soft border used by chapter hero panels. */
  border: string;
}

/** Icons, colours and typical problem for every syllabus chapter (stable across the app). */
export const CHAPTER_VISUALS: Record<ChapterId, ChapterVisual> = {
  ch1_nonlinear: {
    icon: "target",
    problem: "f(x) = 0",
    gradient: "from-[var(--ch1)] to-[var(--ch1)]",
    tint: "bg-[color-mix(in_oklab,var(--ch1)_12%,transparent)] text-[color:var(--ch1)]",
    accent: "text-[color:var(--ch1)]",
    border: "border-[color-mix(in_oklab,var(--ch1)_35%,transparent)]",
  },
  ch2_linear: {
    icon: "grid",
    problem: "A\\mathbf{x} = \\mathbf{b}",
    gradient: "from-[var(--ch2)] to-[var(--ch2)]",
    tint: "bg-[color-mix(in_oklab,var(--ch2)_12%,transparent)] text-[color:var(--ch2)]",
    accent: "text-[color:var(--ch2)]",
    border: "border-[color-mix(in_oklab,var(--ch2)_35%,transparent)]",
  },
  ch3_interpolation: {
    icon: "chart",
    problem: "y \\text{ at a given } x",
    gradient: "from-[var(--ch3)] to-[var(--ch3)]",
    tint: "bg-[color-mix(in_oklab,var(--ch3)_12%,transparent)] text-[color:var(--ch3)]",
    accent: "text-[color:var(--ch3)]",
    border: "border-[color-mix(in_oklab,var(--ch3)_35%,transparent)]",
  },
  ch4_diff_integration: {
    icon: "integral",
    problem: "\\int_a^b f(x)\\,dx",
    gradient: "from-[var(--ch4)] to-[var(--ch4)]",
    tint: "bg-[color-mix(in_oklab,var(--ch4)_12%,transparent)] text-[color:var(--ch4)]",
    accent: "text-[color:var(--ch4)]",
    border: "border-[color-mix(in_oklab,var(--ch4)_35%,transparent)]",
  },
  ch5_ode: {
    icon: "wave",
    problem: "y' = f(x,\\, y)",
    gradient: "from-[var(--ch5)] to-[var(--ch5)]",
    tint: "bg-[color-mix(in_oklab,var(--ch5)_12%,transparent)] text-[color:var(--ch5)]",
    accent: "text-[color:var(--ch5)]",
    border: "border-[color-mix(in_oklab,var(--ch5)_35%,transparent)]",
  },
  ch6_pde: {
    icon: "layers",
    problem: "u_{xx} + u_{yy} = 0",
    gradient: "from-[var(--ch6)] to-[var(--ch6)]",
    tint: "bg-[color-mix(in_oklab,var(--ch6)_12%,transparent)] text-[color:var(--ch6)]",
    accent: "text-[color:var(--ch6)]",
    border: "border-[color-mix(in_oklab,var(--ch6)_35%,transparent)]",
  },
};

const FALLBACK: ChapterVisual = { ...CHAPTER_VISUALS.ch1_nonlinear, icon: "book" };

export function chapterVisual(chapterId: string | undefined): ChapterVisual {
  if (!chapterId) return FALLBACK;
  return CHAPTER_VISUALS[chapterId as ChapterId] ?? FALLBACK;
}
