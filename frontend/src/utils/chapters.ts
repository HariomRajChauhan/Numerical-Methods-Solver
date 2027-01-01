import type { ChapterId } from "../types/api";

/** The kind of problem each chapter solves, in LaTeX. */
const PROBLEMS: Record<ChapterId, string> = {
  ch1_nonlinear: "f(x) = 0",
  ch2_linear: "A\\mathbf{x} = \\mathbf{b}",
  ch3_interpolation: "y \\text{ at a given } x",
  ch4_diff_integration: "\\int_a^b f(x)\\,dx",
  ch5_ode: "y' = f(x,\\, y)",
  ch6_pde: "u_{xx} + u_{yy} = 0",
};

export function chapterProblem(chapterId: string): string {
  return PROBLEMS[chapterId as ChapterId] ?? "f(x)";
}
