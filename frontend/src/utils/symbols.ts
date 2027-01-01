/** Names and numbers from the solver, written as mathematics. */

const GREEK = new Set(["alpha", "beta", "gamma", "delta", "kappa", "lambda", "omega", "mu", "sigma"]);

/** `x1` → `x_{1}`, `x_end` → `x_{\text{end}}`, `lambda` → `\lambda`. Null for ordinary words. */
export function symbolLatex(name: string): string | null {
  if (name === "r_squared") return "R^{2}";
  if (GREEK.has(name)) return `\\${name}`;
  if (/^[A-Za-z]$/.test(name)) return name;
  const match = /^([A-Za-z])_?(\d+)$/.exec(name) ?? /^([A-Za-z])_([A-Za-z]+)$/.exec(name);
  if (!match) return null;
  const [, letter, index] = match;
  // u_x and u_xy are derivatives; x_end and t_final are words.
  const isWord = /[A-Za-z]/.test(index) && !/^[xyt]{1,2}$/.test(index);
  return isWord ? `${letter}_{\\text{${index}}}` : `${letter}_{${index}}`;
}

/** `1.5e-6` → `1.5\times 10^{-6}`. Text that is not a number becomes upright text. */
export function numberLatex(text: string): string {
  const power = /^(-?[\d.]+)e([+-]?\d+)$/.exec(text);
  if (power) return `${power[1]}\\times 10^{${Number(power[2])}}`;
  if (/^-?[\d.]+$/.test(text)) return text;
  return `\\text{${text.replace(/[\\{}$%&#_^~]/g, " ")}}`;
}

/** Rows of ready LaTeX in square brackets. */
export function matrixLatex(rows: string[][]): string {
  return `\\begin{bmatrix}${rows.map((row) => row.join(" & ")).join("\\\\ ")}\\end{bmatrix}`;
}
