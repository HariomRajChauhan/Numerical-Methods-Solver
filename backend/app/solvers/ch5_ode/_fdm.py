"""Pure finite-difference engine for two-point boundary value problems (Chapter 5).

The interval is divided into ``N`` equal subintervals and centred differences are
written in the scaled form ``y_{i-1} - 2y_i + y_{i+1} = h^2 f_i``. Affine problems
are solved once with the Thomas algorithm; nonlinear problems use Newton
corrections from the same tridiagonal Jacobian. A Robin (or Neumann) condition is
imposed at node ``N`` with the second-order ghost point
``y_{N+1} = y_{N-1} + 2h(gamma - kappa*y_N)``, so the system stays tridiagonal and
second order at the boundary. A zero Thomas pivot triggers a pivoted banded solve
rather than being reported as singularity. This module performs no I/O and builds
no API response.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from dataclasses import dataclass, field, replace

import numpy as np
from scipy.linalg import solve_banded

from app.core.errors import InvalidInputError
from app.core.models import SolveStatus
from app.solvers.ch5_ode._bvp import (
    BVP,
    DIRICHLET,
    condition_warning_threshold,
)
from app.solvers.ch5_ode._ivp import DIVERGENCE_BOUND

PIVOT_FLOOR: float = 1e-12
CONDITION_FAIL: float = 1e14
NEWTON_ROUNDOFF_FLOOR: float = 1e-10
RESONANCE_AMPLITUDE_FACTOR: float = 1e3
DAMPING_FACTORS: tuple[float, ...] = (1.0, 0.5, 0.25, 0.125, 0.0625, 0.03125)


class _FDMFailure(Exception):
    """A mathematical breakdown reported as a ``failed`` solve, not a 400."""

    def __init__(
        self,
        message: str,
        hint: str = "",
        notes: list[str] | None = None,
        condition_number: float | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.hint = hint
        self.notes = notes or []
        self.condition_number = condition_number


class _ZeroPivot(Exception):
    """The un-pivoted Thomas sweep hit a negligible pivot."""

    def __init__(self, row: int, pivot: float) -> None:
        super().__init__(f"zero pivot at row {row}: {pivot:g}")
        self.row = row
        self.pivot = pivot


@dataclass
class FDMStep:
    """One direct solve or Newton correction."""

    iteration: int
    ys: list[float]
    max_delta: float | None
    max_residual: float
    norm_delta: float | None = None
    norm_residual: float | None = None
    lambd: float | None = None
    note: str = ""


@dataclass
class FDMRun:
    """The complete outcome of a finite-difference calculation."""

    xs: list[float]
    ys: list[float]
    zs: list[float]
    steps: list[FDMStep]
    status: SolveStatus
    problem_type: str
    method: str
    iterations: int
    linear_solves: int
    newton_iterations: int
    max_delta: float | None
    max_residual: float
    boundary_residual: float | None = None
    initial_ys: list[float] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    message: str = ""
    hint: str = ""
    linear_solver: str = "thomas"
    condition_number: float | None = None
    solver_notes: list[str] = field(default_factory=list)
    sweep_rows: list[tuple[int, float, float, float, float]] = field(default_factory=list)


def _grid(bvp: BVP, n: int) -> tuple[list[float], float]:
    """The uniform grid and its spacing."""
    if n < 2:
        raise InvalidInputError("A finite-difference grid needs at least two subintervals.")
    h = (bvp.b - bvp.a) / n
    return [bvp.a + index * h for index in range(n + 1)], h


def _initial_ys(bvp: BVP, xs: list[float]) -> list[float]:
    """The user's ``y0(x)``, or a straight line between the left and right data."""
    if bvp.initial_guess is not None:
        try:
            values = [float(bvp.initial_guess(x)) for x in xs]
        except Exception as exc:
            raise _FDMFailure(
                "The initial guess y0(x) could not be evaluated on the grid.",
                hint="Use an elementary expression in x, for example 4 - 3*x.",
            ) from exc
    else:
        right = (
            float(bvp.beta or 0.0)
            if bvp.bc_right == DIRICHLET
            else float(bvp.gamma or 0.0) - float(bvp.alpha)
        )
        slope = (right - bvp.alpha) / (bvp.b - bvp.a)
        values = [bvp.alpha + slope * (x - bvp.a) for x in xs]
    if not all(math.isfinite(value) for value in values):
        raise _FDMFailure(
            "The initial guess contains a non-finite value.",
            hint="Enter a finite y0(x), or leave it blank to use a straight line.",
        )
    values[0] = bvp.alpha
    if bvp.bc_right == DIRICHLET:
        values[-1] = float(bvp.beta or 0.0)
    return values


