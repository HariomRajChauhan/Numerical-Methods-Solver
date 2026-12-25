"""Time-marching engine shared by the two heat-equation solvers and the wave solver.

A solution is a list of time levels ``levels[j][i] = u(i*h, j*k)``. Level 0 holds
the initial function at every node, ends included; the boundary functions apply
for t > 0. Each solver supplies its scheme and its working; mesh handling,
tables, the plot and the step study live here.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

import numpy as np

from app.core.errors import EvaluationError, InvalidInputError
from app.core.models import (
    DataTable,
    ErrorInfo,
    InputField,
    PlotPayload,
    SelectOption,
    SolveResponse,
    SolveStatus,
    Step,
)
from app.solvers._common import boolean_field, format_num, number_field, precision_field
from app.solvers.ch6_pde._pde_common import ScalarFunction, compact, numeric_function, table_num

MAX_WORKED_NODES = 9
_MAX_SPACE_INTERVALS, _MAX_STEPS = 50, 500
_MAX_TABLE_LEVELS, _MAX_TABLE_INTERVALS, _MAX_TABLE_NODES = 25, 12, 13
_MAX_PLOT_LEVELS = 6
_BLOW_UP = 1e12  # stop marching beyond this magnitude
_MAX_DATA = 1e9  # keeps every stable solution well below _BLOW_UP
_MAX_PARAMETER = 1e6
_MIN_SIZE, _MAX_SIZE = 1e-30, 1e30
_MISMATCH = 1e-9
_ROUND_OFF = 1e-11
STABILITY_TOLERANCE = 1e-12


# ---------------------------------------------------------------------------
# Input schema
# ---------------------------------------------------------------------------


def _formula_field(key: str, label: str, variable: str, default: str, help: str = "") -> InputField:
    return InputField(
        key=key,
        label=label,
        type="function",
        variable=variable,
        required=False,
        default=default,
        help=help,
    )


def marching_fields(
    *,
    coefficient: InputField,
    parameter: InputField,
    parameter_mode: SelectOption,
    time_step: float,
    steps: int,
    velocity: bool = False,
) -> list[InputField]:
    """Inputs common to the time-marching solvers, in display order."""
    rate = [_formula_field("velocity", "Initial velocity u_t(x, 0)", "x", "0")] if velocity else []
    return [
        coefficient,
        number_field("length", "Length L (0 <= x <= L)", 4, help="Must be positive."),
        InputField(
            key="nx",
            label="Space intervals (nx)",
            type="integer",
            default=4,
            min=2,
            max=_MAX_SPACE_INTERVALS,
            help="h = L / nx.",
        ),
        InputField(
            key="step_mode",
            label="Time step given as",
            type="select",
            default="k",
            options=[
                SelectOption(value="k", label="Time step k"),
                parameter_mode,
            ],
        ),
        number_field("k", "Time step k", time_step, help="Used when the time step is given."),
        parameter,
        InputField(
            key="steps",
            label="Number of time steps",
            type="integer",
            default=steps,
            min=1,
            max=_MAX_STEPS,
        ),
        _formula_field(
            "initial",
            "Initial values u(x, 0)",
            "x",
            "x*(4-x)",
            "Used at every node at t = 0, ends included. Write a triangular profile with Min, "
            "e.g. Min(x, 1-x).",
        ),
        *rate,
        _formula_field("left", "Left end u(0, t)", "t", "0", "Used for t > 0."),
        _formula_field("right", "Right end u(L, t)", "t", "0", "Used for t > 0."),
        InputField(
            key="exact",
            label="Exact solution u(x, t) (optional)",
            type="function",
            variable="x, t",
            required=False,
            help="Adds exact values and errors at the final time.",
        ),
        boolean_field(
            "step_study",
            "Step-refinement study",
            help="Refines h and k twice and measures the order. Needs an exact solution.",
        ),
        precision_field(),
    ]


def heat_fields() -> list[InputField]:
    """Inputs of both heat-equation solvers."""
    return marching_fields(
        coefficient=number_field(
            "alpha",
            "Diffusivity alpha in u_t = alpha u_xx",
            0.5,
            help="Must be positive. For example u_xx = 2 u_t means alpha = 1/2.",
        ),
        parameter=number_field(
            "r",
            "Mesh ratio r = alpha k / h^2",
            0.5,
            help="Used when r is given; then k = r h^2 / alpha.",
        ),
        parameter_mode=SelectOption(value="r", label="Mesh ratio r"),
        time_step=1,
        steps=5,
    )


def positive(inputs: dict[str, Any], key: str, label: str) -> float:
    """Read a positive number of sensible magnitude."""
    value = float(inputs[key])
    if not _MIN_SIZE <= value <= _MAX_SIZE:
        raise InvalidInputError(
            f"{label} must be positive." if value <= 0 else f"{label} is out of range."
        )
    return value


# ---------------------------------------------------------------------------
# Problem, mesh and data
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class Conditions:
    """Initial and boundary conditions as functions."""

    initial: ScalarFunction
    left: ScalarFunction
    right: ScalarFunction
    velocity: ScalarFunction | None = None


@dataclass(frozen=True)
class Mesh:
    """Space-time mesh; ``ratio`` is r for the heat equation and lambda for the wave equation."""

    length: float
    nx: int
    k: float
    steps: int
    ratio: float

    @property
    def h(self) -> float:
        return self.length / self.nx

    def x(self, i: int) -> float:
        return i * self.length / self.nx

    def t(self, j: int) -> float:
        return j * self.k

    def refined(self, time_factor: int, ratio_factor: int) -> Mesh:
        """Halve h and divide k by ``time_factor``, ending at the same time."""
        return Mesh(
            self.length,
            self.nx * 2,
            self.k / time_factor,
            self.steps * time_factor,
            self.ratio * ratio_factor,
        )


@dataclass(frozen=True)
class Data:
    """Values of the conditions on a mesh. Entry 0 of ``left``/``right`` is the initial value."""

    initial: np.ndarray
    left: np.ndarray
    right: np.ndarray
    velocity: np.ndarray  # at the interior nodes

    @property
    def largest(self) -> float:
        """Largest magnitude in the initial and boundary values."""
        return max(float(np.abs(part).max()) for part in (self.initial, self.left, self.right))


def _on_array(function: ScalarFunction, points: list[float]) -> np.ndarray:
    values = np.asarray(points, dtype=float)
    return np.array(np.broadcast_to(function(values), values.shape), dtype=float)


def read_conditions(inputs: dict[str, Any]) -> Conditions:
    """Compile the initial and boundary formulas."""
    velocity = inputs.get("velocity")
    return Conditions(
        initial=numeric_function(inputs["initial"], "x"),
        left=numeric_function(inputs["left"], "t"),
        right=numeric_function(inputs["right"], "t"),
        velocity=None if velocity is None else numeric_function(velocity, "x"),
    )


def read_mesh(
    inputs: dict[str, Any], *, parameter_key: str, name: str, ratio_per_k: Callable[[float], float]
) -> Mesh:
    """Build the mesh from either k or the mesh ratio.

    ``ratio_per_k`` maps h to ratio / k: alpha / h^2 for heat, c / h for waves.
    """
    length = positive(inputs, "length", "The length L")
    nx = int(inputs["nx"])
    factor = ratio_per_k(length / nx)
    if inputs["step_mode"] == "k":
        k = positive(inputs, "k", "The time step k")
        ratio = k * factor
    else:
        ratio = positive(inputs, parameter_key, name)
        k = ratio / factor
    if ratio > _MAX_PARAMETER:
        raise InvalidInputError(
            f"{name} = {ratio:.3g} is far too large.", hint="Use a smaller time step."
        )
    return Mesh(length, nx, k, int(inputs["steps"]), ratio)


def sample(conditions: Conditions, mesh: Mesh) -> Data:
    """Evaluate the conditions at the mesh points."""
    xs = [mesh.x(i) for i in range(mesh.nx + 1)]
    times = [mesh.t(j) for j in range(1, mesh.steps + 1)]
    initial = _on_array(conditions.initial, xs)
    velocity = conditions.velocity
    data = Data(
        initial=initial,
        left=np.concatenate([initial[:1], _on_array(conditions.left, times)]),
        right=np.concatenate([initial[-1:], _on_array(conditions.right, times)]),
        velocity=np.zeros(mesh.nx - 1) if velocity is None else _on_array(velocity, xs[1:-1]),
    )
    travelled = mesh.t(mesh.steps) * float(np.abs(data.velocity).max())
    if not max(data.largest, travelled) <= _MAX_DATA:
        raise InvalidInputError(
            f"The initial and boundary values must stay below {_MAX_DATA:g} in magnitude.",
            hint="Rescale the problem, for example by using larger units for u.",
        )
    return data


def mismatch_warnings(conditions: Conditions, mesh: Mesh, data: Data) -> list[str]:
    """Report ends where the initial and boundary functions disagree at t = 0."""
    warnings = []
    ends = (("x = 0", conditions.left, 0), (f"x = {mesh.length:g}", conditions.right, -1))
    for place, boundary, index in ends:
        try:
            value = float(boundary(0.0))
        except EvaluationError:
            continue  # the boundary function is only needed for t > 0
        start = float(data.initial[index])
        if abs(value - start) > _MISMATCH:
            warnings.append(
                f"At {place}, t = 0 the initial function gives {start:g} but the boundary "
                f"function gives {value:g}. The initial value is used at t = 0."
            )
    return warnings


# ---------------------------------------------------------------------------
# Marching
# ---------------------------------------------------------------------------

Scheme = Callable[[Mesh, Data], list[np.ndarray]]


def march(
    mesh: Mesh, data: Data, interior: Callable[[list[np.ndarray], int], np.ndarray]
) -> list[np.ndarray]:
    """Advance level by level; ``interior(levels, j)`` returns the interior of level j.

    Stops early, returning fewer levels, once a level exceeds the blow-up limit.
    """
    levels = [data.initial]
    for j in range(1, mesh.steps + 1):
        new = np.empty(mesh.nx + 1)
        new[0], new[-1] = data.left[j], data.right[j]
        new[1:-1] = interior(levels, j)
        levels.append(new)
        if not np.abs(new).max() <= _BLOW_UP:
            break
    return levels


# ---------------------------------------------------------------------------
# Working
# ---------------------------------------------------------------------------


def evenly_spaced(count: int, wanted: int) -> list[int]:
    """At most ``wanted`` indices out of ``count``, first and last included."""
    if count <= wanted:
        return list(range(count))
    return sorted({round(n * (count - 1) / (wanted - 1)) for n in range(wanted)})


def without_noise(level: np.ndarray) -> list[float]:
    """Level values for display, with round-off such as sin(pi) = 1.2e-16 shown as 0."""
    noise = 1e-14 * float(np.abs(level).max())
    return [0.0 if abs(value) <= noise else value for value in level.tolist()]


def level_step(mesh: Mesh, levels: list[np.ndarray], decimals: int) -> Step:
    """The last computed level, node by node."""
    j = len(levels) - 1
    level = without_noise(levels[j])
    nodes = evenly_spaced(mesh.nx + 1, MAX_WORKED_NODES)
    values = r",\; ".join(
        f"u_{{{i},{j}}} = {format_num(level[i], decimals)}" for i in nodes
    )
    note = "" if len(nodes) == mesh.nx + 1 else f"{len(nodes)} of the {mesh.nx + 1} nodes."
    return Step(title=f"Level {j}: t = {mesh.t(j):.6g}", latex=values, note=note)


# ---------------------------------------------------------------------------
# Tables and plot
# ---------------------------------------------------------------------------


def _solution_table(mesh: Mesh, levels: list[np.ndarray], decimals: int) -> DataTable:
    rows = evenly_spaced(len(levels), _MAX_TABLE_LEVELS)
    nodes = (
        evenly_spaced(mesh.nx + 1, _MAX_TABLE_NODES)
        if mesh.nx > _MAX_TABLE_INTERVALS
        else list(range(mesh.nx + 1))
    )
    limits = []
    if len(rows) < len(levels):
        limits.append(f"{len(rows)} of {len(levels)} time levels")
    if len(nodes) < mesh.nx + 1:
        limits.append(f"{len(nodes)} of {mesh.nx + 1} nodes")
    shown = {j: without_noise(levels[j]) for j in rows}
    return DataTable(
        title="Solution u(x, t)" + (f" ({', '.join(limits)})" if limits else ""),
        columns=["j", "t", *(f"x = {mesh.x(i):.6g}" for i in nodes)],
        rows=[
            [
                j,
                table_num(mesh.t(j), decimals),
                *(table_num(shown[j][i], decimals) for i in nodes),
            ]
            for j in rows
        ],
    )


def _comparison_table(
    mesh: Mesh, final: np.ndarray, exact: np.ndarray, time: float, decimals: int
) -> DataTable:
    pairs = zip(without_noise(final), without_noise(exact), strict=True)
    return DataTable(
        title=f"Comparison with the exact solution at t = {time:.6g}",
        columns=["x", "u", "Exact", "Error"],
        rows=[
            [
                table_num(value, decimals)
                for value in (mesh.x(i), u, true, abs(u - true))
            ]
            for i, (u, true) in enumerate(pairs)
        ],
    )


def _profile_plot(
    mesh: Mesh, levels: list[np.ndarray], exact: np.ndarray | None, title: str
) -> PlotPayload:
    xs = [mesh.x(i) for i in range(mesh.nx + 1)]
    traces: list[dict[str, Any]] = [
        {
            "type": "scatter",
            "mode": "lines+markers",
            "name": f"t = {mesh.t(j):.4g}",
            "x": xs,
            "y": levels[j].tolist(),
        }
        for j in evenly_spaced(len(levels), _MAX_PLOT_LEVELS)
    ]
    if exact is not None:
        traces.append(
            {
                "type": "scatter",
                "mode": "lines",
                "name": f"Exact, t = {mesh.t(len(levels) - 1):.4g}",
                "x": xs,
                "y": exact.tolist(),
                "line": {"dash": "dash"},
            }
        )
    return PlotPayload(
        traces=traces,
        layout={
            "title": {"text": title},
            "xaxis": {"title": {"text": "x"}},
            "yaxis": {"title": {"text": "u"}},
        },
    )


# ---------------------------------------------------------------------------
# Accuracy
# ---------------------------------------------------------------------------


def _exact_at(exact: ScalarFunction, mesh: Mesh, time: float) -> np.ndarray:
    xs = np.array([mesh.x(i) for i in range(mesh.nx + 1)])
    return np.array(np.broadcast_to(exact(xs, time), xs.shape), dtype=float)


def _refinement_study(
    method: Method, conditions: Conditions, mesh: Mesh, exact: ScalarFunction, decimals: int
) -> tuple[DataTable, float | None]:
    """Three runs to the same final time; returns the table and the last observed order."""
    final_time = mesh.t(mesh.steps)
    rows: list[list[Any]] = []
    previous: float | None = None
    order: float | None = None
    for _ in range(3):
        data = sample(conditions, mesh)
        true = _exact_at(exact, mesh, final_time)
        error = float(np.abs(method.scheme(mesh, data)[-1] - true).max())
        scale = float(np.abs(true).max())
        if method.conserves_size:  # the profile may pass through zero
            scale = max(scale, data.largest)
        observed = "-"
        if error <= _ROUND_OFF * scale:
            observed, previous = "round-off", None
        else:
            if previous is not None:
                order = math.log2(previous / error)
                observed = f"{order:.3f}"
            previous = error
        numbers = (mesh.h, mesh.k, mesh.ratio, error)
        rows.append([mesh.nx, mesh.steps, *(table_num(n, decimals) for n in numbers), observed])
        mesh = mesh.refined(method.time_factor, method.ratio_factor)
    columns = ["nx", "Steps", "h", "k", method.symbol, "Largest error", "Observed order"]
    title = f"Step-refinement study at t = {final_time:.6g}"
    return DataTable(title=title, columns=columns, rows=rows), order


# ---------------------------------------------------------------------------
# Response
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class Verdict:
    """Stability of the chosen step and what the computed levels show."""

    stable: bool
    diverged: bool = False
    warnings: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class Method:
    """What distinguishes one marching solver from another."""

    id: str
    title: str
    symbol: str  # name of the mesh ratio: "r" or "lambda"
    scheme: Scheme
    judge: Callable[[Mesh, Data, list[np.ndarray]], Verdict]
    work: Callable[[Mesh, Data, list[np.ndarray], int], list[Step]]
    time_factor: int  # the study divides k by this when h is halved ...
    ratio_factor: int  # ... which multiplies the mesh ratio by this
    conserves_size: bool = False
    extra_tables: Callable[[Mesh, Data, list[np.ndarray], int], list[DataTable]] | None = None


def solve_marching(
    method: Method, conditions: Conditions, mesh: Mesh, inputs: dict[str, Any]
) -> SolveResponse:
    """Run ``method`` and assemble the full response."""
    decimals = int(inputs["decimal_precision"])
    exact = None if inputs["exact"] is None else numeric_function(inputs["exact"], "x", "t")
    data = sample(conditions, mesh)
    levels = method.scheme(mesh, data)
    verdict = method.judge(mesh, data, levels)
    warnings = mismatch_warnings(conditions, mesh, data) + verdict.warnings
    last = len(levels) - 1
    if last < mesh.steps:
        warnings.append(
            f"The computation was stopped at level {last} of {mesh.steps} because the values "
            f"exceeded {_BLOW_UP:g}. The final values shown are those of level {last}."
        )

    final, final_time, middle = levels[-1], mesh.t(last), mesh.nx // 2
    result: dict[str, Any] = {
        "u_mid_final": float(final[middle]),
        "x_mid": mesh.x(middle),
        "t_final": final_time,
        method.symbol: mesh.ratio,
        "stable": verdict.stable,
        "h": mesh.h,
        "k": mesh.k,
        "steps": last,
        "max_abs_final": float(np.abs(final).max()),
    }
    tables = [_solution_table(mesh, levels, decimals)]
    errors = ErrorInfo()
    true = None if exact is None else _exact_at(exact, mesh, final_time)
    if true is not None:
        errors.absolute = float(np.abs(final - true).max())
        size = float(np.abs(true).max())
        errors.relative_percent = 100 * errors.absolute / size if size > 0 else None
        result["max_error_final"] = errors.absolute
        tables.append(_comparison_table(mesh, final, true, final_time, decimals))
    if method.extra_tables is not None:
        tables += method.extra_tables(mesh, data, levels, decimals)
    if inputs["step_study"]:
        if exact is None:
            warnings.append("The step-refinement study was skipped: it needs an exact solution.")
        elif not verdict.stable:
            warnings.append(
                "The step-refinement study was skipped: an unstable step has no order of accuracy."
            )
        else:
            study, errors.order_of_convergence = _refinement_study(
                method, conditions, mesh, exact, decimals
            )
            tables.append(study)

    return SolveResponse(
        method=method.id,
        status=SolveStatus.DIVERGED if verdict.diverged else SolveStatus.CONVERGED,
        result=result,
        steps=method.work(mesh, data, levels, decimals),
        tables=tables,
        plot=_profile_plot(mesh, levels, true, method.title),
        errors=errors,
        warnings=warnings,
    )


# ---------------------------------------------------------------------------
# Heat equation
# ---------------------------------------------------------------------------


def solve_heat(method: Method, inputs: dict[str, Any]) -> SolveResponse:
    """Read a heat-equation problem and solve it with ``method``."""
    alpha = positive(inputs, "alpha", "The diffusivity alpha")
    mesh = read_mesh(
        inputs, parameter_key="r", name="The mesh ratio r", ratio_per_k=lambda h: alpha / h**2
    )
    return solve_marching(method, read_conditions(inputs), mesh, inputs)


def mesh_step(mesh: Mesh, decimals: int) -> Step:
    """h and k."""
    return Step(
        title="Mesh",
        latex=(
            rf"h = \frac{{L}}{{n_x}} = \frac{{{mesh.length:g}}}{{{mesh.nx}}} = "
            rf"{compact(mesh.h, decimals)}, \quad k = {compact(mesh.k, decimals)}"
        ),
    )


def heat_ratio_step(mesh: Mesh, decimals: int, verdict: str) -> Step:
    """The mesh ratio r with the stability verdict."""
    alpha = mesh.ratio * mesh.h**2 / mesh.k
    return Step(
        title="Mesh ratio and stability",
        latex=(
            rf"r = \frac{{\alpha k}}{{h^2}} = \frac{{{compact(alpha, decimals)} \times "
            rf"{compact(mesh.k, decimals)}}}{{{compact(mesh.h**2, decimals)}}} = "
            rf"{compact(mesh.ratio, decimals)}"
        ),
        note=verdict,
    )
