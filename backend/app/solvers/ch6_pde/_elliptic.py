"""Five-point finite-difference engine shared by the Laplace and Poisson solvers.

Solves ``u_xx + u_yy = f`` on the rectangle ``0 <= x <= a``, ``0 <= y <= b`` with
prescribed boundary values. Arrays are indexed ``u[j, i]`` with ``j = 0`` at the
bottom edge (y = 0). Interior nodes are *named* u1, u2, ... from the top row down
and left to right, which is also the sweep order, as in textbook working.
"""

from __future__ import annotations

import math
import time
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

import numpy as np
from scipy import sparse
from scipy.sparse.linalg import spsolve

from app.core.errors import InvalidInputError
from app.core.models import (
    DataTable,
    ErrorInfo,
    InputField,
    PlotPayload,
    SelectOption,
    SolveResponse,
    SolverLimits,
    SolveStatus,
    Step,
)
from app.core.parser import expr_to_latex, make_function, parse_expression
from app.solvers._common import (
    boolean_field,
    failed_response,
    format_num,
    max_iterations_field,
    precision_field,
    tolerance_field,
)
from app.solvers.ch6_pde._pde_common import table_num

MAX_INTERVALS = 40
_MAX_STUDY_INTERVALS = 80
_MAX_NAMED_NODES = 16
_MAX_WORKED_NODES = 9
_MAX_HISTORY_NODES = 6
_HISTORY_HEAD, _HISTORY_TAIL = 20, 5
_MAX_GRID_TABLE_INTERVALS = 12
_TIME_BUDGET_FRACTION = 0.4
# Beyond this, the sum of four neighbours could overflow.
_MAX_MAGNITUDE = 1e300

METHOD_LABELS = {
    "gauss_seidel": "Gauss-Seidel (Liebmann)",
    "jacobi": "Jacobi",
    "sor": "Successive over-relaxation (SOR)",
    "direct": "Direct solution of the linear system",
}

ScalarFunction = Callable[..., Any]


# ---------------------------------------------------------------------------
# Input schema
# ---------------------------------------------------------------------------


def _edge_field(key: str, label: str, variable: str, default: str) -> InputField:
    return InputField(
        key=key,
        label=label,
        type="function",
        variable=variable,
        required=False,
        default=default,
        help=f"A constant or a formula in {variable}. Used in functions mode. "
        f"Write a triangular profile with Min, e.g. Min({variable}, 1-{variable}).",
    )


def _size_field(key: str, label: str, default: float) -> InputField:
    return InputField(key=key, label=label, type="number", default=default, help="Must be positive.")


def _interval_field(key: str, label: str, default: int) -> InputField:
    return InputField(
        key=key,
        label=label,
        type="integer",
        default=default,
        min=2,
        max=MAX_INTERVALS,
        help="Taken from the table in grid mode.",
    )