def _partial(
    func: Callable[[float, float, float], float] | None,
    x: float,
    y: float,
    z: float,
    label: str,
) -> float:
    """Evaluate ``df/dy`` or ``df/dz`` with a friendly mathematical failure."""
    if func is None:
        raise _FDMFailure(
            f"Newton's method needs the symbolic derivative {label}.",
            hint="Use a polynomial/elementary right-hand side, or provide a linear problem.",
        )
    try:
        value = float(func(x, y, z))
    except Exception as exc:
        raise _FDMFailure(
            f"The derivative {label} could not be evaluated at x = {x:g}.",
            hint="Simplify f(x, y, z) or choose a smaller grid.",
        ) from exc
    if not math.isfinite(value):
        raise _FDMFailure(
            f"The derivative {label} is not finite at x = {x:g}.",
            hint="Choose a better initial guess or a smaller interval.",
        )
    return value


def _evaluate_f(bvp: BVP, x: float, y: float, z: float) -> float:
    """Evaluate ``f(x, y, y')`` once, distinguishing detail from hint."""
    try:
        value = float(bvp.f(x, y, z))
    except Exception as exc:
        raise _FDMFailure(
            f"f(x, y, y') is undefined at x = {x:g}.",
            hint="Simplify the right-hand side or choose a smaller grid.",
        ) from exc
    if not math.isfinite(value):
        raise _FDMFailure(
            f"f(x, y, y') is not finite at x = {x:g}.",
            hint="Try a smaller step or a better initial guess.",
        )
    return value


def _boundary_slope(bvp: BVP, index: int, ys: list[float], h: float) -> float:
    """The slope used at the right ghost node."""
    if index < len(ys) - 1:
        return (ys[index + 1] - ys[index - 1]) / (2.0 * h)
    return float(bvp.gamma or 0.0) - float(bvp.kappa or 0.0) * ys[index]


def _linear_system(
    bvp: BVP, xs: list[float], h: float
) -> tuple[list[float], list[float], list[float], list[float]]:
    """Assemble ``a_i y_{i-1} + b_i y_i + c_i y_{i+1} = d_i`` in scaled form."""
    linearity = bvp.linearity
    if linearity is None:
        raise _FDMFailure(
            "The direct solver needs a linear right-hand side.",
            hint="Provide a linear equation, or let Newton handle this nonlinear problem.",
        )
    n = len(xs) - 1
    size = n if bvp.bc_right != DIRICHLET else n - 1
    lower, diag, upper, rhs = ([0.0] * size for _ in range(4))
    h2 = h * h

    def coefficients(x: float) -> tuple[float, float, float]:
        try:
            p, q, r = float(linearity.p(x)), float(linearity.q(x)), float(linearity.r(x))
        except Exception as exc:
            raise _FDMFailure(
                f"A coefficient of y'' = p y' + q y + r is undefined at x = {x:g}.",
                hint="Simplify the equation or choose a different interval.",
            ) from exc
        if not all(math.isfinite(value) for value in (p, q, r)):
            raise _FDMFailure(
                f"A coefficient of y'' = p y' + q y + r is not finite at x = {x:g}.",
                hint="Simplify the equation or choose a different interval.",
            )
        return p, q, r

    for row, index in enumerate(range(1, n)):
        p, q, r = coefficients(xs[index])
        a = 1.0 + h * p / 2.0
        centre = -(2.0 + h2 * q)
        c = 1.0 - h * p / 2.0
        value = h2 * r
        if index == 1:
            value -= a * bvp.alpha
        else:
            lower[row] = a
        diag[row] = centre
        if bvp.bc_right == DIRICHLET and index == n - 1:
            value -= c * float(bvp.beta or 0.0)
        else:
            upper[row] = c
        rhs[row] = value

    if bvp.bc_right != DIRICHLET:
        p, q, r = coefficients(xs[n])
        c = 1.0 - h * p / 2.0
        kappa = float(bvp.kappa or 0.0)
        gamma = float(bvp.gamma or 0.0)
        row = n - 1
        lower[row] = 2.0
        diag[row] = -(2.0 + h2 * q) - 2.0 * h * kappa * c
        rhs[row] = h2 * r - 2.0 * h * gamma * c
    return lower, diag, upper, rhs


