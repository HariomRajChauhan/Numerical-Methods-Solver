# Numerical Methods Solver

All-in-one web platform that solves numerical-methods problems for engineering
students (ENSH 252, IOE / Tribhuvan University): the final answer, exam-style
step-by-step working, iteration tables, an interactive graph, error/convergence
information, a downloadable PDF/CSV report, and the method's theory, pseudocode
and Python source.

The platform is **schema-driven and registry-based**: the frontend renders every
form, page and navigation entry from metadata the backend serves, and the backend
discovers solvers automatically. Adding a method means adding one solver file and
one test file — no router or UI changes.

## Highlights

- **Exam-style working** — each method emits LaTeX steps rendered with KaTeX.
- **Interactive graphs** — Plotly figures built by the solvers (curve + root marker, etc.).
- **Error & convergence** — absolute/relative error and order of convergence where applicable.
- **Reports** — download a formatted PDF (reportlab) or a CSV of the iteration table.
- **Safe expression parsing** — user formulas go through SymPy with a whitelist; no `eval`/`exec`.
  Pasted notation is normalised (`−`→`-`, `×`→`*`, `÷`→`/`, `π`→`pi`, `√(`→`sqrt(`, `x²`→`x^2`).
- **On-screen keypad** — a shared, tabbed keypad (numbers / operators / functions /
  variables / edit) inserts at the cursor, shows a live KaTeX preview and remembers
  its open state in `localStorage`; matrix and vector inputs get a compact numeric pad.
- **A focused workspace** — responsive chapter and method pages, light/dark/system
  themes, chapter progress, tabbed results (answer, steps, table, graph, theory,
  pseudocode, code) and a command palette on <kbd>⌘K</kbd> / <kbd>Ctrl-K</kbd> or
  <kbd>/</kbd> that searches every method.
- **Opens without internet** — after one visit, every page with its theory, formulas,
  pseudocode and flowchart opens offline. Solving still needs the API.
- **Accessibility checked** — keyboard navigation, visible focus, accessible names,
  focusable scroll regions and zero axe WCAG A/AA violations across desktop, mobile
  and both themes.
- **Robust by construction** — per-request timeout, iteration/matrix caps, rate limiting.
- **51 methods in the catalogue** — the whole syllabus is available, every method
  with theory and pseudocode.

## Stack

- **Frontend:** React 19 + Vite + TypeScript, Tailwind CSS, React Router, Zustand,
  Plotly.js, KaTeX, mathjs (input preview/validation only).
- **Backend:** Python 3.11+, FastAPI, Pydantic v2, NumPy, SciPy, SymPy, reportlab.
- **Tests:** pytest (backend, 1104 tests: 1103 passed, 1 skipped), Vitest + Testing Library (frontend, 47 tests).
- **Packaging:** Docker + docker-compose, `.env` configuration.

## Project structure

```
.
├── backend/
│   ├── app/
│   │   ├── api/            # FastAPI routers: health, methods, solve, export
│   │   ├── core/           # config, models, parser, registry, validation, errors, rate_limit
│   │   ├── reports/        # PDF (reportlab) and CSV report builders
│   │   ├── solvers/        # one folder per chapter; auto-discovered
│   │   │   ├── _common.py  # shared plotting/registration helpers (not a solver)
│   │   │   ├── ch1_nonlinear/{bisection.py, stubs.py}
│   │   │   └── ch2_linear/ … ch6_pde/
│   │   └── main.py         # app factory (lifespan loads all solvers)
│   ├── tests/              # pytest suite
│   ├── pyproject.toml      # deps + ruff/mypy/pytest config
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── api/client.ts   # the only module that knows the backend URL
│   │   ├── components/     # schema-driven form fields, solution sections, export buttons
│   │   ├── pages/          # Home, Chapter, MethodSolver, About, NotFound
│   │   ├── store/          # zustand stores (catalog, solver, theme)
│   │   ├── hooks/, utils/, types/
│   │   └── test/           # vitest suite
│   ├── vite.config.ts      # dev /api proxy + vendor chunking
│   ├── nginx.conf          # SPA fallback + /api proxy (production)
│   └── Dockerfile
├── docker-compose.yml
├── .env.example
└── README.md
```