def elliptic_fields(*, size: float, intervals: int, top: str) -> list[InputField]:
    """Inputs common to Laplace and Poisson, with the defaults that differ."""
    return [
        InputField(
            key="boundary_mode",
            label="Boundary values from",
            type="select",
            default="functions",
            options=[
                SelectOption(value="functions", label="Functions on the four edges"),
                SelectOption(value="grid", label="Table of values at the boundary nodes"),
            ],
        ),
        _size_field("a", "Width a (0 <= x <= a)", size),
        _size_field("b", "Height b (0 <= y <= b)", size),
        _interval_field("nx", "Intervals in x (nx)", intervals),
        _interval_field("ny", "Intervals in y (ny)", intervals),
        _edge_field("left", "Left edge u(0, y)", "y", "0"),
        _edge_field("right", "Right edge u(a, y)", "y", "0"),
        _edge_field("bottom", "Bottom edge u(x, 0)", "x", "0"),
        _edge_field("top", "Top edge u(x, b)", "x", top),
        InputField(
            key="boundary_grid",
            label="Boundary table",
            type="matrix",
            required=False,
            default=[
                [1000, 1000, 1000, 1000],
                [2000, 0, 0, 500],
                [2000, 0, 0, 0],
                [1000, 500, 0, 0],
            ],
            rows=4,
            cols=4,
            help="Used in grid mode. Drawn like the textbook figure: the FIRST row is the top "
            "edge (y = b), the last row is y = 0, and columns run from x = 0 to x = a. Only the "
            "outer ring is used; interior cells are ignored.",
        ),
        InputField(
            key="method",
            label="Solution method",
            type="select",
            default="gauss_seidel",
            options=[SelectOption(value=key, label=label) for key, label in METHOD_LABELS.items()],
        ),
        boolean_field(
            "optimal_omega", "Use the optimal relaxation factor", default=True, help="SOR only."
        ),
        InputField(
            key="omega",
            label="Relaxation factor omega",
            type="number",
            required=False,
            default=1.5,
            help="SOR only, when the optimal factor is switched off. Needs 0 < omega < 2.",
        ),
        InputField(
            key="initial_guess",
            label="Starting values",
            type="select",
            default="zero",
            options=[
                SelectOption(value="zero", label="Zero at every interior node"),
                SelectOption(value="average", label="Average of the boundary values"),
            ],
        ),
        tolerance_field(help="Stop when no node changes by this much or more in a sweep."),
        max_iterations_field(default=500),
        InputField(
            key="exact",
            label="Exact solution u(x, y) (optional)",
            type="function",
            variable="x, y",
            required=False,
            help="Adds exact values and errors.",
        ),
        boolean_field(
            "step_study",
            "Grid-refinement study",
            help="Halves h and k twice and measures the order. Needs an exact solution and "
            "functions mode.",
        ),
        precision_field(),
    ]


# ---------------------------------------------------------------------------
# Problem definition
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class Problem:
    """A discretised problem: mesh, boundary values and source values."""

    a: float
    b: float
    nx: int
    ny: int
    boundary: np.ndarray  # (ny+1, nx+1), interior entries are 0
    source: np.ndarray  # f at the interior nodes, (ny-1, nx-1)

    @property
    def h(self) -> float:
        return self.a / self.nx

    @property
    def k(self) -> float:
        return self.b / self.ny

    @property
    def beta(self) -> float:
        ratio = (self.h / self.k) ** 2
        return 1.0 if math.isclose(ratio, 1.0, rel_tol=1e-12) else ratio

    def x(self, i: int) -> float:
        return i * self.a / self.nx

    def y(self, j: int) -> float:
        return j * self.b / self.ny

    def nodes(self) -> list[tuple[int, int]]:
        """Interior ``(i, j)`` in naming and sweep order: top row first."""
        return [(i, j) for j in range(self.ny - 1, 0, -1) for i in range(1, self.nx)]

    def boundary_values(self) -> np.ndarray:
        """Boundary values the scheme uses, i.e. without the four corners."""
        u = self.boundary
        return np.concatenate([u[0, 1:-1], u[-1, 1:-1], u[1:-1, 0], u[1:-1, -1]])


@dataclass(frozen=True)
class EdgeData:
    """Boundary and source given as formulas, so any mesh can be built from them."""

    a: float
    b: float
    left: ScalarFunction
    right: ScalarFunction
    bottom: ScalarFunction
    top: ScalarFunction
    source: ScalarFunction | None

    def on_mesh(self, nx: int, ny: int) -> Problem:
        xs = [i * self.a / nx for i in range(nx + 1)]
        ys = [j * self.b / ny for j in range(ny + 1)]
        left, right = ([float(edge(y)) for y in ys] for edge in (self.left, self.right))
        bottom, top = ([float(edge(x)) for x in xs] for edge in (self.bottom, self.top))
        u = np.zeros((ny + 1, nx + 1))
        u[:, 0], u[:, -1] = left, right
        u[0, 1:-1], u[-1, 1:-1] = bottom[1:-1], top[1:-1]
        # Corners are never used by the scheme; show the mean of the two edges.
        u[0, 0], u[0, -1] = (left[0] + bottom[0]) / 2, (right[0] + bottom[-1]) / 2
        u[-1, 0], u[-1, -1] = (left[-1] + top[0]) / 2, (right[-1] + top[-1]) / 2
        return Problem(self.a, self.b, nx, ny, u, _source_values(self.source, xs, ys))


