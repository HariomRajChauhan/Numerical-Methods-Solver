# Task: implement the five remaining Chapter 6 (PDE) solvers

> **Status: completed on 2026-12-26. Do not run this task again.**
>
> All five methods are implemented, tested and merged into `main`. The text below is kept as a record of the specification, so where it describes stubs or files to create, it means the state before the work. The reference values are still correct and are asserted by the tests.
>
> | Method | Solver | Tests | Commit |
> |---|---|---|---|
> | `laplace` | `laplace.py`, `_elliptic.py` | `test_laplace.py` | `166e6b6` |
> | `poisson` | `poisson.py`, `_elliptic.py` | `test_poisson.py` | `838cb0a` |
> | `heat_bendre_schmidt` | `heat_bendre_schmidt.py`, `_marching.py` | `test_heat_bendre_schmidt.py` | `d5e9251` |
> | `heat_crank_nicolson` | `heat_crank_nicolson.py`, `_marching.py` | `test_heat_crank_nicolson.py` | `20f9afa`, `114640b` |
> | `wave` | `wave.py`, `_marching.py` | `test_wave.py` | `fe48228` |
>
> Differences from the specification:
>
> - **Crank-Nicolson step study:** the two finer grids use SciPy's banded solver for speed. The user's own grid still uses the Thomas algorithm, and a test checks that the two agree.
> - **Extra input limits:** the heat and wave methods also return HTTP 400 for initial or boundary values above 1e9 and for mesh ratios (`r`, `lambda`) above 1e6. `laplace` and `poisson` return HTTP 400 when `h` and `k` differ by a factor of more than 1e6.
> - **`site.ts`:** the "coming soon" sentence was updated separately, at the owner's request, in `b504db4`.

You are a senior Python engineer with a solid background in numerical analysis. You have read/write access to this repository and can run commands. Implement these five methods, which were "coming soon" stubs when this was written:

| Order | Method id (exact spelling) | Problem |
|---|---|---|
| 1 | `laplace` | u_xx + u_yy = 0 on a rectangle |
| 2 | `poisson` | u_xx + u_yy = f(x, y) on a rectangle |
| 3 | `heat_bendre_schmidt` | u_t = alpha u_xx, explicit scheme |
| 4 | `heat_crank_nicolson` | u_t = alpha u_xx, implicit scheme |
| 5 | `wave` | u_tt = c^2 u_xx, explicit scheme |

The id `heat_bendre_schmidt` is misspelled on purpose: other code refers to it. Do not rename it. The display name is "Bender-Schmidt".

Users are engineering students (ENSH 252, IOE / Tribhuvan University) who compare the output with hand-worked exam answers. Correct numbers and readable working matter more than extra features.

Do the methods in the order above. Finish one completely, with every check in section 8 passing, before starting the next.

---

## 1. Read these files first

| File | Why |
|---|---|
| `README.md`, "How to add a new method" and "The solver contract" | The rules every solver follows |
| `backend/app/core/models.py` | `MethodMeta`, `InputField`, `SolveResponse`, `Step`, `DataTable`, `PlotPayload`, `ErrorInfo` |
| `backend/app/core/parser.py` | `parse_expression`, `make_function`, `expr_to_latex` |
| `backend/app/solvers/_common.py` | Field factories, `format_num`, `failed_response` |
| `backend/app/solvers/ch6_pde/fd_approximations.py` | **The style to copy**: same chapter, same conventions |
| `backend/app/solvers/ch6_pde/_pde_common.py` | `table_num` for table cells |
| `backend/app/solvers/ch6_pde/stubs.py` | The stubs you will replace; reuse their theory text |
| `backend/tests/test_ch6_pde.py`, `backend/tests/test_stubs.py` | Test style, and the catalogue lists you must update |

The backend discovers solvers automatically and the frontend builds every form and page from `MethodMeta`. **You should not need to change any router or frontend component.**

## 2. Files to create or change

Create, in `backend/app/solvers/ch6_pde/`:

