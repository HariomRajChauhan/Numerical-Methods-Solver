/**
 * One flowchart for every method, written by hand from the method's pseudocode:
 * the same decisions, the same loops, the same order.
 *
 * A new line in a text starts a new statement in the same box. No text is
 * longer than 60 characters.
 */

export type FlowBlock =
  | { kind: "process" | "io"; text: string }
  | { kind: "decision"; text: string; yes: FlowBlock[]; no: FlowBlock[] }
  | { kind: "loop"; text: string; body: FlowBlock[] } // repeats while text is true
  | { kind: "end"; text?: string }; // stops here

/** Flowchart blocks by method id, in reading order. */
export type Flowcharts = Record<string, FlowBlock[]>;

const END: FlowBlock = { kind: "end" };
const box = (text: string): FlowBlock => ({ kind: "process", text });
const io = (text: string): FlowBlock => ({ kind: "io", text });
const ask = (text: string, yes: FlowBlock[], no: FlowBlock[] = []): FlowBlock => ({
  kind: "decision",
  text,
  yes,
  no,
});
const loop = (text: string, ...body: FlowBlock[]): FlowBlock => ({ kind: "loop", text, body });
/** Show something and stop. */
const stop = (text: string): FlowBlock[] => [io(text), END];

const equalSpacing = ask("Equal spacing ?", [], stop("Spacing not equal: stop"));
const signChange = ask("fa × fb > 0 ?", stop("No sign change on [a, b]"));
const halveBracket = ask("fa × fc < 0 ?", [box("b = c\nfb = fc")], [box("a = c\nfa = fc")]);