def _on_nodes(function: ScalarFunction, xs: list[float], ys: list[float]) -> np.ndarray:
    """Values of ``function(x, y)`` as an array ``[j, i]`` (constants are broadcast)."""
    x, y = np.meshgrid(xs, ys)
    return np.array(np.broadcast_to(function(x, y), x.shape), dtype=float)


def _source_values(source: ScalarFunction | None, xs: list[float], ys: list[float]) -> np.ndarray:
    if source is None:
        return np.zeros((len(ys) - 2, len(xs) - 2))
    return _on_nodes(source, xs[1:-1], ys[1:-1])


def _function(text: str, *variables: str) -> ScalarFunction:
    return make_function(parse_expression(text, variables), variables)


def _problem_from_table(
    table: list[list[float]], a: float, b: float, source: ScalarFunction | None
) -> Problem:
    rows, columns = len(table), len(table[0])
    if not (3 <= rows <= MAX_INTERVALS + 1 and 3 <= columns <= MAX_INTERVALS + 1):
        raise InvalidInputError(
            f"The boundary table must have 3 to {MAX_INTERVALS + 1} rows and columns.",
            hint="A 4x4 table describes a mesh with 2x2 interior nodes.",
        )
    u = np.array(table[::-1], dtype=float)  # first table row is the top edge
    u[1:-1, 1:-1] = 0.0
    nx, ny = columns - 1, rows - 1
    xs = [i * a / nx for i in range(nx + 1)]
    ys = [j * b / ny for j in range(ny + 1)]
    return Problem(a, b, nx, ny, u, _source_values(source, xs, ys))


def _read_problem(
    inputs: dict[str, Any], source: ScalarFunction | None
) -> tuple[Problem, EdgeData | None]:
    a, b = float(inputs["a"]), float(inputs["b"])
    if a <= 0 or b <= 0:
        raise InvalidInputError("The width a and the height b must be positive.")
    if inputs["boundary_mode"] == "grid":
        table = inputs["boundary_grid"]
        nx, ny = len(table[0]) - 1, len(table) - 1
    else:
        nx, ny = int(inputs["nx"]), int(inputs["ny"])
    if not 1e-6 <= (a / max(nx, 1)) / (b / max(ny, 1)) <= 1e6:
        raise InvalidInputError(
            "The mesh sizes h and k differ too much.", hint="Choose a, b, nx and ny so h is near k."
        )
    if inputs["boundary_mode"] == "grid":
        return _problem_from_table(table, a, b, source), None
    edges = EdgeData(
        a,
        b,
        left=_function(inputs["left"], "y"),
        right=_function(inputs["right"], "y"),
        bottom=_function(inputs["bottom"], "x"),
        top=_function(inputs["top"], "x"),
        source=source,
    )
    return edges.on_mesh(nx, ny), edges


# ---------------------------------------------------------------------------
# Numerical methods
# ---------------------------------------------------------------------------


def solve_direct(problem: Problem) -> np.ndarray:
    """Solve the five-point equations as one sparse linear system.

    Boundary values near the floating-point limit overflow to a non-finite
    solution, which the caller must check for.
    """
    m, n = problem.nx - 1, problem.ny - 1
    beta, u = problem.beta, problem.boundary

    def second_difference(size: int) -> Any:
        off = np.ones(size - 1)
        return sparse.diags_array([off, np.full(size, -2.0), off], offsets=[-1, 0, 1])

    matrix = sparse.kron(sparse.eye_array(n), second_difference(m)) + beta * sparse.kron(
        second_difference(n), sparse.eye_array(m)
    )
    solution = u.copy()
    with np.errstate(over="ignore", invalid="ignore"):
        rhs = problem.h**2 * problem.source
        rhs[:, 0] -= u[1:-1, 0]
        rhs[:, -1] -= u[1:-1, -1]
        rhs[0, :] -= beta * u[0, 1:-1]
        rhs[-1, :] -= beta * u[-1, 1:-1]
        solution[1:-1, 1:-1] = spsolve(sparse.csc_array(matrix), rhs.ravel()).reshape(n, m)
    return solution