- `_elliptic.py`: shared grid, boundary, iteration, direct-solve, table and plot code for `laplace` and `poisson`
- `_marching.py`: shared grid, initial/boundary data, tables, plot and step study for the two heat methods and `wave`
- `laplace.py`, `poisson.py`, `heat_bendre_schmidt.py`, `heat_crank_nicolson.py`, `wave.py`: metadata plus a short `solve`

The leading underscore matters: the loader skips `_*.py`, so helpers are not treated as solvers.

Create one test file per method: `backend/tests/test_<method_id>.py`.

For **each** method, also:

1. Delete its `register_coming_soon(...)` call from `stubs.py`. A duplicate id raises `RegistrationError` at startup. After the last one, leave `stubs.py` as an empty module with its docstring and no unused imports.
2. Add its id to `IMPLEMENTED[Chapter.CH6_PDE]` in `backend/tests/test_stubs.py`.
3. Update `README.md`: the "46 available and 5 syllabus methods" line, and the Chapter 6 row of the roadmap table.

`test_stub_detail_endpoint_returns_meta` in `test_stubs.py` hard-codes `laplace` as a stub. When you implement `laplace`, point that test at `wave`. When you implement `wave`, no stubs remain: remove that test, and reword the README sentences that describe Chapter 6 methods as coming soon.

When all five are done, `frontend/src/content/site.ts` still says "Some catalogue entries are marked coming soon". It is part of the legal text, so do not edit it. Mention it in your final report.

## 3. Rules that apply to every method

### 3.1 Security (non-negotiable)

- User text reaches SymPy **only** through `app.core.parser.parse_expression`.
- Never call `sympy.parse_expr`, `sympify`, `sp.S`, `eval` or `exec`. They all evaluate text as Python, which allows remote code execution. An existing test scans the chapter folder for these calls.

### 3.2 Errors and status

| Situation | What to do |
|---|---|
| Invalid input (bad sizes, non-positive length, bad omega) | `raise InvalidInputError(message, hint=...)`, which returns HTTP 400 |
| A formula undefined at a needed node | Let the `EvaluationError` from `make_function` propagate (HTTP 400) |
| Method ran and finished | `SolveStatus.CONVERGED` |
| Iteration limit or time budget reached | `SolveStatus.MAX_ITER` with the last iterate and a warning |
| Numerical blow-up (rules in each section) | `SolveStatus.DIVERGED` with a warning |
| Mathematical breakdown, such as a singular system | `failed_response(META.id, message)` |

Never replace an unknown value with 0. Use `None` and add a warning. Never catch a broad `Exception` just to hide a failure.

### 3.3 Input handling

- `validate_inputs` has already applied defaults, types and `min`/`max` before `solve` runs. Read values directly, as in `inputs["nx"]`.
- The precision field's key is `decimal_precision`. Use `precision_field()`.
- `function_field()` and `number_field()` cannot set every option. When you need a default formula or `min`/`max`, build the `InputField` directly, for example `InputField(key="left", label="u(0, y)", type="function", variable="y", default="0")`.
- `variable` lists the allowed names and is enforced: `"y"`, `"x"`, `"t"`, `"x, y"` or `"x, t"`.
- An optional function that is left blank arrives as `None`.
- Set `variables=[...]` on `MethodMeta`; it feeds the on-screen keypad.
- The parser has no piecewise syntax. Triangular profiles are written with `Min`, for example `Min(x, 1-x)`. Say so in the field help.

### 3.4 Numerics

- `make_function` on a constant returns a plain float, even for array input. Broadcast it with `np.broadcast_to(...)`.
- Compute nodes as `i * h`, never by repeated addition.
- `pytest` turns every `RuntimeWarning` into an error. Stop marching as soon as a level contains a non-finite value or one above `1e12` in magnitude.
- Respect `limits.max_iterations`. For iterative loops, also stop when `time.monotonic()` shows more than 40% of `limits.timeout_seconds` used. A timed-out solver thread cannot be killed and keeps using a worker.
- The largest input the schema allows must finish within 5 seconds.

### 3.5 Output