def _residual(bvp: BVP, xs: list[float], ys: list[float], h: float) -> list[float]:
    """The finite-difference equation residual at every unknown grid node."""
    n = len(xs) - 1
    h2 = h * h
    values: list[float] = []
    for index in range(1, n):
        left = bvp.alpha if index == 1 else ys[index - 1]
        centre = ys[index]
        right = (
            float(bvp.beta or 0.0)
            if bvp.bc_right == DIRICHLET and index == n - 1
            else ys[index + 1]
        )
        slope = (right - left) / (2.0 * h)
        value = _evaluate_f(bvp, xs[index], centre, slope)
        values.append((left - 2.0 * centre + right) / h2 - value)
    if bvp.bc_right != DIRICHLET:
        index = n
        left, centre = ys[index - 1], ys[index]
        slope = _boundary_slope(bvp, index, ys, h)
        value = _evaluate_f(bvp, xs[index], centre, slope)
        values.append((2.0 * left - 2.0 * centre + 2.0 * h * slope) / h2 - value)
    return values


def _newton_system(
    bvp: BVP, xs: list[float], ys: list[float], h: float
) -> tuple[list[float], list[float], list[float], list[float], list[float]]:
    """Assemble the scaled Newton Jacobian and ``J delta = -h^2 F``."""
    n = len(xs) - 1
    size = n if bvp.bc_right != DIRICHLET else n - 1
    lower, diag, upper, rhs = ([0.0] * size for _ in range(4))
    residual = _residual(bvp, xs, ys, h)
    h2 = h * h
    for row, index in enumerate(range(1, n)):
        x, y = xs[index], ys[index]
        left = bvp.alpha if index == 1 else ys[index - 1]
        right = (
            float(bvp.beta or 0.0)
            if bvp.bc_right == DIRICHLET and index == n - 1
            else ys[index + 1]
        )
        slope = (right - left) / (2.0 * h)
        f_y = _partial(bvp.f_y, x, y, slope, "df/dy")
        f_z = _partial(bvp.f_z, x, y, slope, "df/dz")
        if index != 1:
            lower[row] = 1.0 + h * f_z / 2.0
        diag[row] = -2.0 - h2 * f_y
        if not (bvp.bc_right == DIRICHLET and index == n - 1):
            upper[row] = 1.0 - h * f_z / 2.0
        rhs[row] = -h2 * residual[row]
    if bvp.bc_right != DIRICHLET:
        row = n - 1
        x, y = xs[n], ys[n]
        slope = _boundary_slope(bvp, n, ys, h)
        f_y = _partial(bvp.f_y, x, y, slope, "df/dy")
        f_z = _partial(bvp.f_z, x, y, slope, "df/dz")
        kappa = float(bvp.kappa or 0.0)
        lower[row] = 2.0
        diag[row] = -2.0 - 2.0 * h * kappa - h2 * f_y + h2 * kappa * f_z
        rhs[row] = -h2 * residual[row]
    return lower, diag, upper, rhs, residual