def optimal_omega(problem: Problem) -> float:
    """The SOR factor that minimises the spectral radius for the five-point scheme."""
    beta = problem.beta
    rho = (math.cos(math.pi / problem.nx) + beta * math.cos(math.pi / problem.ny)) / (1 + beta)
    return 2 / (1 + math.sqrt(1 - rho**2))


def _jacobi_sweep(problem: Problem, u: np.ndarray) -> np.ndarray:
    new = u.copy()
    neighbours = u[1:-1, 2:] + u[1:-1, :-2] + problem.beta * (u[2:, 1:-1] + u[:-2, 1:-1])
    new[1:-1, 1:-1] = (neighbours - problem.h**2 * problem.source) / (2 * (1 + problem.beta))
    return new


def _relaxation_sweep(problem: Problem, u: np.ndarray, omega: float) -> np.ndarray:
    """One Gauss-Seidel (omega = 1) or SOR sweep, top row first, left to right."""
    beta, nx = problem.beta, problem.nx
    denominator, keep = 2 * (1 + beta), 1 - omega
    values = u.tolist()  # plain floats: much faster than indexing an array
    source = (problem.h**2 * problem.source).tolist()
    for j in range(problem.ny - 1, 0, -1):
        row, above, below, f = values[j], values[j + 1], values[j - 1], source[j - 1]
        west = row[0]
        for i in range(1, nx):
            average = (row[i + 1] + west + beta * (above[i] + below[i]) - f[i - 1]) / denominator
            row[i] = west = keep * row[i] + omega * average
    return np.array(values)


@dataclass
class Iteration:
    """Outcome of an iterative solve, keeping only the sweeps that are shown."""

    start: np.ndarray
    u: np.ndarray
    first: np.ndarray
    sweeps: int = 0
    converged: bool = False
    out_of_time: bool = False
    head: list[tuple[int, list[float], float]] = field(default_factory=list)
    tail: deque[tuple[int, list[float], float]] = field(
        default_factory=lambda: deque(maxlen=_HISTORY_TAIL)
    )


def iterate(
    problem: Problem,
    method: str,
    omega: float,
    *,
    average_start: bool,
    tolerance: float,
    max_iterations: int,
    deadline: float,
) -> Iteration:
    """Sweep until the largest change at any interior node is below ``tolerance``.

    ``deadline`` is a ``time.monotonic()`` value after which no new sweep starts.
    """
    u = problem.boundary.copy()
    if average_start:
        u[1:-1, 1:-1] = problem.boundary_values().mean()
    run = Iteration(start=u, u=u, first=u)
    shown = problem.nodes()[:_MAX_HISTORY_NODES]
    for sweep in range(1, max_iterations + 1):
        new = (
            _jacobi_sweep(problem, u)
            if method == "jacobi"
            else _relaxation_sweep(problem, u, omega)
        )
        change = float(np.abs(new - u).max())
        u = new
        if sweep == 1:
            run.first = u
        entry = (sweep, [float(u[j, i]) for i, j in shown], change)
        if sweep <= _HISTORY_HEAD:
            run.head.append(entry)
        else:
            run.tail.append(entry)
        run.u, run.sweeps = u, sweep
        if change < tolerance:
            run.converged = True
            break
        if time.monotonic() > deadline:
            run.out_of_time = True
            break
    return run


# ---------------------------------------------------------------------------
# Working (LaTeX steps)
# ---------------------------------------------------------------------------