- **`result` must be flat**: no nested dicts, because the Answer tab prints those as raw JSON. The first key is shown as the headline.
- **Table cells**: use `table_num(value, decimals)`. **Step LaTeX**: use `format_num(value, decimals)`. `format_num` returns LaTeX, so never put it in a table.
- **Steps**: show the formula, then the same formula with numbers substituted, then the value. Cap the number of steps as given in each section.
- **Long tables**: with more than 25 time levels, show 25 evenly spaced levels including the first and last, and say so in the table title.
- **One plot per response.** For heatmaps, `colorbar.title` must be a dict, `{"text": "u"}`; the frontend theme drops a plain string. The theme sets the colours.
- Fill `errors.absolute`, `errors.relative_percent` and `errors.order_of_convergence` only with measured values. Never hard-code an order.
- `theory`, `formulas` and `pseudocode` must describe exactly what the code does, including the meaning of `r`.

### 3.6 Code quality

- Python 3.11+, fully typed (`mypy` strict), `ruff` clean, no `# noqa` or `# type: ignore` without a reason.
- Short functions with docstrings. No leftover commented-out reasoning.
- No new dependencies. NumPy, SciPy and SymPy are available.

---

## 4. `laplace` and `poisson`

### 4.1 Discretisation

Rectangle `0 <= x <= a`, `0 <= y <= b`; `h = a/nx`, `k = b/ny`; `beta = (h/k)^2`. At each interior node:

```
u[i,j] = ( u[i+1,j] + u[i-1,j] + beta*(u[i,j+1] + u[i,j-1]) - h^2 * f[i,j] ) / (2*(1 + beta))
```

Laplace has `f = 0`. With `h = k` this is the usual average of four neighbours. **Do not assume `h = k`.**

Sign convention for Poisson: `u_xx + u_yy = f`. State it in the field label, because some textbooks write `-f`.

### 4.2 Inputs

| Key | Type | Default | Notes |
|---|---|---|---|
| `f` (`poisson` only) | function of `x, y` | `-10*(x^2 + y^2 + 10)` | Source term, required |
| `boundary_mode` | select: `functions`, `grid` | `functions` | |
| `a`, `b` | number | `1` (`3` for `poisson`) | Must be > 0 |
| `nx`, `ny` | integer, 2 to 40 | `4` (`3` for `poisson`) | Number of intervals; ignored in grid mode |
| `left`, `right` | function of `y` | `0` | u(0, y) and u(a, y) |
| `bottom`, `top` | function of `x` | `0`; `laplace` uses `100` for `top` | u(x, 0) and u(x, b) |
| `boundary_grid` | matrix | a 4x4 example | Grid mode only |
| `method` | select: `gauss_seidel`, `jacobi`, `sor`, `direct` | `gauss_seidel` | Label the first "Gauss-Seidel (Liebmann)" |
| `optimal_omega` | boolean | `true` | SOR only |
| `omega` | number | `1.5` | SOR only, when `optimal_omega` is off; require 0 < omega < 2 |
| `initial_guess` | select: `zero`, `average` | `zero` | `average` = mean of the boundary values |
| `tolerance`, `max_iterations` | factories | `1e-6`, `500` | |
| `exact` | function of `x, y` | blank | Optional; enables error output |
| `step_study` | boolean | `false` | Needs `exact` and functions mode; otherwise warn and skip |
| `decimal_precision` | `precision_field()` | | |

**Grid mode:** the outer ring of `boundary_grid` holds the boundary values and the interior cells are ignored. **The first row is the top edge (y = b)**, as in a textbook figure. Columns run from x = 0 to x = a. `nx` = columns - 1 and `ny` = rows - 1. Require 3 to 41 rows and columns. Explain this in the field help, because `fd_approximations` orders its rows the other way.

**Corners:** the five-point formula never uses them. If two edge functions disagree at a corner, show their average and do not warn.

### 4.3 Algorithm

- **Sweep order:** top row to bottom row, left to right within a row. This matches the textbook numbering u1, u2, ... and determines the intermediate Gauss-Seidel values.
- **Jacobi** uses only old values. **Gauss-Seidel** uses new values as soon as they exist. **SOR:** `u_new = (1 - omega)*u_old + omega*u_GS`.
- **Optimal omega:** `rho = (cos(pi/nx) + beta*cos(pi/ny)) / (1 + beta)`, then `omega = 2 / (1 + sqrt(1 - rho^2))`.
- **Stopping test:** maximum absolute change over the interior nodes in one sweep `< tolerance`.
- **Direct:** assemble the system with `scipy.sparse` and solve it with `scipy.sparse.linalg.spsolve`. In the other modes, also run the direct solve once and report the largest difference from the iterative answer.