def _system_matrix(
    lower: list[float], diag: list[float], upper: list[float]
) -> np.ndarray:
    """The dense tridiagonal matrix, used for conditioning and pivoted solves."""
    size = len(diag)
    matrix = np.diag(np.asarray(diag, dtype=float))
    if size > 1:
        matrix += np.diag(np.asarray(lower[1:], dtype=float), -1)
        matrix += np.diag(np.asarray(upper[:-1], dtype=float), 1)
    return matrix


def _condition_number(matrix: np.ndarray) -> float:
    """The 2-norm condition number of the assembled banded matrix."""
    try:
        value = float(np.linalg.cond(matrix))
    except Exception as exc:  # pragma: no cover - numpy failure is defensive
        raise _FDMFailure(
            "The condition number of the banded system could not be computed.",
            hint="Use a smaller grid or simplify the boundary data.",
        ) from exc
    return value


def _resonance_failure(
    bvp: BVP, condition: float | None, ys: list[float]
) -> str | None:
    """Apply the resonance status policy after a finite-difference solve.

    A large condition number alone is only a warning. It becomes a failed solve
    when the computed values are also implausibly large for the boundary data.
    """
    if condition is None or condition <= condition_warning_threshold(bvp.n):
        return None
    scale = RESONANCE_AMPLITUDE_FACTOR * max(
        1.0, abs(bvp.alpha), abs(float(bvp.beta or 0.0))
    )
    peak = max((abs(value) for value in ys), default=0.0)
    if math.isfinite(peak) and peak > scale:
        return "the BVP likely has no solution at this resonance"
    return None


def _thomas(
    lower: list[float], diag: list[float], upper: list[float], rhs: list[float]
) -> list[float]:
    """Solve a tridiagonal system; a tiny pivot requests a pivoted fallback."""
    size = len(diag)
    c_prime = [0.0] * size
    d_prime = [0.0] * size
    pivot = diag[0]
    if not math.isfinite(pivot) or abs(pivot) < PIVOT_FLOOR:
        raise _ZeroPivot(0, pivot)
    c_prime[0] = upper[0] / pivot if size > 1 else 0.0
    d_prime[0] = rhs[0] / pivot
    for index in range(1, size):
        pivot = diag[index] - lower[index] * c_prime[index - 1]
        if not math.isfinite(pivot) or abs(pivot) < PIVOT_FLOOR:
            raise _ZeroPivot(index, pivot)
        c_prime[index] = upper[index] / pivot if index < size - 1 else 0.0
        d_prime[index] = (rhs[index] - lower[index] * d_prime[index - 1]) / pivot
    solution = [0.0] * size
    solution[-1] = d_prime[-1]
    for index in range(size - 2, -1, -1):
        solution[index] = d_prime[index] - c_prime[index] * solution[index + 1]
    if not all(math.isfinite(value) for value in solution):
        raise _FDMFailure(
            "The Thomas sweep produced a non-finite solution.",
            hint="Use a finer grid or a better initial guess.",
        )
    return solution


def _pivoted_solve(matrix: np.ndarray, rhs: list[float]) -> list[float]:
    """Retry a zero-pivot system with SciPy's pivoted banded solver."""
    size = len(rhs)
    banded = np.zeros((3, size), dtype=float)
    banded[1, :] = np.asarray(matrix.diagonal(), dtype=float)
    if size > 1:
        banded[0, 1:] = np.asarray([matrix[i, i + 1] for i in range(size - 1)], dtype=float)
        banded[2, :-1] = np.asarray([matrix[i + 1, i] for i in range(size - 1)], dtype=float)
    try:
        with np.errstate(over="ignore", invalid="ignore", divide="ignore"):
            values = solve_banded((1, 1), banded, np.asarray(rhs, dtype=float))
    except Exception as exc:
        raise _FDMFailure(
            "The pivoted banded solve failed.",
            hint="Change N or the boundary data, then try again.",
        ) from exc
    solution = [float(value) for value in values]
    if not all(math.isfinite(value) for value in solution):
        raise _FDMFailure(
            "The pivoted banded solve produced a non-finite solution.",
            hint="Change N or the boundary data, then try again.",
        )
    return solution