def _signed(value: float, decimals: int) -> str:
    text = format_num(value, decimals)
    return rf"\left({text}\right)" if value < 0 else text


def _formula_latex(beta: float, decimals: int, *, has_source: bool) -> str:
    source = " - h^2 f_{i,j}" if has_source else ""
    if beta == 1.0:
        return (
            r"u_{i,j} = \frac{u_{i+1,j} + u_{i-1,j} + u_{i,j+1} + u_{i,j-1}" + source + "}{4}"
        )
    return (
        r"u_{i,j} = \frac{u_{i+1,j} + u_{i-1,j} + \beta\left(u_{i,j+1} + u_{i,j-1}\right)"
        + source
        + r"}{2(1+\beta)}, \quad 2(1+\beta) = "
        + format_num(2 * (1 + beta), decimals)
    )


def _setup_steps(
    problem: Problem, method: str, omega: float, decimals: int, source_latex: str | None
) -> list[Step]:
    beta = problem.beta
    mesh = (
        rf"h = \frac{{a}}{{n_x}} = \frac{{{problem.a:g}}}{{{problem.nx}}} = "
        rf"{format_num(problem.h, decimals)}, \quad "
        rf"k = \frac{{b}}{{n_y}} = \frac{{{problem.b:g}}}{{{problem.ny}}} = "
        rf"{format_num(problem.k, decimals)}"
    )
    count = (problem.nx - 1) * (problem.ny - 1)
    steps = [
        Step(
            title="Mesh",
            latex=mesh,
            note=f"{count} interior node{'s' if count > 1 else ''}, named u1, u2, ... from the "
            "top row down, left to right.",
        ),
        Step(
            title="Mesh ratio",
            latex=rf"\beta = \left(\frac{{h}}{{k}}\right)^2 = {format_num(beta, decimals)}",
        ),
        Step(
            title="Five-point difference formula",
            latex=_formula_latex(beta, decimals, has_source=source_latex is not None),
            note="Obtained by replacing u_xx and u_yy with central differences.",
        ),
    ]
    if source_latex is not None:
        steps.append(Step(title="Source term", latex=f"f(x, y) = {source_latex}"))
    if method == "sor":
        steps.append(
            Step(
                title="Over-relaxation",
                latex=r"u^{new} = (1 - \omega)\,u^{old} + \omega\,u^{GS}, \quad \omega = "
                + format_num(omega, decimals),
                note="u^GS is the value the five-point formula gives.",
            )
        )
    return steps


def _node_title(problem: Problem, index: int, i: int, j: int) -> str:
    return f"u{index} at ({problem.x(i):g}, {problem.y(j):g})"


def _first_sweep_steps(
    problem: Problem, run: Iteration, method: str, omega: float, decimals: int, has_source: bool
) -> list[Step]:
    """Work the first sweep with numbers, using the values each update really saw."""
    old, new = run.start, run.first
    # Gauss-Seidel and SOR have already updated the node to the left and above.
    fresh = old if method == "jacobi" else new
    beta = problem.beta
    order = "Order of the terms: right, left, above, below"
    order += ", then h^2 f at the node." if has_source else "."
    steps = []
    for index, (i, j) in enumerate(problem.nodes()[:_MAX_WORKED_NODES], start=1):
        east, west = float(old[j, i + 1]), float(fresh[j, i - 1])
        north, south = float(fresh[j + 1, i]), float(old[j - 1, i])
        e, w, n, s = (_signed(value, decimals) for value in (east, west, north, south))
        source = problem.h**2 * float(problem.source[j - 1, i - 1])
        source_text = f" - {_signed(source, decimals)}" if has_source else ""
        if beta == 1.0:
            fraction = rf"\frac{{{e} + {w} + {n} + {s}{source_text}}}{{4}}"
        else:
            fraction = (
                rf"\frac{{{e} + {w} + {format_num(beta, decimals)}\left({n} + {s}\right)"
                rf"{source_text}}}{{{format_num(2 * (1 + beta), decimals)}}}"
            )
        if method == "sor":
            fraction = (
                rf"(1 - {format_num(omega, decimals)}) \times {_signed(float(old[j, i]), decimals)}"
                rf" + {format_num(omega, decimals)} \times {fraction}"
            )
        steps.append(
            Step(
                title=f"Sweep 1: {_node_title(problem, index, i, j)}",
                latex=f"u_{{{index}}} = {fraction} = {format_num(float(new[j, i]), decimals)}",
                note=order if index == 1 else "",
            )
        )
    return steps