### 4.4 Output

- **`result`**, in this order: with at most 16 interior nodes, `u1`, `u2`, ... in sweep order; otherwise `u_centre`, the interior node nearest the centre. Then `iterations` (iterative modes), `h`, `k`, `omega` (SOR), `max_difference_from_direct` (iterative modes), and `max_error` if `exact` is given.
- **Steps:** mesh sizes and beta; the difference formula; the first sweep with numbers substituted for at most 9 nodes; the final values.
- **Tables:** node list (name, x, y, u, plus exact and error if available); iteration history (sweep, u1 to u6 at most, maximum change), first 20 and last 5 sweeps; the full solution grid with the **top row first** when `nx, ny <= 12`; the step study if requested.
- **Plot:** heatmap of u with `x` and `y` coordinates, y increasing upwards.
- **Step study:** direct solves on (nx, ny), (2nx, 2ny), (4nx, 4ny), skipping grids with more than 80 intervals. Observed order = `log2(error_coarse / error_fine)` in the maximum norm. If an error is at round-off level, print `round-off` instead of an order.

### 4.5 Reference values (independently verified)

**L1.** Unit square, `nx = ny = 4`, top = 100, other sides 0. Exact discrete solution, top row first:

```
42.857143  52.678571  42.857143
18.75      25         18.75
 7.142857   9.821429   7.142857
```

Gauss-Seidel from zero. After sweep 1:

```
25        31.25      32.8125
 6.25      9.375     10.546875
 1.5625    2.734375   3.320312
```

After sweep 2:

```
34.375     44.140625  38.671875
11.328125  17.1875    14.794922
 3.515625   6.005859   5.200195
```

Sweeps to reach a tolerance of 1e-6 from zero: Jacobi 48, Gauss-Seidel 25, SOR 13 (optimal omega = 1.171573).

**L2.** `u = x^2 - y^2` on `a = 2, b = 1, nx = 5, ny = 4`, with boundary data taken from u. The direct solution matches u to about 1e-15. This catches mistakes when `h != k`.

**L3.** Unit square, top = `sin(pi*x)`, other sides 0, exact `sin(pi*x)*sinh(pi*y)/sinh(pi)`. Maximum errors for n = 4, 8, 16: 0.0165654, 0.00432250, 0.00110884. Observed orders: 1.938, 1.963. Centre value for n = 4: 0.213388.

**P1.** Square of side 3, `nx = ny = 3`, zero boundary, `f = -10*(x^2 + y^2 + 10)`. Top row first: `75, 82.5` then `67.5, 75`. The first Gauss-Seidel sweep gives `37.5, 54.375` then `39.375, 60.9375`; it takes 15 sweeps at 1e-6.

**P2.** Unit square, zero boundary, `f = -2*pi^2*sin(pi*x)*sin(pi*y)`, exact `sin(pi*x)*sin(pi*y)`. Maximum errors for n = 4, 8, 16: 0.0530293, 0.0129507, 0.00321896. Orders: 2.034, 2.008.

**P3.** `f = 4`, exact `x^2 + y^2`, `a = 2, b = 1, nx = 4, ny = 5`. The direct solution is exact to round-off.

Use L1, L3 and one grid-mode problem as `laplace` examples, and P1 and P2 as `poisson` examples.

---

## 5. `heat_bendre_schmidt` and `heat_crank_nicolson`

### 5.1 Problem and schemes