def _solve_system(
    lower: list[float],
    diag: list[float],
    upper: list[float],
    rhs: list[float],
    grid_n: int,
) -> tuple[list[float], str, float, list[str]]:
    """Solve once, falling back from a zero pivot and reporting conditioning."""
    matrix = _system_matrix(lower, diag, upper)
    condition = _condition_number(matrix)
    notes: list[str] = []
    if condition > CONDITION_FAIL:
        raise _FDMFailure(
            f"The banded system is ill-conditioned (cond = {condition:.3g}).",
            hint="Change N or the boundary data; this grid is close to resonance.",
            notes=notes,
            condition_number=condition,
        )
    try:
        solution = _thomas(lower, diag, upper, rhs)
        solver = "thomas"
    except _ZeroPivot as exc:
        notes.append(
            f"Thomas pivot at row {exc.row} was {exc.pivot:.3g}; "
            "used a pivoted banded solve instead."
        )
        solution = _pivoted_solve(matrix, rhs)
        solver = "pivoted banded"

    normal = condition_warning_threshold(grid_n) / 10.0
    if condition > condition_warning_threshold(grid_n):
        notes.append(
            f"The grid is close to resonance (cond = {condition:.3g}; a normal "
            f"second-difference matrix with N = {grid_n} has cond about {normal:.3g})."
        )
    return solution, solver, condition, notes


def _replace_unknowns(bvp: BVP, ys: list[float], values: list[float]) -> list[float]:
    """Insert a direct tridiagonal solution into the unknown grid positions."""
    result = list(ys)
    for offset, value in enumerate(values, start=1):
        result[offset] = value
    result[0] = bvp.alpha
    if bvp.bc_right == DIRICHLET:
        result[-1] = float(bvp.beta or 0.0)
    return result


def _apply_delta(
    bvp: BVP, ys: list[float], delta: list[float], lambd: float = 1.0
) -> list[float]:
    """Add a possibly damped Newton correction to the unknown grid values."""
    values = list(ys)
    for offset, change in enumerate(delta, start=1):
        values[offset] = ys[offset] + lambd * change
    values[0] = bvp.alpha
    if bvp.bc_right == DIRICHLET:
        values[-1] = float(bvp.beta or 0.0)
    return values


def _norm(values: list[float]) -> float:
    """The Euclidean norm used by the Newton iteration table."""
    return math.sqrt(sum(value * value for value in values))


def _derivatives(bvp: BVP, xs: list[float], ys: list[float], h: float) -> list[float]:
    """Second-order endpoint slopes and centred interior slopes."""
    n = len(xs) - 1
    slopes = [(-3.0 * ys[0] + 4.0 * ys[1] - ys[2]) / (2.0 * h)]
    slopes.extend((ys[index + 1] - ys[index - 1]) / (2.0 * h) for index in range(1, n))
    slopes.append((3.0 * ys[n] - 4.0 * ys[n - 1] + ys[n - 2]) / (2.0 * h))
    if bvp.bc_right != DIRICHLET:
        slopes[-1] = float(bvp.gamma or 0.0) - float(bvp.kappa or 0.0) * ys[n]
    return slopes


def _finite_state(values: list[float]) -> bool:
    """Are all grid values finite and below the shared divergence bound?"""
    return all(
        math.isfinite(value) and abs(value) <= DIVERGENCE_BOUND for value in values
    )