## Quick start (local dev)

### 1. Backend

```bash
cd backend
python3.11 -m venv .venv && .venv/bin/pip install uv
UV_PROJECT_ENVIRONMENT=.venv .venv/bin/uv sync --frozen   # exact versions from backend/uv.lock
.venv/bin/uvicorn app.main:app --reload --port 8000
```

`backend/uv.lock` is committed and contains SHA-256 hashes for every resolved
artifact. `uv sync --frozen` installs exactly those versions (runtime **and**
dev groups); `--no-dev` installs the runtime closure only. The lockfile is the
single source for license audits: `bash backend/scripts/export-notices.sh`
builds a throwaway frozen venv, exports hashed runtime requirements and
regenerates `frontend/src/content/notices-backend.json`, including the lockfile
SHA-256. It does not touch the running `.venv` or the frontend build.

The older pip flow still works if you prefer it:

```bash
cd backend && source .venv/bin/activate
pip install -e .
pip install pytest pytest-cov httpx ruff mypy
uvicorn app.main:app --reload --port 8000
```

Interactive API docs: <http://localhost:8000/docs> · health: <http://localhost:8000/api/health>

### 2. Frontend

```bash
cd frontend
npm ci                 # exact versions from package-lock.json
npm run dev            # http://localhost:5173
```

The Vite dev server proxies `/api` to `http://localhost:8000`, so browser requests
are same-origin and **CORS never applies in local development**. `VITE_API_BASE_URL`
is therefore left empty (see `frontend/.env.example`).

### 3. Open the app

Visit <http://localhost:5173>, pick a chapter, then a method (e.g. Bisection).

## Quick start (Docker)

```bash
docker compose up --build
# frontend: http://localhost:5173   backend API: http://localhost:8000/api
```

The frontend container serves the built SPA through nginx, which also proxies
`/api/` to the backend service — again same-origin, no CORS.

## Production deployment (Cloudflare Workers + Render Free)

The production frontend is hosted on Cloudflare Workers and calls the Render
backend directly, so CORS applies (there is no nginx proxy in that path).

**Cloudflare Workers build variable**

```text
VITE_API_BASE_URL=https://numerical-methods-solver-api.onrender.com
```

Do **not** include `/api` or a trailing slash in this value. The API client adds
`/api/health`, producing the canonical endpoint:

```text
https://numerical-methods-solver-api.onrender.com/api/health
```

Vite embeds this variable at build time — rebuild and redeploy the Worker after
changing it.

**Render service settings**

- Health-check path: `/api/health` (not `/health`).
- Environment: `API_PREFIX=/api`.
- `CORS_ORIGINS` must include `https://nms.hariomchauhan.com.np` (the backend
  default now includes it; Render dashboard env vars override the default).
- The Docker image already health-checks `http://127.0.0.1:8000/api/health`, and
  Uvicorn listens on port `8000`.

**Render free-tier wake-up**

The API spins down after inactivity. On a fresh visit the frontend immediately
sends one shared `GET /api/health` request, retries transient network/502/503/504
responses with backoff for up to about 150 seconds, and shows a compact status
indicator in the header. The page shell, navigation and inputs stay usable while
the backend wakes. There is no permanent pinger, cron job or paid keep-alive;
Render Free cannot be kept awake for free.

Quick production checks:

```bash
curl -i https://numerical-methods-solver-api.onrender.com/api/health
# expected: HTTP 200 and {"status":"ok","service":"Numerical Methods Solver",...}

curl -i https://numerical-methods-solver-api.onrender.com/health
# expected: HTTP 404 — /health is intentionally not an alias; use /api/health
```

To test a cold start, wait for the Render service to spin down after inactivity,
open a fresh browser session at <https://nms.hariomchauhan.com.np/>, watch the
header indicator move through “Connecting…” / “Waking solver…” to “Connected”,
then run a solver without refreshing.

## Configuration