export const FLOWCHARTS: Flowcharts = {
  // Chapter 1: non-linear equations
  bisection: [
    io("Input f, a, b, tol, max"),
    box("fa = f(a)\nfb = f(b)"),
    signChange,
    box("prev = a\nk = 1"),
    loop(
      "k ≤ max ?",
      box("c = (a + b)/2\nfc = f(c)"),
      box("err = |c − prev|"),
      ask("fc = 0 or err < tol ?", stop("Output c, k")),
      halveBracket,
      box("prev = c\nk = k + 1"),
    ),
    ...stop("Not converged:\n(a + b)/2, max"),
  ],

  errors_accuracy: [
    io("Input true, approx, prev, p"),
    box("Ea = |true − approx|"),
    box("Er = Ea/|true|\nEr% = Er × 100"),
    box("n = floor(2 − log₁₀(2 × Er%))"),
    ask("prev given ?", [box("approx err =\n|(approx − prev)/approx| × 100")]),
    box("rounded = approx to p places,\nhalves up"),
    box("chopped = approx cut off\nafter p places"),
    ...stop("Output all measures\nand their errors"),
  ],

  false_position: [
    io("Input f, a, b, tol, max"),
    box("fa = f(a)\nfb = f(b)"),
    signChange,
    box("prev = a\nk = 1"),
    loop(
      "k ≤ max ?",
      box("c = b − fb(b − a)/(fb − fa)\nfc = f(c)"),
      halveBracket,
      ask("Stopping rule met ?", stop("Output c, k")),
      box("prev = c\nk = k + 1"),
    ),
    ...stop("Not converged:\nc, max"),
  ],

  fixed_point: [
    io("Input g, x₀, tol, max"),
    box("x = x₀\nk = 1"),
    loop(
      "k ≤ max ?",
      box("x_new = g(x)"),
      box("err = |x_new − x|"),
      ask("Stopping rule met ?", stop("Output x_new, k")),
      ask("x_new not finite or\n|x_new| > 10¹⁰ ?", stop("Diverged: stop")),
      box("x = x_new\nk = k + 1"),
    ),
    ...stop("Not converged:\nx, max"),
  ],

  newton_raphson: [
    io("Input f, f′, x₀, tol, max"),
    box("x = x₀\nk = 1"),
    loop(
      "k ≤ max ?",
      box("fx = f(x)\ndfx = f′(x)"),
      ask("dfx = 0 ?", stop("Zero derivative: stop")),
      box("x_new = x − fx/dfx\nerr = |x_new − x|"),
      ask("Stopping rule met ?", stop("Output x_new, k")),
      ask("x_new not finite or\n|x_new| > 10¹⁰ ?", stop("Diverged: stop")),
      ask("x_new = x\ntwo steps back ?", [io("Warn: two-point oscillation")]),
      box("x = x_new\nk = k + 1"),
    ),
    ...stop("Not converged:\nx, max"),
  ],

  secant: [
    io("Input f, x₀, x₁, tol, max"),
    box("f₀ = f(x₀)\nf₁ = f(x₁)\nk = 1"),
    loop(
      "k ≤ max ?",
      box("d = f₁ − f₀"),
      ask("d = 0 ?", stop("Division by zero: stop")),
      box("x₂ = x₁ − f₁(x₁ − x₀)/d"),
      ask("Stopping rule met ?", stop("Output x₂, k")),
      box("x₀ = x₁, f₀ = f₁\nx₁ = x₂, f₁ = f(x₂)\nk = k + 1"),
    ),
    ...stop("Not converged:\nx₁, max"),
  ],

  method_comparison: [
    io("Input f, a, b, x₀, x₁, g, methods, tol, max"),
    box("Take the first selected method"),
    loop(
      "Method left ?",
      box("Run the method on the problem"),
      ask(
        "Did it fail ?",
        [box("Record the status “error”")],
        [box("Record root, iterations\nand status")],
      ),
      box("Take the next method"),
    ),
    box("x* = root of the most accurate\nconverged result"),
    box("For each result:\nresidual = |f(root)|\nerror = |root − x*|"),
    ...stop("Output the comparison table\nand the error plot"),
  ],

  nonlinear_system_direct: [
    io("Input g, x₀, tol, max"),
    box("x = x₀\nJ = Jacobian of g at x₀"),
    ask("Spectral radius\nof J ≥ 1 ?", [io("Warn: may not converge")]),
    box("k = 1"),
    loop(
      "k ≤ max ?",
      box("x_old = x"),
      box("For i = 1 to n:\nxᵢ = gᵢ(x₁, …, xₙ), newest values"),
      box("dx = x − x_old"),
      ask("Stopping rule met ?", stop("Output x, k")),
      ask("x not finite or\n‖x‖ > 10¹⁰ ?", stop("Diverged: stop")),
      box("k = k + 1"),
    ),
    ...stop("Not converged:\nx, max"),
  ],

  nonlinear_system_newton: [
    io("Input F, J, x₀, tol, max"),
    box("x = x₀\nk = 1"),
    loop(
      "k ≤ max ?",
      box("Fx = F(x)\nJₖ = J(x)"),
      ask("Jₖ singular ?", stop("Singular Jacobian: stop")),
      box("Solve Jₖ dx = −Fx"),
      box("x_new = x + dx\nerr = ‖dx‖"),
      ask("Stopping rule met ?", stop("Output x_new, k")),
      ask("x_new not finite or\n‖x_new‖ > 10¹⁰ ?", stop("Diverged: stop")),
      box("x = x_new\nk = k + 1"),
    ),
    ...stop("Not converged:\nx, max"),
  ],

  // Chapter 2: linear equations
  crout: [
    io("Input A, b"),
    box("L = 0, U = I\nk = 1"),
    loop(
      "k ≤ n ?",
      box("Column k of L, i ≥ k:\nLᵢₖ = Aᵢₖ − Σ Lᵢₛ Uₛₖ, s < k"),
      ask("Lₖₖ ≈ 0 ?", stop("Zero pivot: use pivoting")),
      box("Row k of U, j > k:\nUₖⱼ = (Aₖⱼ − Σ Lₖₛ Uₛⱼ)/Lₖₖ, s < k"),
      box("k = k + 1"),
    ),
    box("Forward: solve L y = b"),
    box("Backward: solve U x = y"),
    box("r = A x − b"),
    ...stop("Output x, r"),
  ],

  doolittle: [
    io("Input A, b"),
    box("L = I, U = 0\nk = 1"),
    loop(
      "k ≤ n ?",
      box("Row k of U, j ≥ k:\nUₖⱼ = Aₖⱼ − Σ Lₖₛ Uₛⱼ, s < k"),
      ask("Uₖₖ ≈ 0 ?", stop("Zero pivot: use pivoting")),
      box("Column k of L, i > k:\nLᵢₖ = (Aᵢₖ − Σ Lᵢₛ Uₛₖ)/Uₖₖ, s < k"),
      box("k = k + 1"),
    ),
    box("Forward: solve L y = b"),
    box("Backward: solve U x = y"),
    box("r = A x − b"),
    ...stop("Output x, r"),
  ],

  gauss_elimination: [
    io("Input A, b, pivoting"),
    box("M = [A | b]\nk = 1"),
    loop(
      "k ≤ n ?",
      ask("Partial pivoting ?", [box("Swap in the row with the\nlargest |Mᵢₖ|, i ≥ k")]),
      ask("Complete pivoting ?", [
        box("Swap in the largest |Mᵢⱼ|, i, j ≥ k\nNote the column order"),
      ]),
      ask("|Mₖₖ| ≈ 0 ?", stop("Singular or no solution: stop")),
      box("For i = k + 1 to n:\nm = Mᵢₖ/Mₖₖ\nrow i = row i − m × row k"),
      box("k = k + 1"),
    ),
    box("Back-substitute xₙ, …, x₁"),
    box("r = A x − b"),
    ...stop("Output x, r"),
  ],

  gauss_jordan: [
    io("Input A, b"),
    box("M = [A | b]\nk = 1"),
    loop(
      "k ≤ n ?",
      box("Swap in the row with the\nlargest |Mᵢₖ|, i ≥ k"),
      ask("|Mₖₖ| ≈ 0 ?", stop("Singular or no solution: stop")),
      box("row k = row k/Mₖₖ"),
      box("For i = 1 to n, i ≠ k:\nrow i = row i − Mᵢₖ × row k"),
      box("k = k + 1"),
    ),
    box("x = last column of M\nr = A x − b"),
    ...stop("Output x, r"),
  ],

  gauss_seidel: [
    io("Input A, b, x₀, tol, max"),
    box("x = x₀, x_prev = x₀\nk = 1"),
    loop(
      "k ≤ max ?",
      box("For i = 1 to n, newest xⱼ, j ≠ i:\nxᵢ = (bᵢ − Σ Aᵢⱼ xⱼ)/Aᵢᵢ"),
      box("err = max |x − x_prev|"),
      ask("err < tol ?", stop("Output x, k")),
      ask("x not finite or\nmax |x| > 10¹² ?", stop("Diverged: stop")),
      box("x_prev = x\nk = k + 1"),
    ),
    ...stop("Not converged:\nx, max"),
  ],

  jacobi: [
    io("Input A, b, x₀, tol, max"),
    box("x = x₀\nk = 1"),
    loop(
      "k ≤ max ?",
      box("For i = 1 to n, old xⱼ, j ≠ i:\nx_newᵢ = (bᵢ − Σ Aᵢⱼ xⱼ)/Aᵢᵢ"),
      box("err = max |x_new − x|"),
      ask("err < tol ?", stop("Output x_new, k")),
      ask("x_new not finite or\nmax |x_new| > 10¹² ?", stop("Diverged: stop")),
      box("x = x_new\nk = k + 1"),
    ),
    ...stop("Not converged:\nx, max"),
  ],

  matrix_inverse: [
    io("Input A"),
    box("M = [A | I]\nk = 1"),
    loop(
      "k ≤ n ?",
      box("Swap in the row with the\nlargest |Mᵢₖ|, i ≥ k"),
      ask("|Mₖₖ| ≈ 0 ?", stop("Singular matrix: stop")),
      box("row k = row k/Mₖₖ"),
      box("For every i ≠ k:\nrow i = row i − Mᵢₖ × row k"),
      box("k = k + 1"),
    ),
    box("A⁻¹ = right block of M"),
    box("Check A × A⁻¹ = I"),
    ...stop("Output A⁻¹"),
  ],

  power_method: [
    io("Input A, x₀, tol, max, mode"),
    box("x = x₀/max |x₀|\nk = 1"),
    ask("mode = smallest ?", [
      box("Factor A = PᵀLU"),
      ask("Is a pivot zero ?", stop("Zero pivot: stop")),
    ]),
    loop(
      "k ≤ max ?",
      ask(
        "mode = largest ?",
        [box("y = A x")],
        [box("Solve L z = P x,\nthen U y = z")],
      ),
      box("μ = entry of y with the largest |yᵢ|\nx_new = y/μ"),
      box("λ = μ (largest) or 1/μ (smallest)\nerr = max |x_new − x|"),
      ask("err < tol ?", stop("Output λ (Rayleigh quotient), x_new")),
      box("x = x_new\nk = k + 1"),
    ),
    ...stop("Not converged\nor diverged: λ"),
  ],

  // Chapter 3: interpolation
  bessel: [
    io("Input points, target x"),
    equalSpacing,
    box("h = spacing of the points\nPick x₀, x₁ around the target"),
    box("Build the central-difference\ntable around the pair"),
    box("p = (x − x₀)/h\nP = (y₀ + y₁)/2\nk = 1"),
    loop(
      "k ≤ highest order ?",
      ask(
        "k odd ?",
        [box("Add coefficient ×\nδᵏy at ½")],
        [box("Add coefficient ×\n(δᵏy₀ + δᵏy₁)/2")],
      ),
      box("k = k + 1"),
    ),
    ...stop("Output P"),
  ],

  cubic_spline: [
    io("Input points, boundary, targets x"),
    box("hᵢ = xᵢ₊₁ − xᵢ"),
    box("Interior rows for M₀, …, Mₙ:\nthe continuity equation"),
    ask("Natural boundary ?", [box("M₀ = Mₙ = 0")], [box("Use the given slopes\nf′(x₀) and f′(xₙ)")]),
    box("Solve for M with the\nThomas algorithm"),
    box("On each interval:\naᵢ = yᵢ, cᵢ = Mᵢ/2\ndᵢ = (Mᵢ₊₁ − Mᵢ)/(6hᵢ)"),
    box("bᵢ = (yᵢ₊₁ − yᵢ)/hᵢ\n− hᵢ(2Mᵢ + Mᵢ₊₁)/6"),
    box("Evaluate the cubic of the\ninterval that holds each x"),
    ...stop("Output the values"),
  ],

  finite_differences: [
    io("Input points, operator"),
    box("D[i][0] = yᵢ"),
    ask(
      "Forward ?",
      [box("D[i][k] =\nD[i+1][k−1] − D[i][k−1]")],
      [
        ask(
          "Backward ?",
          [box("D[i][k] =\nD[i][k−1] − D[i−1][k−1]")],
          [
            ask(
              "Central ?",
              [box("Central differences,\nlevel by level")],
              [box("Divided: D[i][k] =\n(D[i+1][k−1] − D[i][k−1])/(xᵢ₊ₖ − xᵢ)")],
            ),
          ],
        ),
      ],
    ),
    ...stop("Output D and its\nleading diagonal"),
  ],

  lagrange: [
    io("Input points, target x"),
    box("P = 0\ni = 0"),
    loop(
      "i ≤ n ?",
      box("L = 1\nj = 0"),
      loop(
        "j ≤ n ?",
        ask("j ≠ i ?", [box("L = L × (x − xⱼ)/(xᵢ − xⱼ)")]),
        box("j = j + 1"),
      ),
      box("P = P + yᵢ × L\ni = i + 1"),
    ),
    ...stop("Output P"),
  ],

  least_squares: [
    io("Input points, model"),
    ask(
      "Can the model\nbe made linear ?",
      [box("Transform (x, y) to (u, v),\nfor example v = ln y")],
      [box("(u, v) = (x, y)")],
    ),
    box("Normal equations:\nAᵢⱼ = Σ uⁱ⁺ʲ, rᵢ = Σ uⁱ × v"),
    box("Solve A c = r"),
    ask("Was the model\ntransformed ?", [box("Change c back to the\noriginal parameters")]),
    box("residuals = y − f(x)"),
    box("SSE = Σ residuals²\nR² and RMSE"),
    ...stop("Output c, SSE, R², RMSE"),
  ],

  newton_backward: [
    io("Input points, target x"),
    equalSpacing,
    box("h = x₁ − x₀\np = (x − xₙ)/h"),
    box("Build the backward\ndifferences ∇ᵏyₙ"),
    box("P = yₙ\nterm = 1, k = 1"),
    loop(
      "k ≤ n ?",
      box("term = term × (p + (k − 1))/k"),
      box("P = P + term × ∇ᵏyₙ"),
      box("k = k + 1"),
    ),
    ...stop("Output P"),
  ],

  newton_divided_difference: [
    io("Input points, target x"),
    box("T[i][0] = yᵢ, i = 0 to n\nk = 1"),
    loop(
      "k ≤ n ?",
      box("i = 0"),
      loop(
        "i ≤ n − k ?",
        box("T[i][k] = (T[i+1][k−1]\n− T[i][k−1])/(xᵢ₊ₖ − xᵢ)"),
        box("i = i + 1"),
      ),
      box("k = k + 1"),
    ),
    box("c = top row of T\nP = c₀, product = 1\nk = 1"),
    loop(
      "k ≤ n ?",
      box("product = product × (x − xₖ₋₁)"),
      box("P = P + cₖ × product\nk = k + 1"),
    ),
    ...stop("Output P"),
  ],

  newton_forward: [
    io("Input points, target x"),
    equalSpacing,
    box("h = x₁ − x₀\np = (x − x₀)/h"),
    box("Build the forward\ndifferences Δᵏy₀"),
    box("P = y₀\nterm = 1, k = 1"),
    loop(
      "k ≤ n ?",
      box("term = term × (p − (k − 1))/k"),
      box("P = P + term × Δᵏy₀"),
      box("k = k + 1"),
    ),
    ...stop("Output P"),
  ],

  stirling: [
    io("Input points, target x"),
    equalSpacing,
    box("h = spacing of the points\nPick x₀ nearest to the target"),
    box("Build the central-difference\ntable around x₀"),
    box("p = (x − x₀)/h\nP = y₀\nk = 1"),
    loop(
      "k ≤ highest order ?",
      ask(
        "k odd ?",
        [box("Add coefficient × mean of\nδᵏy at −½ and ½")],
        [box("Add coefficient ×\nδᵏy₀")],
      ),
      box("k = k + 1"),
    ),
    ...stop("Output P"),
  ],

  // Chapter 4: differentiation and integration
  boole: [
    io("Input f, a, b, n"),
    ask("n a multiple of 4 ?", [], stop("Use a multiple of 4")),
    box("h = (b − a)/n\nI = 0"),
    box("Take the first panel x₀, …, x₄"),
    loop(
      "Panel left ?",
      box("S = 7y₀ + 32y₁ + 12y₂ + 32y₃ + 7y₄"),
      box("I = I + (2h/45) × S"),
      box("Take the next panel"),
    ),
    ...stop("Output I"),
  ],

  gauss_legendre: [
    io("Input f, a, b, n, m"),
    box("Get n nodes tᵢ and weights wᵢ\non [−1, 1]"),
    box("H = (b − a)/m\nI = 0, k = 0"),
    loop(
      "k ≤ m − 1 ?",
      box("l = a + k × H\nc = l + H/2\ni = 0"),
      loop(
        "i ≤ n − 1 ?",
        box("x = c + (H/2) × tᵢ"),
        box("I = I + (H/2) × wᵢ × f(x)\ni = i + 1"),
      ),
      box("k = k + 1"),
    ),
    ...stop("Output I"),
  ],

  local_extrema: [
    io("Input points"),
    equalSpacing,
    box("h = x₁ − x₀\np = (x − x₀)/h"),
    box("Build the Newton forward\npolynomial P(p)"),
    box("Solve P′(p) = 0 for\nthe real roots p*"),
    box("Keep 0 ≤ p* ≤ n − 1\nTake the first p*"),
    loop(
      "Root left ?",
      ask(
        "P″(p*) < 0 ?",
        [box("Maximum")],
        [ask("P″(p*) > 0 ?", [box("Minimum")], [box("Inconclusive")])],
      ),
      box("x* = x₀ + p* × h\ny* = P(p*)\nTake the next p*"),
    ),
    ...stop("Output every x*, y*\nand its type"),
  ],

  newton_cotes: [
    io("Input f, a, b, n, m"),
    box("Integrate the Lagrange basis:\nCotes numbers c₀, …, cₙ"),
    box("N = n × m\nh = (b − a)/N"),
    box("I = 0\nk = 0"),
    loop(
      "k ≤ m − 1 ?",
      box("base = k × n\ni = 0"),
      loop(
        "i ≤ n ?",
        box("x = a + (base + i) × h\nI = I + h × cᵢ × f(x)"),
        box("i = i + 1"),
      ),
      box("k = k + 1"),
    ),
    ...stop("Output I"),
  ],

  numerical_differentiation: [
    io("Input source, target, order, scheme, h"),
    ask(
      "Source is a table ?",
      [
        equalSpacing,
        box("h = x₁ − x₀\np = (target − base)/h"),
        box("Build the forward, backward\nor central differences"),
        box("Weight each by its basis\nderivative, divide by h^order"),
      ],
      [
        box("Evaluate f at the\nnodes x ± k × h"),
        box("Apply the scheme's weights,\ndivide by h^order"),
      ],
    ),
    ...stop("Output the derivative"),
  ],

  romberg: [
    io("Input f, a, b, tol, levels"),
    box("h = b − a\nR[1,1] = (h/2)(f(a) + f(b))\ni = 2"),
    loop(
      "i ≤ levels ?",
      box("h = h/2\nS = Σ f at the new nodes"),
      box("R[i,1] = R[i−1,1]/2 + h × S\nj = 2"),
      loop(
        "j ≤ i ?",
        box("d = R[i,j−1] − R[i−1,j−1]\nR[i,j] = R[i,j−1] + d/(4ʲ⁻¹ − 1)"),
        box("j = j + 1"),
      ),
      ask("|R[i,i] − R[i−1,i−1]| < tol ?", stop("Output R[i,i]")),
      box("i = i + 1"),
    ),
    ...stop("Not converged:\nR[levels,levels]"),
  ],

  simpson_13: [
    io("Input f, a, b, n"),
    ask("n odd ?", stop("Use an even n")),
    box("h = (b − a)/n\ntotal = f(a) + f(b)\ni = 1"),
    loop(
      "i ≤ n − 1 ?",
      ask(
        "i odd ?",
        [box("total = total\n+ 4f(a + i × h)")],
        [box("total = total\n+ 2f(a + i × h)")],
      ),
      box("i = i + 1"),
    ),
    box("I = (h/3) × total"),
    ...stop("Output I"),
  ],

  simpson_38: [
    io("Input f, a, b, n"),
    ask("n a multiple of 3 ?", [], stop("Use a multiple of 3")),
    box("h = (b − a)/n\ntotal = f(a) + f(b)\ni = 1"),
    loop(
      "i ≤ n − 1 ?",
      ask(
        "i a multiple of 3 ?",
        [box("total = total\n+ 2f(a + i × h)")],
        [box("total = total\n+ 3f(a + i × h)")],
      ),
      box("i = i + 1"),
    ),
    box("I = (3h/8) × total"),
    ...stop("Output I"),
  ],

  trapezoidal: [
    io("Input f, a, b, n"),
    box("h = (b − a)/n"),
    box("total = f(a) + f(b)\ni = 1"),
    loop("i ≤ n − 1 ?", box("total = total + 2f(a + i × h)"), box("i = i + 1")),
    box("I = (h/2) × total"),
    ...stop("Output I"),
  ],

  weddle: [
    io("Input f, a, b, n"),
    ask("n a multiple of 6 ?", [], stop("Use a multiple of 6")),
    box("h = (b − a)/n\nI = 0"),
    box("Take the first panel x₀, …, x₆"),
    loop(
      "Panel left ?",
      box("S = y₀ + 5y₁ + y₂ + 6y₃\n+ y₄ + 5y₅ + y₆"),
      box("I = I + (3h/10) × S"),
      box("Take the next panel"),
    ),
    ...stop("Output I"),
  ],

  // Chapter 5: ordinary differential equations
  bvp_finite_difference: [
    io("Input f, a, b, α, condition at b,\nh, tol, max, y₀"),
    box("Grid xᵢ = a + i × h\nEquation Fᵢ at each interior node"),
    ask("y(b) given ?", [box("y(b) = β")], [box("Eliminate the ghost\nvalue yₙ₊₁")]),
    ask(
      "f linear in y, y′ ?",
      [box("Build aᵢ, bᵢ, cᵢ, dᵢ\nSolve once (Thomas)"), ...stop("Output grid, slopes,\nresidual")],
      [
        box("k = 1"),
        loop(
          "k ≤ max ?",
          box("Build J, solve J δ = −h²F\n(Thomas; pivoting if a pivot = 0)"),
          box("Choose λ that lowers the residual\ny = y + λδ"),
          ask("max |δ| < tol ?", stop("Output grid, slopes,\nresidual")),
          box("k = k + 1"),
        ),
        ...stop("Not converged:\ngrid, slopes, residual"),
      ],
    ),
  ],

  bvp_shooting: [
    io("Input f, a, b, α, condition at b,\ns₁, s₂, tol, max"),
    box("y′ = z, z′ = f(x, y, z)\ny(a) = α, z(a) = s"),
    box("Shot 1 at s₁ gives φ₁\nShot 2 at s₂ gives φ₂\nk = 2"),
    ask(
      "f linear in y, z ?",
      [
        box("s* = s₁\n− φ₁(s₂ − s₁)/(φ₂ − φ₁)"),
        box("Fire a check shot at s*"),
        ...stop("Output s* and the solution"),
      ],
      [
        loop(
          "k < max ?",
          ask(
            "Secant update ?",
            [box("s = sₖ − φₖ(sₖ − sₖ₋₁)\n/(φₖ − φₖ₋₁)")],
            [box("s = sₖ − φₖ/(dφ/ds)")],
          ),
          box("Halve the step up to 5 times\nif |φ| grows or blows up"),
          box("Fire a shot at s\nk = k + 1"),
          ask("|φ| < tol ?", stop("Output s and\nthe solution")),
        ),
        ...stop("Not converged:\nbest s and solution"),
      ],
    ),
  ],

  euler: [
    io("Input f, x₀, y₀, h, n"),
    box("x = x₀, y = y₀\nk = 0"),
    loop(
      "k ≤ n − 1 ?",
      box("slope = f(x, y)"),
      box("y = y + h × slope"),
      box("x = x + h\nk = k + 1"),
    ),
    ...stop("Output y"),
  ],

  ode_second_order_rk: [
    io("Input f, x₀, y₀, z₀, h, n"),
    box("y′ = z\nz′ = f(x, y, z)"),
    box("Y = (y₀, z₀), x = x₀\nk = 0"),
    loop(
      "k ≤ n − 1 ?",
      box("K₁ = F(x, Y)\nK₂ = F(x + h/2, Y + hK₁/2)"),
      box("K₃ = F(x + h/2, Y + hK₂/2)\nK₄ = F(x + h, Y + hK₃)"),
      box("Y = Y\n+ (h/6)(K₁ + 2K₂ + 2K₃ + K₄)"),
      box("x = x + h\nk = k + 1"),
    ),
    ...stop("Output Y = (y, z)"),
  ],

  ode_system_rk: [
    io("Input F, x₀, Y₀, h, n"),
    box("x = x₀, Y = Y₀\nk = 0"),
    loop(
      "k ≤ n − 1 ?",
      box("K₁ = F(x, Y)\nK₂ = F(x + h/2, Y + hK₁/2)"),
      box("K₃ = F(x + h/2, Y + hK₂/2)\nK₄ = F(x + h, Y + hK₃)"),
      box("Y = Y\n+ (h/6)(K₁ + 2K₂ + 2K₃ + K₄)"),
      box("x = x + h\nk = k + 1"),
    ),
    ...stop("Output Y"),
  ],

  runge_kutta_2: [
    io("Input f, x₀, y₀, h, n, a₂"),
    box("c₂ = 1/(2a₂)"),
    box("x = x₀, y = y₀\nk = 0"),
    loop(
      "k ≤ n − 1 ?",
      box("k₁ = f(x, y)\nk₂ = f(x + c₂h, y + c₂hk₁)"),
      box("y = y + h((1 − a₂)k₁ + a₂k₂)"),
      box("x = x + h\nk = k + 1"),
    ),
    ...stop("Output y"),
  ],

  runge_kutta_4: [
    io("Input f, x₀, y₀, h, n"),
    box("x = x₀, y = y₀\nk = 0"),
    loop(
      "k ≤ n − 1 ?",
      box("k₁ = f(x, y)\nk₂ = f(x + h/2, y + hk₁/2)"),
      box("k₃ = f(x + h/2, y + hk₂/2)\nk₄ = f(x + h, y + hk₃)"),
      box("y = y\n+ (h/6)(k₁ + 2k₂ + 2k₃ + k₄)"),
      box("x = x + h\nk = k + 1"),
    ),
    ...stop("Output y"),
  ],

  taylor_series: [
    io("Input f, x₀, y₀, h, n, p"),
    box("Y₁ = f\nk = 2"),
    loop("k ≤ p ?", box("Yₖ = d/dx(Yₖ₋₁) + d/dy(Yₖ₋₁) × f"), box("k = k + 1")),
    box("x = x₀, y = y₀\ni = 1"),
    loop(
      "i ≤ n ?",
      box("y = y + Σ (hʲ/j!) × Yⱼ(x, y)\nfor j = 1 to p"),
      box("x = x + h\ni = i + 1"),
    ),
    ...stop("Output y"),
  ],

  // Chapter 6: partial differential equations
  fd_approximations: [
    io("Input source, h, k"),
    box("Find the exact weights\nof each formula"),
    box("Apply the formulas to the\nfunction or the grid"),
    box("Find the absolute and relative\nerrors and the order"),
    box("Write the update formula\nof the chosen equation"),
    ...stop("Output values, errors\nand formula"),
  ],

  heat_bendre_schmidt: [
    io("Input α, L, nx, k, steps,\ninitial, left, right"),
    box("h = L/nx\nr = αk/h²"),
    box("uᵢ = initial(i × h), all nodes\nj = 1"),
    loop(
      "j ≤ steps ?",
      box("For each interior i:\nnewᵢ = r uᵢ₋₁ + (1 − 2r)uᵢ + r uᵢ₊₁"),
      box("new at 0 = left(j × k)\nnew at L = right(j × k)"),
      box("u = new\nj = j + 1"),
    ),
    ...stop("Output u at every time"),
  ],

  heat_crank_nicolson: [
    io("Input α, L, nx, k, steps,\ninitial, left, right"),
    box("h = L/nx\nr = αk/h²"),
    box("uᵢ = initial(i × h), all nodes\nj = 1"),
    loop(
      "j ≤ steps ?",
      box("For each interior i:\ndᵢ = (r/2)(uᵢ₋₁ + uᵢ₊₁) + (1 − r)uᵢ"),
      box("First d: + (r/2) left(j × k)\nLast d: + (r/2) right(j × k)"),
      box("Solve (Thomas): (1 + r)newᵢ\n− (r/2)(newᵢ₋₁ + newᵢ₊₁) = dᵢ"),
      box("new at 0 = left(j × k)\nnew at L = right(j × k)"),
      box("u = new\nj = j + 1"),
    ),
    ...stop("Output u at every time"),
  ],

  laplace: [
    io("Input boundary, h, k, ω, tol, max"),
    box("β = (h/k)²\nInside: u = starting value"),
    box("sweep = 1"),
    loop(
      "sweep ≤ max ?",
      box("Take the first inner node:\ntop row, left end"),
      loop(
        "Node left ?",
        box("avg = (uᵢ₊₁,ⱼ + uᵢ₋₁,ⱼ\n+ β(uᵢ,ⱼ₊₁ + uᵢ,ⱼ₋₁))/(2(1 + β))"),
        box("uᵢ,ⱼ = (1 − ω)uᵢ,ⱼ + ω × avg"),
        box("Take the next node"),
      ),
      ask("Largest change < tol ?", stop("Output u, sweep")),
      box("sweep = sweep + 1"),
    ),
    ...stop("Not converged:\nu, max"),
  ],

  pde_classification: [
    io("Input A, B, C"),
    box("Δ = B² − 4AC"),
    ask(
      "Δ < 0 ?",
      stop("Elliptic"),
      [ask("Δ = 0 ?", stop("Parabolic"), stop("Hyperbolic"))],
    ),
  ],

  poisson: [
    io("Input f, boundary, h, k, ω, tol, max"),
    box("β = (h/k)²\nInside: u = starting value"),
    box("sweep = 1"),
    loop(
      "sweep ≤ max ?",
      box("Take the first inner node:\ntop row, left end"),
      loop(
        "Node left ?",
        box("s = uᵢ₊₁,ⱼ + uᵢ₋₁,ⱼ\n+ β(uᵢ,ⱼ₊₁ + uᵢ,ⱼ₋₁)"),
        box("new = (s − h²fᵢ,ⱼ)/(2(1 + β))"),
        box("uᵢ,ⱼ = (1 − ω)uᵢ,ⱼ + ω × new\nTake the next node"),
      ),
      ask("Largest change < tol ?", stop("Output u, sweep")),
      box("sweep = sweep + 1"),
    ),
    ...stop("Not converged:\nu, max"),
  ],

  wave: [
    io("Input c, L, nx, k, steps,\nf, g, left, right"),
    box("h = L/nx\ns = (ck/h)²"),
    box("oldᵢ = f(i × h), gᵢ = g(i × h)\nfor every node i"),
    box("Level 1:\nuᵢ = (s/2)(oldᵢ₋₁ + oldᵢ₊₁)\n+ (1 − s)oldᵢ + k gᵢ"),
    box("u at 0 = left(k)\nu at L = right(k)\nj = 2"),
    loop(
      "j ≤ steps ?",
      box("Each interior i: newᵢ =\ns(uᵢ₋₁ + uᵢ₊₁) + 2(1 − s)uᵢ − oldᵢ"),
      box("new at 0 = left(j × k)\nnew at L = right(j × k)"),
      box("old = u, u = new\nj = j + 1"),
    ),
    ...stop("Output u at every time"),
  ],
};