def _equation_steps(problem: Problem, decimals: int) -> list[Step]:
    """The linear equation at each node, for the direct method."""
    beta, nodes = problem.beta, problem.nodes()
    names = {node: index for index, node in enumerate(nodes, start=1)}
    steps = []
    for index, (i, j) in enumerate(nodes[:_MAX_WORKED_NODES], start=1):
        known = -problem.h**2 * float(problem.source[j - 1, i - 1])
        terms = [f"{format_num(2 * (1 + beta), decimals)}\\,u_{{{index}}}"]
        for node, weight in (
            ((i + 1, j), 1.0),
            ((i - 1, j), 1.0),
            ((i, j + 1), beta),
            ((i, j - 1), beta),
        ):
            if node in names:
                factor = "" if weight == 1.0 else f"{format_num(weight, decimals)}\\,"
                terms.append(f"{factor}u_{{{names[node]}}}")
            else:
                known += weight * float(problem.boundary[node[1], node[0]])
        steps.append(
            Step(
                title=f"Equation for {_node_title(problem, index, i, j)}",
                latex=f"{' - '.join(terms)} = {format_num(known, decimals)}",
                note="Known boundary values are moved to the right-hand side." if index == 1 else "",
            )
        )
    return steps


# ---------------------------------------------------------------------------
# Tables and plot
# ---------------------------------------------------------------------------


def _node_table(
    problem: Problem, u: np.ndarray, exact: np.ndarray | None, decimals: int
) -> DataTable:
    columns = ["Node", "x", "y", "u"]
    if exact is not None:
        columns += ["Exact", "Error"]
    rows: list[list[Any]] = []
    for index, (i, j) in enumerate(problem.nodes(), start=1):
        value = float(u[j, i])
        numbers = [problem.x(i), problem.y(j), value]
        if exact is not None:
            true = float(exact[j - 1, i - 1])
            numbers += [true, abs(value - true)]
        rows.append([f"u{index}", *(table_num(number, decimals) for number in numbers)])
    return DataTable(title="Solution at the interior nodes", columns=columns, rows=rows)


def _history_table(problem: Problem, run: Iteration, decimals: int) -> DataTable:
    count = min(_MAX_HISTORY_NODES, len(problem.nodes()))
    entries = [*run.head, *run.tail]
    title = "Iteration history"
    if len(entries) < run.sweeps:
        title += f" (first {_HISTORY_HEAD} and last {_HISTORY_TAIL} of {run.sweeps} sweeps)"
    return DataTable(
        title=title,
        columns=["Sweep", *(f"u{index}" for index in range(1, count + 1)), "Largest change"],
        rows=[
            [sweep, *(table_num(value, decimals) for value in values), table_num(change, decimals)]
            for sweep, values, change in entries
        ],
    )


def _grid_table(problem: Problem, u: np.ndarray, decimals: int) -> DataTable:
    return DataTable(
        title="Full grid, boundary included (top row is y = b)",
        columns=["y", *(f"x = {problem.x(i):g}" for i in range(problem.nx + 1))],
        rows=[
            [f"{problem.y(j):g}", *(table_num(float(value), decimals) for value in u[j])]
            for j in range(problem.ny, -1, -1)
        ],
    )


