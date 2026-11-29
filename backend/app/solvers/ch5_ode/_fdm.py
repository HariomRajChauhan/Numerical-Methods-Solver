"""Pure finite-difference engine for two-point boundary value problems (Chapter 5).

The interval is divided into ``N`` equal subintervals. Interior derivatives use
centred differences, giving a tridiagonal system for the unknown grid values.
Affine problems are solved once with the Thomas algorithm; nonlinear problems
use Newton corrections from the same tridiagonal Jacobian. A Robin (or Neumann)
right condition is imposed with a backward difference so the system stays
tridiagonal. This module performs no I/O and builds no API response.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from dataclasses import dataclass, field, replace

from app.core.errors import InvalidInputError
from app.core.models import SolveStatus
from app.solvers.ch5_ode._bvp import BVP, DIRICHLET
from app.solvers.ch5_ode._ivp import DIVERGENCE_BOUND

PIVOT_FLOOR: float = 1e-14


class _FDMFailure(Exception):
    """A mathematical breakdown reported as a ``failed`` solve, not a 400."""

    def __init__(self, message: str, hint: str = "") -> None:
        super().__init__(message)
        self.message = message
        self.hint = hint


@dataclass
class FDMStep:
    """One direct solve or Newton correction."""

    iteration: int
    ys: list[float]
    max_delta: float | None
    max_residual: float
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


def _linear_system(
    bvp: BVP, xs: list[float], h: float
) -> tuple[list[float], list[float], list[float], list[float]]:
    """Assemble ``a_i y_{i-1} + b_i y_i + c_i y_{i+1} = d_i`` for affine ``f``."""
    linearity = bvp.linearity
    if linearity is None:
        raise _FDMFailure("The direct solver needs a linear right-hand side.")
    n = len(xs) - 1
    size = n if bvp.bc_right != DIRICHLET else n - 1
    lower, diag, upper, rhs = ([0.0] * size for _ in range(4))
    h2 = h * h
    for row, index in enumerate(range(1, n)):
        x = xs[index]
        try:
            p = float(linearity.p(x))
            q = float(linearity.q(x))
            r = float(linearity.r(x))
        except Exception as exc:
            raise _FDMFailure(
                f"A coefficient of the linear equation is undefined at x = {x:g}."
            ) from exc
        if not all(math.isfinite(value) for value in (p, q, r)):
            raise _FDMFailure(
                f"A coefficient of the linear equation is not finite at x = {x:g}."
            )
        left = 1.0 / h2 + p / (2.0 * h)
        centre = -2.0 / h2 - q
        right = 1.0 / h2 - p / (2.0 * h)
        value = r
        if index == 1:
            value -= left * bvp.alpha
        else:
            lower[row] = left
        if bvp.bc_right == DIRICHLET and index == n - 1:
            value -= right * float(bvp.beta or 0.0)
        else:
            upper[row] = right
        diag[row] = centre
        rhs[row] = value
    if bvp.bc_right != DIRICHLET:
        row = n - 1
        lower[row] = -1.0 / h
        diag[row] = 1.0 / h + float(bvp.kappa or 0.0)
        rhs[row] = float(bvp.gamma or 0.0)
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
        try:
            value = float(bvp.f(xs[index], centre, slope))
        except Exception as exc:
            raise _FDMFailure(
                f"f(x, y, y') is undefined at x = {xs[index]:g}.",
                hint="Simplify the right-hand side or choose a smaller grid.",
            ) from exc
        if not math.isfinite(value):
            raise _FDMFailure(
                f"f(x, y, y') is not finite at x = {xs[index]:g}.",
                hint="Try a smaller step or a better initial guess.",
            )
        values.append((left - 2.0 * centre + right) / h2 - value)
    if bvp.bc_right != DIRICHLET:
        values.append(
            (ys[n] - ys[n - 1]) / h
            + float(bvp.kappa or 0.0) * ys[n]
            - float(bvp.gamma or 0.0)
        )
    return values


def _newton_system(
    bvp: BVP, xs: list[float], ys: list[float], h: float
) -> tuple[list[float], list[float], list[float], list[float], list[float]]:
    """Assemble the Newton Jacobian and ``J delta = -F`` right-hand side."""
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
            lower[row] = 1.0 / h2 + f_z / (2.0 * h)
        diag[row] = -2.0 / h2 - f_y
        if not (bvp.bc_right == DIRICHLET and index == n - 1):
            upper[row] = 1.0 / h2 - f_z / (2.0 * h)
        rhs[row] = -residual[row]
    if bvp.bc_right != DIRICHLET:
        row = n - 1
        lower[row] = -1.0 / h
        diag[row] = 1.0 / h + float(bvp.kappa or 0.0)
        rhs[row] = -residual[row]
    return lower, diag, upper, rhs, residual


def _thomas(
    lower: list[float], diag: list[float], upper: list[float], rhs: list[float]
) -> list[float]:
    """Solve a tridiagonal system, failing clearly on a zero pivot."""

    def pivot_is_zero(value: float, scale: float) -> bool:
        return not math.isfinite(value) or abs(value) <= PIVOT_FLOOR * scale

    size = len(diag)
    c_prime = [0.0] * size
    d_prime = [0.0] * size
    if pivot_is_zero(diag[0], max(1.0, abs(diag[0]))):
        raise _FDMFailure(
            "The tridiagonal system is singular at its first pivot.",
            hint="Change N or the boundary data; this grid hits an eigenvalue of the operator.",
        )
    c_prime[0] = upper[0] / diag[0] if size > 1 else 0.0
    d_prime[0] = rhs[0] / diag[0]
    for index in range(1, size):
        denominator = diag[index] - lower[index] * c_prime[index - 1]
        scale = max(1.0, abs(diag[index]), abs(lower[index] * c_prime[index - 1]))
        if pivot_is_zero(denominator, scale):
            raise _FDMFailure(
                f"The tridiagonal system is singular at row {index}.",
                hint="Change N or the boundary data; this grid hits an eigenvalue of the operator.",
            )
        c_prime[index] = upper[index] / denominator if index < size - 1 else 0.0
        d_prime[index] = (rhs[index] - lower[index] * d_prime[index - 1]) / denominator
    solution = [0.0] * size
    solution[-1] = d_prime[-1]
    for index in range(size - 2, -1, -1):
        solution[index] = d_prime[index] - c_prime[index] * solution[index + 1]
    if not all(math.isfinite(value) for value in solution):
        raise _FDMFailure(
            "The tridiagonal solve produced a non-finite value.",
            hint="Use a finer grid or a better initial guess.",
        )
    return solution


def _replace_unknowns(bvp: BVP, ys: list[float], values: list[float]) -> list[float]:
    """Insert a direct tridiagonal solution into the unknown grid positions."""
    result = list(ys)
    for offset, value in enumerate(values, start=1):
        result[offset] = value
    result[0] = bvp.alpha
    if bvp.bc_right == DIRICHLET:
        result[-1] = float(bvp.beta or 0.0)
    return result


def _apply_delta(bvp: BVP, ys: list[float], delta: list[float]) -> list[float]:
    """Add the Newton correction to the unknown interior/right values."""
    values = list(ys)
    for offset, change in enumerate(delta, start=1):
        values[offset] = ys[offset] + change
    values[0] = bvp.alpha
    if bvp.bc_right == DIRICHLET:
        values[-1] = float(bvp.beta or 0.0)
    return values


def _derivatives(xs: list[float], ys: list[float], h: float) -> list[float]:
    """Second-order one-sided endpoint slopes and centred interior slopes."""
    n = len(xs) - 1
    slopes = [(-3.0 * ys[0] + 4.0 * ys[1] - ys[2]) / (2.0 * h)]
    slopes.extend((ys[index + 1] - ys[index - 1]) / (2.0 * h) for index in range(1, n))
    slopes.append((3.0 * ys[n] - 4.0 * ys[n - 1] + ys[n - 2]) / (2.0 * h))
    return slopes


def _finite_state(values: list[float]) -> bool:
    """Are all grid values finite and below the shared divergence bound?"""
    return all(
        math.isfinite(value) and abs(value) <= DIVERGENCE_BOUND for value in values
    )


def coefficient_rows(
    bvp: BVP, xs: list[float], ys: list[float], h: float
) -> list[tuple[int, float, float, float, float]]:
    """The ``(lower, diagonal, upper, right)`` coefficients for each unknown row."""
    if bvp.linearity is not None:
        lower, diag, upper, rhs = _linear_system(bvp, xs, h)
    else:
        lower, diag, upper, rhs, _ = _newton_system(bvp, xs, ys, h)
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
    """Solve the BVP by centred finite differences and Thomas/Newton iterations."""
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
            solution = _thomas(lower, diag, upper, rhs)
            ys = _replace_unknowns(bvp, ys, solution)
            if not _finite_state(ys):
                run.status = SolveStatus.DIVERGED
                run.message = (
                    "The finite-difference solution blew up; use a finer grid or check "
                    "the boundary data."
                )
                return run
            residual = _residual(bvp, xs, ys, h)
            run.status = SolveStatus.CONVERGED
            run.method = "direct"
            run.linear_solves = 1
            run.iterations = 1
            run.max_residual = max((abs(value) for value in residual), default=0.0)
            run.steps.append(
                FDMStep(1, list(ys), None, run.max_residual, "one tridiagonal solve")
            )
        else:
            for iteration in range(1, limit + 1):
                lower, diag, upper, rhs, _ = _newton_system(bvp, xs, ys, h)
                correction = _thomas(lower, diag, upper, rhs)
                max_delta = max((abs(value) for value in correction), default=0.0)
                candidate = _apply_delta(bvp, ys, correction)
                if not _finite_state(candidate):
                    run.status = SolveStatus.DIVERGED
                    run.message = (
                        f"Newton iteration {iteration} blew up; choose a better y0(x) "
                        "or use a finer grid."
                    )
                    return run
                ys = candidate
                residual = _residual(bvp, xs, ys, h)
                max_residual = max((abs(value) for value in residual), default=0.0)
                run.steps.append(
                    FDMStep(
                        iteration,
                        list(ys),
                        max_delta,
                        max_residual,
                        "Newton correction",
                    )
                )
                run.iterations = iteration
                run.newton_iterations = iteration
                run.max_delta = max_delta
                run.max_residual = max_residual
                if max_delta < tol:
                    run.status = SolveStatus.CONVERGED
                    break
            else:
                run.status = SolveStatus.MAX_ITER
                run.message = (
                    f"The budget of {limit} Newton iterations was exhausted with "
                    f"max|delta| = {run.max_delta:.3g}; provide a closer y0(x) or "
                    "raise max_iterations."
                )
    except _FDMFailure as exc:
        run.status = SolveStatus.FAILED
        run.message = exc.message
        if exc.hint:
            run.warnings.append(exc.hint)
        return run

    run.ys = ys
    run.zs = _derivatives(xs, ys, h)
    run.boundary_residual = (
        ys[-1] - float(bvp.beta or 0.0)
        if bvp.bc_right == DIRICHLET
        else (ys[-1] - ys[-2]) / h
        + float(bvp.kappa or 0.0) * ys[-1]
        - float(bvp.gamma or 0.0)
    )
    if problem_type == "nonlinear" and run.status == SolveStatus.CONVERGED:
        run.warnings.append(
            "Nonlinear BVPs can have more than one solution. Newton's method converged "
            "from the supplied y0(x); try another initial guess for a different branch."
        )
    return run


__all__ = ["FDMRun", "FDMStep", "coefficient_rows", "run_fd"]