Copy `.env.example` to `.env` (root) and adjust. Backend settings use the
`Settings` class in `backend/app/core/config.py`:

| Variable | Default | Purpose |
| --- | --- | --- |
| `API_PREFIX` | `/api` | Prefix for every route. |
| `CORS_ORIGINS` | `localhost:5173,127.0.0.1:5173,localhost:3000,127.0.0.1:3000,https://nms.hariomchauhan.com.np` | Comma-separated allowed origins (only relevant if you bypass the proxy). |
| `RATE_LIMIT_PER_MINUTE` | `60` | Per-IP limit for `/solve` and `/export`. |
| `SOLVER_TIMEOUT_SECONDS` | `10` | Wall-clock budget per solve. |
| `MAX_ITERATIONS_LIMIT` | `10000` | Cap solvers must respect. |
| `MAX_MATRIX_SIZE` | `50` | Largest accepted matrix dimension. |

Frontend: `VITE_API_BASE_URL` (leave empty for same-origin; set a full URL only for
a remote backend). Production Cloudflare build:
`VITE_API_BASE_URL=https://numerical-methods-solver-api.onrender.com`.

## API reference

| Method & path | Purpose |
| --- | --- |
| `GET /api/health` | Liveness probe. |
| `GET /api/methods` | Chapter cards + all method metadata (drives all navigation and forms). |
| `GET /api/methods/{id}` | Full metadata for one method (schema, theory, formulas, pseudocode, examples). |
| `POST /api/solve/{id}` | Validate inputs, run the solver, return the unified contract. |
| `POST /api/export/{id}?format=pdf\|csv` | Re-run the solver and stream a downloadable report. |

Error responses are always JSON `{ "detail": ..., "code": ..., "hint": ... }` with
friendly messages. Notable codes: `invalid_input` (400), `expression_error` (400),
`method_not_found` (404), `method_unavailable` (409 for stubs), `timeout` (408),
`rate_limited` (429).

The distinction between a **400 error** and a **200 `failed`** response is
deliberate and applied consistently across every solver:

- **HTTP 400** is reserved for *malformed or invalid input*: an expression that
  cannot be parsed (`expression_error`), a non-bracketing interval, equal bounds
  (`a == b`) or equal starting guesses (`x0 == x1`), plus the schema checks run by
  `validate_inputs` (missing/invalid numbers, negative tolerance, …).
- **HTTP 200 with `status: "failed"`** is returned when the method *starts but
  breaks down for a mathematical reason*: `f'(x) = 0` (horizontal tangent or an
  identically zero derivative), `f(x0) = f(x1)` (a flat secant), or any division by
  zero. The response carries a `warnings` message explaining the breakdown, so the
  UI can display it like any other result instead of an error banner.

### The solver contract

Every solver returns the same `SolveResponse`:

```jsonc
{
  "method": "bisection",
  "status": "converged",          // converged | diverged | max_iter | failed
  "result": { "root": 1.3247, "iterations": 20 },
  "steps":  [ { "title": "Iteration 1", "latex": "c_1 = ...", "note": "..." } ],
  "tables": [ { "title": "Bisection iterations", "columns": ["Iteration", "..."], "rows": [[1, "..."]] } ],
  "plot":   { "traces": [ ... ], "layout": { ... } },
  "errors": { "absolute": 9.5e-7, "relative_percent": 7.2e-5, "order_of_convergence": 1.0 },
  "warnings": [],
  "pseudocode": "Bisection(f, a, b, ...)",
  "python_source": "def solve(inputs, limits): ..."
}
```

## How to add a new method

Adding a method is a two-file change (solver + test); the catalogue, chapter page,
sidebar, search, the auto-generated form, the method page and the export endpoint
all update themselves.

**1. Create the solver file** in its chapter folder, named after the method id
(`backend/app/solvers/<chapter>/<method_id>.py`). Chapter folders are
`ch1_nonlinear`, `ch2_linear`, `ch3_interpolation`, `ch4_diff_integration`,
`ch5_ode`, `ch6_pde`.

**2. Describe the method** with a `MethodMeta` and implement a pure `solve`.