def _heatmap(problem: Problem, u: np.ndarray, title: str) -> PlotPayload:
    return PlotPayload(
        traces=[
            {
                "type": "heatmap",
                "name": "u(x, y)",
                "x": [problem.x(i) for i in range(problem.nx + 1)],
                "y": [problem.y(j) for j in range(problem.ny + 1)],
                "z": u.tolist(),
                "colorbar": {"title": {"text": "u"}},
                "hovertemplate": "x = %{x:.4g}<br>y = %{y:.4g}<br>u = %{z:.6g}<extra></extra>",
            }
        ],
        layout={
            "title": {"text": title},
            "xaxis": {"title": {"text": "x"}},
            "yaxis": {"title": {"text": "y"}},
        },
    )


# ---------------------------------------------------------------------------
# Accuracy
# ---------------------------------------------------------------------------


def _exact_values(exact: ScalarFunction, problem: Problem) -> np.ndarray:
    """Exact solution at the interior nodes."""
    xs = [problem.x(i) for i in range(1, problem.nx)]
    ys = [problem.y(j) for j in range(1, problem.ny)]
    return _on_nodes(exact, xs, ys)


def _refinement_study(
    edges: EdgeData, exact: ScalarFunction, nx: int, ny: int, decimals: int
) -> tuple[DataTable, float | None]:
    """Direct solves on up to three meshes; returns the table and the last observed order."""
    rows: list[list[Any]] = []
    previous: float | None = None
    order: float | None = None
    for factor in (1, 2, 4):
        if max(nx, ny) * factor > _MAX_STUDY_INTERVALS:
            break
        problem = edges.on_mesh(nx * factor, ny * factor)
        true = _exact_values(exact, problem)
        error = float(np.abs(solve_direct(problem)[1:-1, 1:-1] - true).max())
        observed = "-"
        if error <= 1e-12 * max(1e-300, float(np.abs(true).max())):
            observed, previous = "round-off", None
        else:
            if previous is not None:
                order = math.log2(previous / error)
                observed = f"{order:.3f}"
            previous = error
        rows.append(
            [
                f"{problem.nx} x {problem.ny}",
                table_num(problem.h, decimals),
                table_num(problem.k, decimals),
                table_num(error, decimals),
                observed,
            ]
        )
    title = "Grid-refinement study (direct solution)"
    if len(rows) < 3:
        title += f", limited to {_MAX_STUDY_INTERVALS} intervals"
    columns = ["Mesh", "h", "k", "Largest error", "Observed order"]
    return DataTable(title=title, columns=columns, rows=rows), order


# ---------------------------------------------------------------------------
# Solver entry point
# ---------------------------------------------------------------------------


def _choose_omega(problem: Problem, inputs: dict[str, Any]) -> float:
    """Relaxation factor of the chosen method (1 is plain Gauss-Seidel)."""
    if inputs["method"] != "sor":
        return 1.0
    if inputs["optimal_omega"]:
        return optimal_omega(problem)
    omega = float(inputs["omega"])
    if not 0 < omega < 2:
        raise InvalidInputError(
            "The relaxation factor omega must lie strictly between 0 and 2.",
            hint="SOR cannot converge outside this range.",
        )
    return omega