def _sweep_rows(
    lower: list[float], diag: list[float], upper: list[float], rhs: list[float]
) -> list[tuple[int, float, float, float, float]]:
    """The ``(row, a_i, pivot, c', d')`` values of the forward Thomas sweep."""
    size = len(diag)
    c_prime = [0.0] * size
    d_prime = [0.0] * size
    rows: list[tuple[int, float, float, float, float]] = []
    for index in range(size):
        if index == 0:
            pivot = diag[0]
            a_i = 0.0
        else:
            pivot = diag[index] - lower[index] * c_prime[index - 1]
            a_i = lower[index]
        safe = pivot if math.isfinite(pivot) and abs(pivot) >= PIVOT_FLOOR else 1.0
        c_value = upper[index] / safe if index < size - 1 else 0.0
        d_value = (rhs[index] - (lower[index] * d_prime[index - 1] if index else 0.0)) / safe
        c_prime[index] = c_value
        d_prime[index] = d_value
        rows.append((index + 1, a_i, pivot, c_value, d_value))
    return rows


def coefficient_rows(
    bvp: BVP, xs: list[float], ys: list[float], h: float
) -> list[tuple[int, float, float, float, float]]:
    """The ``(lower, diagonal, upper, right)`` coefficients for each unknown row.

    Empty when they cannot be evaluated; the failed run already says why.
    """
    try:
        if bvp.linearity is not None:
            lower, diag, upper, rhs = _linear_system(bvp, xs, h)
        else:
            lower, diag, upper, rhs, _ = _newton_system(bvp, xs, ys, h)
    except _FDMFailure:
        return []
    return [
        (row + 1, lower[row], diag[row], upper[row], rhs[row])
        for row in range(len(diag))
    ]


