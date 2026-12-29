import type { ChapterId } from "../types/api";

export interface ChapterVisual {
  /** The kind of problem the chapter solves, in LaTeX. */
  problem: string;
  /** Text in the chapter colour, which marks the chapter's name and place. */
  text: string;
}

/** The typical problem and the colour of every syllabus chapter, the same everywhere. */
export const CHAPTER_VISUALS: Record<ChapterId, ChapterVisual> = {
  ch1_nonlinear: { problem: "f(x) = 0", text: "text-[color:var(--ch1)]" },
  ch2_linear: { problem: "A\\mathbf{x} = \\mathbf{b}", text: "text-[color:var(--ch2)]" },
  ch3_interpolation: { problem: "y \\text{ at a given } x", text: "text-[color:var(--ch3)]" },
  ch4_diff_integration: { problem: "\\int_a^b f(x)\\,dx", text: "text-[color:var(--ch4)]" },
  ch5_ode: { problem: "y' = f(x,\\, y)", text: "text-[color:var(--ch5)]" },
  ch6_pde: { problem: "u_{xx} + u_{yy} = 0", text: "text-[color:var(--ch6)]" },
};

const FALLBACK: ChapterVisual = { problem: "f(x)", text: "text-ink-muted" };

export function chapterVisual(chapterId: string): ChapterVisual {
  return CHAPTER_VISUALS[chapterId as ChapterId] ?? FALLBACK;
}