```python
from typing import Any

from app.core.models import (
    Chapter, ErrorInfo, InputField, MethodExample, MethodMeta,
    SolveResponse, SolveStatus, SolverLimits, Step,
)
from app.core.parser import make_function, parse_expression
from app.core.registry import register

META = MethodMeta(
    id="fixed_point",
    chapter=Chapter.CH1_NONLINEAR,
    variables=["x"],  # optional; drives the keypad variable tab
    name="Fixed-Point Iteration",
    summary="Solve x = g(x) by repeated substitution.",
    theory="Iterate x(k+1) = g(x(k)); converges when |g'(x)| < 1 near the root.",
    pseudocode="FixedPoint(g, x0, tol, max_iter):\n    ...",
    input_schema=[
        InputField(key="function", label="Iteration function g(x)", type="function", variable="x"),
        InputField(key="x0", label="Initial guess x0", type="number", default=1.0),
        InputField(key="tolerance", label="Tolerance", type="tolerance",
                   default=1e-6, min=1e-15, max=1.0),
        InputField(key="max_iterations", label="Maximum iterations", type="max_iterations",
                   default=50, min=1, max=10_000),
    ],
    examples=[
        MethodExample(
            name="cos(x)",
            description="Fixed point of cosine near 0.7391.",
            inputs={"function": "cos(x)", "x0": 1.0, "tolerance": 1e-6, "max_iterations": 50},
        ),
    ],
)


@register(META)
def solve(inputs: dict[str, Any], limits: SolverLimits) -> SolveResponse:
    expression = parse_expression(inputs["function"], ("x",))
    g = make_function(expression, ("x",), strict=True)
    x = float(inputs["x0"])
    tolerance = float(inputs["tolerance"])
    max_iterations = min(int(inputs["max_iterations"]), limits.max_iterations)

    steps: list[Step] = []
    for k in range(1, max_iterations + 1):
        next_x = g(x)
        steps.append(Step(title=f"Iteration {k}",
                          latex=f"x_{{{k}}} = g(x_{{{k - 1}}}) = {next_x:.10g}"))
        if abs(next_x - x) < tolerance:
            return SolveResponse(
                method=META.id,
                status=SolveStatus.CONVERGED,
                result={"root": next_x, "iterations": k},
                steps=steps,
                errors=ErrorInfo(absolute=abs(next_x - x)),
            )
        x = next_x

    return SolveResponse(
        method=META.id,
        status=SolveStatus.MAX_ITER,
        result={"root": x, "iterations": max_iterations},
        steps=steps,
        warnings=["The tolerance was not reached within the iteration limit."],
    )
```

**3. If a coming-soon stub exists for that id, remove it.** Delete the matching
`register_coming_soon(...)` call from the chapter's `stubs.py`. Registering two
methods with the same id raises a `RegistrationError` at startup, so the app will
tell you if you forget.

**4. Add a test file** `backend/tests/test_<method_id>.py` covering the solver
directly and through the API (mirror `backend/tests/test_bisection.py`).

**5. Run the checks** (below). No frontend or router edits are needed — redeploying
the backend is enough for the method to appear everywhere.

### Input field types

Pick a `type` per field; the frontend renders the matching control and the backend
validates/coerces it (`app/core/validation.py`).

| `type` | Control | Delivered to `solve` as |
| --- | --- | --- |
| `function` | expression box (parsed early) | `str` (re-parse with `parse_expression`) |
| `number`, `tolerance` | number input | `float` |
| `integer`, `max_iterations`, `precision` | integer input | `int` |
| `boolean` | checkbox | `bool` |
| `text`, `select` | text input / dropdown (a `rows` value renders a textarea) | `str` |
| `vector` | comma/space list | `list[float]` |
| `data_points` | `x,y; x,y; …` | `list[[x, y]]` |
| `matrix` | editable grid | `list[list[float]]` |