def run_fd(
    bvp: BVP,
    n: int | None = None,
    *,
    max_iterations: int | None = None,
    tolerance: float | None = None,
) -> FDMRun:
    """Solve the BVP by centred differences and Thomas/Newton iterations."""
    if n is not None:
        bvp = replace(bvp, n=n, h=(bvp.b - bvp.a) / n)
    limit = bvp.max_iterations if max_iterations is None else max_iterations
    tol = bvp.tolerance if tolerance is None else tolerance
    xs, h = _grid(bvp, bvp.n)
    problem_type = "linear" if bvp.linearity is not None else "nonlinear"
    run = FDMRun(
        xs=xs,
        ys=[],
        zs=[],
        steps=[],
        status=SolveStatus.FAILED,
        problem_type=problem_type,
        method="direct" if problem_type == "linear" else "newton",
        iterations=0,
        linear_solves=0,
        newton_iterations=0,
        max_delta=None,
        max_residual=float("nan"),
        warnings=list(bvp.notices),
    )
    try:
        ys = _initial_ys(bvp, xs)
        run.initial_ys = list(ys)
        if problem_type == "linear":
            lower, diag, upper, rhs = _linear_system(bvp, xs, h)
            run.sweep_rows = _sweep_rows(lower, diag, upper, rhs)
            solution, solver, condition, notes = _solve_system(
                lower, diag, upper, rhs, bvp.n
            )
            run.linear_solver = solver
            run.condition_number = condition
            run.solver_notes.extend(notes)
            ys = _replace_unknowns(bvp, ys, solution)
            if not _finite_state(ys):
                run.status = SolveStatus.DIVERGED
                run.message = "The direct finite-difference solve produced non-finite values."
                run.hint = "Use a finer grid or check the boundary data."
                return run
            residual = _residual(bvp, xs, ys, h)
            max_residual = max((abs(value) for value in residual), default=0.0)
            resonance_detail = _resonance_failure(bvp, condition, ys)
            run.status = SolveStatus.FAILED if resonance_detail else SolveStatus.CONVERGED
            if resonance_detail:
                run.message = resonance_detail
                run.hint = "Change N or the boundary data; this grid is close to resonance."
            run.method = "direct"
            run.linear_solves = 1
            run.iterations = 1
            run.max_residual = max_residual
            run.max_delta = None
            run.steps.append(
                FDMStep(
                    1,
                    list(ys),
                    None,
                    max_residual,
                    norm_delta=None,
                    norm_residual=_norm(residual),
                    lambd=None,
                    note=f"one {solver} solve",
                )
            )
        else:
            for iteration in range(1, limit + 1):
                lower, diag, upper, rhs, residual = _newton_system(bvp, xs, ys, h)
                run.sweep_rows = _sweep_rows(lower, diag, upper, rhs)
                correction, solver, condition, notes = _solve_system(
                    lower, diag, upper, rhs, bvp.n
                )
                if iteration == 1:
                    run.linear_solver = solver
                    run.condition_number = condition
                run.solver_notes.extend(notes)
                current = max((abs(value) for value in residual), default=0.0)
                current_norm = _norm(residual)
                best: tuple[float, list[float], list[float], float] | None = None
                full: tuple[float, list[float], list[float], float] | None = None
                improved = False
                for lambd in DAMPING_FACTORS:
                    candidate = _apply_delta(bvp, ys, correction, lambd)
                    if not _finite_state(candidate):
                        continue
                    trial_residual = _residual(bvp, xs, candidate, h)
                    trial_max = max((abs(value) for value in trial_residual), default=0.0)
                    trial = (lambd, candidate, trial_residual, trial_max)
                    if lambd == 1.0:
                        full = trial
                    if best is None or trial_max < best[3]:
                        best = trial
                    if trial_max < current:
                        improved = True
                    if trial_max <= current:
                        break
                if best is None:
                    run.status = SolveStatus.DIVERGED
                    run.message = (
                        f"Newton iteration {iteration} produced only non-finite values."
                    )
                    run.hint = "Try a closer y0(x) or use a finer grid."
                    return run
                lambd, candidate, final_residual, _ = best
                note = "full Newton step" if lambd == 1.0 else f"damped step (lambda = {lambd:g})"
                # At machine-precision residuals, damping cannot reduce ||F|| any
                # further. Taking the full step avoids a misleading "damped" label.
                if (current_norm < NEWTON_ROUNDOFF_FLOOR or not improved) and full is not None:
                    lambd, candidate, final_residual, _ = full
                    note = "full Newton step (roundoff floor)"
                applied = [lambd * value for value in correction]
                max_delta = max((abs(value) for value in applied), default=0.0)
                max_residual = max((abs(value) for value in final_residual), default=0.0)
                run.steps.append(
                    FDMStep(
                        iteration,
                        list(candidate),
                        max_delta,
                        max_residual,
                        norm_delta=_norm(applied),
                        norm_residual=_norm(final_residual),
                        lambd=lambd,
                        note=note,
                    )
                )
                ys = candidate
                run.iterations = iteration
                run.newton_iterations = iteration
                run.max_delta = max_delta
                run.max_residual = max_residual
                if max_delta < tol:
                    run.status = SolveStatus.CONVERGED
                    break
            else:
                count = (
                    "1 Newton iteration"
                    if limit == 1
                    else f"{limit} Newton iterations"
                )
                run.status = SolveStatus.MAX_ITER
                run.message = (
                    f"Newton stopped after {count} with max|delta| = {run.max_delta:.3g}."
                )
                run.hint = "Provide a closer y0(x) or raise max_iterations."
    except _FDMFailure as exc:
        run.status = SolveStatus.FAILED
        run.message = exc.message
        run.hint = exc.hint
        if exc.condition_number is not None:
            run.condition_number = exc.condition_number
        run.solver_notes.extend(exc.notes)
        return run

    run.ys = ys
    run.zs = _derivatives(bvp, xs, ys, h)
    if bvp.bc_right == DIRICHLET:
        run.boundary_residual = ys[-1] - float(bvp.beta or 0.0)
    else:
        n = bvp.n
        slope = (3.0 * ys[n] - 4.0 * ys[n - 1] + ys[n - 2]) / (2.0 * h)
        run.boundary_residual = (
            slope + float(bvp.kappa or 0.0) * ys[n] - float(bvp.gamma or 0.0)
        )
    if problem_type == "nonlinear" and run.status == SolveStatus.CONVERGED:
        run.warnings.append(
            "Nonlinear BVPs can have more than one solution. Newton's method converged "
            "from the supplied y0(x); try another initial guess for a different branch."
        )
    return run


__all__ = ["FDMRun", "FDMStep", "coefficient_rows", "run_fd"]