`u_t = alpha * u_xx` for `0 < x < L`; `h = L/nx`; **`r = alpha*k/h^2` in both methods**. (Some books define Crank-Nicolson's r with an extra 1/2. Do not.)

Bender-Schmidt:

```
u[i,j+1] = r*u[i-1,j] + (1 - 2r)*u[i,j] + r*u[i+1,j]
```

Crank-Nicolson, a tridiagonal system at every level:

```
-(r/2)*u[i-1,j+1] + (1 + r)*u[i,j+1] - (r/2)*u[i+1,j+1]
    = (r/2)*u[i-1,j] + (1 - r)*u[i,j] + (r/2)*u[i+1,j]
```

Move the known boundary values at level j+1 to the right-hand side. Solve with the Thomas algorithm: reuse `thomas(lower, diag, upper, rhs)` from `app/solvers/ch3_interpolation/_spline.py`. It returns `(solution, c_prime, d_prime)`. The matrix is strictly diagonally dominant, so no pivoting is needed.

**Data at t = 0:** use the initial function at every node, ends included. Use the boundary functions for t > 0. If they disagree at (0, 0) or (L, 0) by more than 1e-9, warn.

### 5.2 Inputs

| Key | Type | Default | Notes |
|---|---|---|---|
| `alpha` | number | `0.5` | > 0. Help text: "u_xx = 2 u_t means alpha = 1/2" |
| `length` | number | `4` | > 0 |
| `nx` | integer, 2 to 50 | `4` | Number of space intervals |
| `step_mode` | select: `k`, `r` | `k` | Give the time step, or give r |
| `k` | number | `1` | > 0; used in mode `k` |
| `r` | number | `0.5` | > 0; used in mode `r`, with `k = r*h^2/alpha` |
| `steps` | integer, 1 to 500 | `5` | Number of time steps |
| `initial` | function of `x` | `x*(4-x)` | u(x, 0) |
| `left`, `right` | function of `t` | `0` | u(0, t) and u(L, t) |
| `exact` | function of `x, t` | blank | Optional |
| `step_study` | boolean | `false` | Needs `exact`; otherwise warn and skip |
| `decimal_precision` | `precision_field()` | | |

### 5.3 Stability rules

- **Bender-Schmidt** is stable for `r <= 1/2`. Allow a relative tolerance of 1e-12 so that r = 0.5 computed in floating point counts as stable. When `r > 1/2`, still compute, and warn with the largest stable time step `h^2/(2*alpha)`.
- The status is `DIVERGED` when `r > 1/2` **and** the largest |u| exceeds the largest |value| in the initial and boundary data by more than a relative 1e-9 (the maximum principle is violated), or when a level is not finite. An unstable r does not always blow up within the requested steps. In that case, keep `CONVERGED` together with the warning.
- **Crank-Nicolson** is unconditionally stable, so it never gets `DIVERGED` for a large r. For `r > 1`, warn that it may oscillate when the data are not smooth.

### 5.4 Output

- **`result`**, in this order: `u_mid_final` (node `nx // 2`), `x_mid`, `t_final`, `r`, `stable`, `h`, `k`, `steps`, `max_abs_final`, and `max_error_final` if `exact` is given.
- **Steps:** h, k and r with the stability verdict; the update formula with r substituted; the first time level worked node by node (at most 9 nodes); the final level. For Crank-Nicolson, show the tridiagonal system of the first step in matrix form when it has at most 6 unknowns, then its solution.
- **Tables:** the solution, with one row per time level (columns j, t, then u at each x; when `nx > 12`, use 13 evenly spaced nodes and say so in the title); final-level comparison with the exact solution, if given; the Thomas coefficients of the first step (Crank-Nicolson only); the step study if requested.
- **Plot:** u against x as lines for at most 6 evenly spaced levels including the first and last, named `t = ...`. If `exact` is given, add the exact final profile as a dashed line.
- **Step study**, all runs ending at the same final time: Bender-Schmidt uses `(h/2, k/4)` per refinement (constant r); Crank-Nicolson uses `(h/2, k/2)`. Three runs, maximum norm at the final time.

### 5.5 Reference values (independently verified)

**H1, Bender-Schmidt.** The defaults above (`alpha = 1/2, h = 1, k = 1, r = 1/2`, initial `x*(4-x)`), levels 0 to 5:

```
0  3     4     3     0
0  2     3     2     0
0  1.5   2     1.5   0
0  1     1.5   1     0
0  0.75  1     0.75  0
0  0.5   0.75  0.5   0
```

**H2, Crank-Nicolson, same problem.** r = 0.5, levels 1 to 3, interior nodes:

```
2.176471  3.058824  2.176471
1.615917  2.283737  1.615917
1.202727  1.700794  1.202727
```

With r = 1 (k = 2), levels 1 and 2: `1.571429  2.285714  1.571429` and `0.877551  1.22449  0.877551`.

**H3, closed form of the scheme itself.** With `alpha = 1, L = 1`, initial `sin(pi*x)`, zero boundaries and `s = sin^2(pi*h/2)`, the numerical solution is exactly `g^j * sin(pi*x_i)`, where

- Bender-Schmidt: `g = 1 - 4*r*s`
- Crank-Nicolson: `g = (1 - 2*r*s) / (1 + 2*r*s)`

For nx = 10, r = 0.4, 10 steps, at x = 0.5: Bender-Schmidt 0.6707092689, Crank-Nicolson 0.6759758661, true solution 0.6738254512. Test this identity to 1e-12 for several values of r.

**H4, order.** Same problem, final time 0.1, starting from nx = 10. Bender-Schmidt with r = 0.4: errors 0.00429414, 0.00106251, 0.000264950, orders 2.015 and 2.004. Crank-Nicolson with r = 1 on the first grid: errors 0.00273374, 0.000682141, 0.000170454, orders 2.003 and 2.001.

**H5, instability.** `alpha = 1, L = 1, nx = 10`, initial `Min(x, 1-x)`, r = 0.6. Bender-Schmidt's maximum |u| is 0.4210 at level 10, 3.763 at level 20 and about 4.59e5 at level 60: expect `DIVERGED` with 60 steps, and `CONVERGED` plus a warning with 10 steps. Crank-Nicolson with r = 5 decays: 0.2396 at level 1 and 0.000272 at level 20.

Use H1 (or H2), H3 with its exact solution `exp(-pi^2*t)*sin(pi*x)`, and for Bender-Schmidt also H5 as examples.

---

## 6. `wave`

### 6.1 Problem and scheme

`u_tt = c^2 * u_xx` for `0 < x < L`, `u(x, 0) = f(x)`, `u_t(x, 0) = g(x)`; `lambda = c*k/h`.

```
First level:  u[i,1]   = (1 - lambda^2)*f[i] + (lambda^2/2)*(f[i-1] + f[i+1]) + k*g[i]
Then:         u[i,j+1] = 2*(1 - lambda^2)*u[i,j] + lambda^2*(u[i-1,j] + u[i+1,j]) - u[i,j-1]
```

Use this first-level formula. The simpler `u[i,1] = f[i] + k*g[i]` is only first-order accurate and gives wrong exam answers.

Treat the data at t = 0 and boundary mismatches as in section 5.1.

### 6.2 Inputs

`c` (number, default `2`, > 0); `length` (`4`); `nx` (`4`, 2 to 50); `step_mode` (select `k` or `lambda`); `k` (`0.5`); `courant` (number, default `1`, > 0, used in mode `lambda` with `k = courant*h/c`); `steps` (`8`, 1 to 500); `initial` = f(x) (`x*(4-x)`); `velocity` = g(x) (`0`); `left`, `right` as functions of `t` (`0`); `exact` as a function of `x, t` (optional); `step_study` (boolean); `precision_field()`.

### 6.3 Stability rules

- Stable for `lambda <= 1`, with the same 1e-12 relative tolerance as above. When `lambda > 1`, still compute, and warn with the largest stable step `h/c`.
- The status is `DIVERGED` when `lambda > 1` **and** the largest |u| exceeds `10*(max|f| + t_final*max|g| + max|boundary|)`, or when a level is not finite. Skip the magnitude test if that bound is 0.
- For `lambda = 1`, note in the working that the scheme is exact at the nodes when g = 0 and the boundary values are 0.

### 6.4 Output

As in section 5.4, with `lambda` in place of `r`. Work the special first level and one general level in the steps. The step study uses `(h/2, k/2)` at a constant lambda.

### 6.5 Reference values (independently verified)

**W1.** Defaults (`c = 2, L = 4, h = 1, k = 0.5, lambda = 1`), levels 0 to 8:

```
0   3   4   3  0
0   2   3   2  0
0   0   0   0  0
0  -2  -3  -2  0
0  -3  -4  -3  0
0  -2  -3  -2  0
0   0   0   0  0
0   2   3   2  0
0   3   4   3  0
```

**W2, closed form of the scheme itself.** `c = 1, L = 1`, `f = sin(pi*x)`, `g = 0`: the numerical solution is exactly `cos(j*theta) * sin(pi*x_i)`, with `sin(theta/2) = lambda * sin(pi*h/2)`. For nx = 10, lambda = 0.8, 10 steps, x = 0.5: -0.8068114299; the true value is -0.8090169944. Test to 1e-12.

**W3, order with g != 0.** `c = 1, L = 1`, `f = 0`, `g = pi*sin(pi*x)`, exact `sin(pi*x)*sin(pi*t)`, lambda = 0.5, final time 0.5. Maximum errors for nx = 10, 20, 40: 0.00719810, 0.00179925, 0.000449793. Orders: 2.000, 2.000. A first-order starting formula fails this test.

**W4, instability.** `c = 1, L = 1, nx = 10`, `f = Min(x, 1-x)`, lambda = 1.2. The maximum |u| is 2.415 at level 5 and 837.9 at level 10: expect `DIVERGED` with 10 steps.

Use W1, W2 (exact `sin(pi*x)*cos(pi*t)`), W3 and W4 as examples.

---

## 7. Tests to write for each method

Call the API through the `client` fixture, as in `test_ch6_pde.py`. Copy its autouse fixture that disables the rate limiter; otherwise a file with more than 60 requests to one method fails with HTTP 429.

1. **Every reference value** in this document, to at least 6 significant digits.
2. **Closed-form identities** (H3, W2) to 1e-12, and exact polynomials (L2, P3) to 1e-12, including `h != k`.
3. **Measured orders** close to 2, taken from the step study output.
4. **Status rules:** stable, unstable with blow-up, unstable without blow-up, and `max_iter` with a small iteration limit.
5. **Invalid input returns 400:** zero length, zero alpha or c, omega of 0 or 2, a 2x2 boundary grid, a wrong variable name, and a formula undefined at a node (`log(x)` at x = 0).
6. **Every example** in the metadata has the intended status, and both `/api/export/<id>?format=pdf` and `format=csv` return 200.
7. **Output format:** no dict inside `result`, no backslash in any table cell, and `decimal_precision` changes the tables.
8. **Largest allowed input** finishes within 5 seconds.

Compute expected values from the formulas or this document. Never paste your solver's own output in as the expected value. If your result differs from a reference value here, assume your code is wrong and look for the cause. If you become convinced the reference is wrong, stop and report it with a hand calculation. Do not loosen a tolerance to make a test pass.

## 8. Checks to run after each method

```bash
cd backend
.venv/bin/ruff check .
.venv/bin/mypy
.venv/bin/pytest -q
```

All must pass with no new warnings. Existing tests must keep passing, apart from the `test_stubs.py` edits described in section 2.

Then start the app (`uvicorn app.main:app --port 8000` in `backend`, `npm run dev` in `frontend`) and open `/methods/<id>`. Load every example and check the Answer, Steps, Table and Graph tabs: no raw JSON, no raw LaTeX, no console errors. If you cannot open a browser, say so in your report.

## 9. Git

- Work on a branch named `feat/ch6-<method>`, not on `main`.
- One commit per method, for example `feat(ch6): implement Laplace equation solver`.
- Commit only files you changed for this task. Do not push, merge or rewrite history unless the owner asks.

## 10. Out of scope

Do not add ADI, 3-D problems, irregular domains, Neumann or Robin boundaries, animations or new input types. Do not refactor other chapters. If you find a bug elsewhere, report it instead of fixing it.

## 11. Final report

Keep it short and factual:

- which methods are finished, and the exact test totals
- a table of reference value against your value for L1, P1, H1, H2 and W1
- anything you skipped, could not verify, or decided differently from this document, and why
- the `site.ts` sentence mentioned in section 2, if all five methods are done