Useful building blocks: `app/solvers/_common.py` (`sample_curve`, `line_trace`,
`marker_trace`), `app/core/parser.py` (`parse_expression`, `make_function`,
`expr_to_latex`), `app/core/errors.py` (`InvalidInputError`, `EvaluationError`),
and `app/core/utils.py` (`to_builtin`, `split_points`, `float_list`). Raise
`InvalidInputError`/`EvaluationError` for student-friendly messages; the API layer
converts them into 400 responses.

System methods (`ch1_nonlinear/nonlinear_system_*`) accept several equations per
`text` field separated by `;`, a newline **or a comma** (top-level commas only, so
calls such as `Max(x, y)` survive), and tolerate the unicode notation above. An
equation may be written either as an expression or as `left = right`.

### The expression keypad

Every `function`/`text` field shows a shared, schema-driven **keypad** (`frontend/src/components/fields/MathKeypad.tsx`).
It has no method-specific code: the **Variables** tab is fed from `MethodMeta.variables`
(falling back to each field's `variable`). The keypad remembers its open/hidden state
in `localStorage` (`nms.keypad.open`; numeric keypads use `nms.keypad.numeric.open`),
inserts at the caret (never overwriting the field), and every key updates the live
KaTeX preview. `matrix`/`vector` fields get a compact numeric keypad
(0-9, `.`, `-`, `/`); matrix cells are also navigable with the arrow keys (and `Tab`).

## Checks (quality gates)

Run all of these before considering a change done:

```bash
# Backend
cd backend
ruff check .
mypy
pytest

# Frontend
cd frontend
npm run lint
npm run typecheck
npm test
npm run build
```

## Documentation, notices and release gates

- Audit evidence lives in `docs/ownership-audit.md` and `docs/audit-evidence/`;
  upstream license texts live in `frontend/licenses/` and are copied verbatim
  into the generated notices. Unknown owner facts are tracked in
  `docs/owner-review.md` and are never presented as facts on public pages.
- The frontend path `/docs` is **reserved** for the planned in-app documentation
  hub. The FastAPI `/docs`, `/redoc` and `/openapi.json` pages must not be used
  as the public documentation: Phase F will add an environment flag (default
  off in production) that disables all three routes, so the backend does not
  pull Swagger UI / ReDoc assets from `cdn.jsdelivr.net`.
- `backend/uv.lock` and `frontend/package-lock.json` are committed. The frontend
  container uses `npm ci`; every license/notice check reads only committed files
  and installed `node_modules`, never the network.

## Roadmap / status

| Chapter | Methods | Status |
| --- | --- | --- |
| 1 · Non-linear Equations | errors_accuracy, Bisection, false_position, secant, Newton-Raphson, Fixed-Point Iteration, Method Comparison, nonlinear_system_direct, nonlinear_system_newton | Available |
| 2 · Linear Systems | gauss_jordan, gauss_elimination, matrix_inverse, doolittle, crout, jacobi, gauss_seidel, power_method | All available: Gauss-Jordan, Gauss elimination, matrix inversion, Doolittle, Crout, Jacobi, Gauss-Seidel & power method |
| 3 · Interpolation | finite_differences, newton_forward, newton_backward, stirling, bessel, newton_divided_difference, lagrange, least_squares, cubic_spline | All available: finite differences, Newton forward/backward, Stirling/Bessel, Newton divided-difference, Lagrange (compare view + Runge demo), least-squares curve fitting (linear, polynomial and linearisable exponential/power/reciprocal models with comparison and prediction) and cubic splines (natural/clamped, Thomas algorithm, derivative overlay) |
| 4 · Differentiation & Integration | numerical_differentiation, local_extrema, newton_cotes, trapezoidal, simpson_13, simpson_38, boole, weddle, romberg, gauss_legendre | All available: numerical differentiation (forward/backward/central on equally spaced tables, or function stencils), local maxima/minima (interpolating polynomial, dy/dp = 0, second-derivative classification), quadrature — trapezoidal, Simpson's 1/3 (n even), Simpson's 3/8 (n multiple of 3), Boole (n multiple of 4), Weddle (n multiple of 6) and the general n-point Newton-Cotes rule (panel size 1–8 with composite panels) — plus Romberg integration (Romberg extrapolation of trapezoidal estimates with an early-stop tolerance and triangular table) and Gauss-Legendre quadrature (1-, 2- and 3-point on single or composite panels with an optional 2-point / 3-point / Simpson's 1/3 comparison), all from a function or equally spaced table, with node/weight tables, exact Cotes numbers, exact value, error bound, an optional convergence study and a rule-comparison overlay |
| 5 · ODEs | taylor_series, euler, runge_kutta_2, runge_kutta_4, ode_system_rk, ode_second_order_rk, bvp_shooting, bvp_finite_difference | Taylor series, Euler, Runge-Kutta 2/4, systems of ODEs and second-order ODEs available: the Taylor method expands y(x+h) with SymPy total derivatives (order 2–6), Euler uses y_{n+1} = y_n + h·f(x_n, y_n), RK2 offers the Heun / midpoint / Ralston pairs (Butcher tableau shown) and RK4 the classic four-stage scheme — all with a step table (k1..k4 for the RK methods), error against an optional exact solution, exam-style per-step working, a step-size study with observed order, an instability warning for Euler, and an Euler-vs-RK2-vs-RK4 comparison with function-evaluation counts and a semilog error overlay. Systems of 2–4 first-order equations are solved simultaneously (declared independent/state variables, k-vector stage tables, per-variable plots, a 2-D phase portrait with direction arrows or a 3-D trajectory, exact-per-variable error columns and a max-norm comparison and step-size study); second-order ODEs are reduced to the first-order system y' = z, z' = f(x, y, z) and reuse the same engine (y(x), y'(x) and phase plots, exact y and y' from SymPy). Boundary-value problems can be solved by shooting (secant or Newton with sensitivity equations, including Neumann/Robin ends, resonance/blow-up reporting and a grid-refinement study) or centred finite differences (scaled tridiagonal system, one Thomas solve for linear problems, damped Newton with a tridiagonal Jacobian for nonlinear ones, optional y0(x), second-order ghost-point Neumann/Robin ends, zero-pivot fallback to a pivoted banded solve, condition-number/resonance warning with an amplitude-based failure policy, residual/norm/lambda tables that keep the full step at the roundoff floor, and a second-order grid study); a shared compare toggle overlays both methods with status, error and cost, while an opt-in SciPy reference is bounded by nodes, tolerance and wall-clock time |
| 6 · PDEs | pde_classification, fd_approximations, laplace, poisson, heat_bendre_schmidt, heat_crank_nicolson, wave | PDE classification (from coefficients or a typed equation, with a region scan for variable coefficients) and finite-difference approximations (function or tabulated grid, exact errors, observed order, PDE templates), the Laplace and Poisson equations on a rectangle (five-point formula with any h and k; Jacobi, Gauss-Seidel/Liebmann, SOR or direct solution; boundary functions or a boundary table; grid-refinement study), the 1-D heat equation by the explicit Bender-Schmidt and implicit Crank-Nicolson schemes (stability check, worked first level, Thomas algorithm, step-refinement study), and the 1-D wave equation (explicit scheme with initial velocity, Courant-number check); all available |

Coming-soon methods are fully navigable: their theory and pseudocode are already
readable, and the API returns `409 method_unavailable` if a solve is attempted.

## Design system

The full guide is `frontend/docs/design.md`.

- **Themes**: Light (default), Paper, Dark, plus System. Controlled by `:root[data-theme]`, persisted in `localStorage` (`nms-theme`).
- **Tokens**: Centralized in `frontend/src/design/tokens.css` (colors, spacing 4px scale, radii, borders, motion, type). Components use token CSS variables.
- **Typography**: Atkinson Hyperlegible Next for the interface, Atkinson Hyperlegible Mono for numbers and code, Andada Pro for headings and prose. All are self-hosted under the SIL Open Font License (texts in `frontend/licenses/`). No remote font host is contacted.
- **Adding a theme**: Add a `[data-theme="..."]` block in `tokens.css` with the semantic color set, update `ThemeMode` in `frontend/src/store/theme.ts`, and extend the theme toggle/cycle as needed.