def _answer(problem: Problem, u: np.ndarray) -> dict[str, float]:
    """Headline values: every named node, or the centre of a large mesh."""
    nodes = problem.nodes()
    if len(nodes) <= _MAX_NAMED_NODES:
        return {f"u{index}": float(u[j, i]) for index, (i, j) in enumerate(nodes, start=1)}
    return {"u_centre": float(u[problem.ny // 2, problem.nx // 2])}


def _answer_step(problem: Problem, answer: dict[str, float], decimals: int, note: str) -> Step:
    if "u_centre" in answer:
        where = f"u({problem.x(problem.nx // 2):g}, {problem.y(problem.ny // 2):g})"
        latex = f"{where} = {format_num(answer['u_centre'], decimals)}"
    else:
        latex = r",\; ".join(
            f"u_{{{index}}} = {format_num(value, decimals)}"
            for index, value in enumerate(answer.values(), start=1)
        )
    return Step(title="Final values", latex=latex, note=note)


def solve_elliptic(
    method_id: str,
    title: str,
    inputs: dict[str, Any],
    limits: SolverLimits,
    source_text: str | None = None,
) -> SolveResponse:
    """Solve ``u_xx + u_yy = f`` (``f = 0`` when ``source_text`` is ``None``)."""
    deadline = time.monotonic() + _TIME_BUDGET_FRACTION * limits.timeout_seconds
    decimals = int(inputs["decimal_precision"])
    method = str(inputs["method"])
    source = None if source_text is None else _function(source_text, "x", "y")
    source_latex = (
        None if source_text is None else expr_to_latex(parse_expression(source_text, ("x", "y")))
    )
    problem, edges = _read_problem(inputs, source)
    omega = _choose_omega(problem, inputs)
    has_source = source is not None

    direct = solve_direct(problem)
    if not np.abs(direct).max() < _MAX_MAGNITUDE:  # also true when a value is nan
        return failed_response(method_id, "The values are too large to compute with.")

    steps = _setup_steps(problem, method, omega, decimals, source_latex)
    tables: list[DataTable] = []
    warnings: list[str] = []
    status = SolveStatus.CONVERGED
    details: dict[str, Any] = {}

    if method == "direct":
        u = direct
        steps += _equation_steps(problem, decimals)
        note = "Solution of the linear system formed by the equations at all interior nodes."
    else:
        max_iterations = min(int(inputs["max_iterations"]), limits.max_iterations)
        run = iterate(
            problem,
            method,
            omega,
            average_start=inputs["initial_guess"] == "average",
            tolerance=float(inputs["tolerance"]),
            max_iterations=max_iterations,
            deadline=deadline,
        )
        u = run.u
        if not run.converged:
            status = SolveStatus.MAX_ITER
            reason = "at the time limit" if run.out_of_time else "at the iteration limit"
            warnings.append(
                f"The iteration stopped {reason} after {run.sweeps} sweeps, before reaching the "
                "tolerance. Use SOR or the direct method, or allow more sweeps."
            )
        steps += _first_sweep_steps(problem, run, method, omega, decimals, has_source)
        tables.append(_history_table(problem, run, decimals))
        details["iterations"] = run.sweeps
        note = f"After {run.sweeps} sweep{'s' if run.sweeps > 1 else ''} of {METHOD_LABELS[method]}."

    answer = _answer(problem, u)
    steps.append(_answer_step(problem, answer, decimals, note))
    details |= {"h": problem.h, "k": problem.k}
    if method == "sor":
        details["omega"] = omega
    if method != "direct":
        details["max_difference_from_direct"] = float(np.abs(u - direct).max())

    errors = ErrorInfo()
    exact = None if inputs["exact"] is None else _function(inputs["exact"], "x", "y")
    exact_values = None if exact is None else _exact_values(exact, problem)
    if exact_values is not None:
        errors.absolute = float(np.abs(u[1:-1, 1:-1] - exact_values).max())
        size = float(np.abs(exact_values).max())
        errors.relative_percent = 100 * errors.absolute / size if size > 0 else None
        details["max_error"] = errors.absolute

    tables.insert(0, _node_table(problem, u, exact_values, decimals))
    if max(problem.nx, problem.ny) <= _MAX_GRID_TABLE_INTERVALS:
        tables.append(_grid_table(problem, u, decimals))
    if inputs["step_study"]:
        if exact is None or edges is None:
            warnings.append(
                "The grid-refinement study was skipped: it needs an exact solution and "
                "boundary values given as functions."
            )
        else:
            study, errors.order_of_convergence = _refinement_study(
                edges, exact, problem.nx, problem.ny, decimals
            )
            tables.append(study)

    return SolveResponse(
        method=method_id,
        status=status,
        result=answer | details,
        steps=steps,
        tables=tables,
        plot=_heatmap(problem, u, title),
        errors=errors,
        warnings=warnings,
    )
