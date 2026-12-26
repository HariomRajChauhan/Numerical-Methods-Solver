"""Pure shooting engine for two-point boundary value problems (Chapter 5).

The right boundary condition becomes a miss function ``phi(s)`` of the unknown
initial slope ``s = y'(a)``. Every shot is a fixed-step RK4 integration of the
first-order system ``(y, z)`` (plus the sensitivity pair ``(u, v)`` for Newton),
reusing the vector stepper and driver in :mod:`app.solvers.ch5_ode._system`.
This module performs no I/O and builds no API response.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field, replace

import numpy as np
import sympy as sp

from app.core.errors import InvalidInputError
from app.core.models import SolveStatus
from app.core.parser import differentiate
from app.solvers.ch5_ode._bvp import (
    BVP,
    DIRICHLET,
    FLAT_MISS_MESSAGE,
    flat_miss,
)
from app.solvers.ch5_ode._system import SystemIVP, SystemStep, rk4_vector, run_system

MAX_BACKTRACKS: int = 5
BLOWUP_FACTOR: float = 1e3
DERIVATIVE_FLOOR: float = 1e-14
LINEAR_VERIFICATION_FLOOR: float = 1e-3


# ---------------------------------------------------------------------------
# Data containers
# ---------------------------------------------------------------------------


@dataclass
class Shot:
    """One trial integration from ``x = a`` with slope ``s``."""

    number: int
    slope: float
    y_end: float
    z_end: float
    miss: float
    note: str = ""
    status: str = "ok"
    diverged_at: int | None = None
    miss_derivative: float | None = None
    next_slope: float | None = None
    steps: list[SystemStep] = field(default_factory=list)


@dataclass
class ShootingRun:
    """The complete outcome of a shooting calculation."""

    shots: list[Shot]
    status: SolveStatus
    xs: list[float]
    ys: list[float]
    zs: list[float]
    warnings: list[str]
    problem_type: str
    update_rule: str
    final: Shot | None = None
    best: Shot | None = None
    initial_slope: float | None = None
    boundary_miss: float | None = None
    message: str = ""
    secant_path: list[tuple[float, float]] = field(default_factory=list)
    notices: list[str] = field(default_factory=list)

    @property
    def shots_count(self) -> int:
        """The number of trial integrations actually performed."""
        return len(self.shots)


# ---------------------------------------------------------------------------
# Integration of one shot
# ---------------------------------------------------------------------------


def _z_component(x: float, y: float, z: float, *rest: float) -> float:
    """The first component of the reduced system: ``y' = z``."""
    del x, y, rest
    return z


def _sensitivity_v(x: float, y: float, z: float, u: float, v: float, *rest: float) -> float:
    """``u' = v`` in the augmented sensitivity system."""
    del x, y, z, rest
    return v


def _make_system(bvp: BVP, slope: float, *, augmented: bool) -> SystemIVP:
    """Build the 2- or 4-component system integrated during one shot."""
    if not augmented:
        return SystemIVP(
            funcs=[_z_component, bvp.f],
            exprs=[sp.Symbol("z"), bvp.expr],
            var_names=["y", "z"],
            x_name="x",
            x0=bvp.a,
            y0=[bvp.alpha, slope],
            x_end=bvp.b,
            h=bvp.h,
            n=bvp.n,
            decimals=bvp.decimals,
            exact_funcs=[bvp.exact, None],
            targets=[],
        )
    if bvp.f_y is None or bvp.f_z is None:
        raise InvalidInputError(
            "The Newton update needs the symbolic derivatives df/dy and df/dz.",
            hint="Use a polynomial/elementary expression, or choose update_rule = secant.",
        )

    f_y, f_z = bvp.f_y, bvp.f_z
    assert f_y is not None and f_z is not None

    def f_component(x: float, y: float, z: float, *rest: float) -> float:
        """The ``z' = f(x, y, z)`` component with the extra sensitivity slots."""
        del rest
        return bvp.f(x, y, z)

    def sensitivity_w(x: float, y: float, z: float, u: float, v: float) -> float:
        return float(f_y(x, y, z)) * u + float(f_z(x, y, z)) * v

    return SystemIVP(
        funcs=[_z_component, f_component, _sensitivity_v, sensitivity_w],
        exprs=[sp.Symbol("z"), bvp.expr, sp.Symbol("z"), differentiate(bvp.expr, sp.Symbol("z"))],
        var_names=["y", "z", "u", "v"],
        x_name="x",
        x0=bvp.a,
        y0=[bvp.alpha, slope, 0.0, 1.0],
        x_end=bvp.b,
        h=bvp.h,
        n=bvp.n,
        decimals=bvp.decimals,
        exact_funcs=[bvp.exact, None, None, None],
        targets=[],
    )


def _fire(bvp: BVP, slope: float, number: int, *, augmented: bool, note: str = "") -> Shot:
    """Integrate one shot and evaluate the right-boundary miss ``phi(s)``."""
    system = _make_system(bvp, slope, augmented=augmented)
    # A bad slope can overflow before run_system's finite-value guard sees it.
    # Suppress NumPy's overflow/invalid noise here; the engine still reports
    # divergence from the explicit finite check and magnitude bound.
    with np.errstate(over="ignore", invalid="ignore", divide="ignore"):
        steps, diverged = run_system(system, rk4_vector(system))
    if diverged is not None or not steps:
        return Shot(
            number=number,
            slope=slope,
            y_end=float("nan"),
            z_end=float("nan"),
            miss=float("nan"),
            note=note,
            status="diverged",
            diverged_at=diverged,
            steps=steps,
        )
    y_end, z_end = steps[-1].y[0], steps[-1].y[1]
    miss = bvp.residual(y_end, z_end)
    derivative: float | None = None
    if augmented:
        u_end, v_end = steps[-1].y[2], steps[-1].y[3]
        derivative = (
            u_end
            if bvp.bc_right == DIRICHLET
            else v_end + float(bvp.kappa or 0.0) * u_end
        )
    status = "ok" if math.isfinite(miss) else "diverged"
    return Shot(
        number=number,
        slope=slope,
        y_end=y_end,
        z_end=z_end,
        miss=miss,
        note=note,
        status=status,
        miss_derivative=derivative,
        steps=steps,
    )


def _usable(shot: Shot) -> bool:
    """Is this shot usable as a base for the next slope update?"""
    return shot.status == "ok" and math.isfinite(shot.miss)


def _backtrack(
    bvp: BVP,
    origin: float,
    candidate: float,
    previous_miss: float,
    number: int,
    *,
    augmented: bool,
) -> Shot:
    """Retry a slope, halving the step towards ``origin`` up to five times."""
    limit = BLOWUP_FACTOR * max(abs(previous_miss), bvp.tolerance)
    current = candidate
    shot = _fire(bvp, current, number, augmented=augmented)
    for attempt in range(MAX_BACKTRACKS + 1):
        if _usable(shot) and abs(shot.miss) <= limit:
            if attempt:
                shot.note = f"backtracked ({attempt} halving(s))"
            return shot
        if attempt == MAX_BACKTRACKS:
            break
        current = origin + (candidate - origin) / (2.0 ** (attempt + 1))
        shot = _fire(bvp, current, number, augmented=augmented, note="backtracked")
    shot.note = "backtracked but still diverging"
    return shot


def _record(run: ShootingRun, shot: Shot) -> None:
    """Append a shot to the run and update the path used by the miss plot."""
    run.shots.append(shot)
    if _usable(shot):
        run.secant_path.append((shot.slope, shot.miss))
        if run.best is None or abs(shot.miss) < abs(run.best.miss):
            run.best = shot


def _finalise(run: ShootingRun, final: Shot | None) -> ShootingRun:
    """Fill the final solution arrays and the common warnings."""
    if final is not None and _usable(final):
        run.final = final
        run.initial_slope = final.slope
        run.boundary_miss = final.miss
        run.xs = [step.x for step in final.steps]
        run.ys = [step.y[0] for step in final.steps]
        run.zs = [step.y[1] for step in final.steps]
    elif run.best is not None:
        run.final = run.best
        run.initial_slope = run.best.slope
        run.boundary_miss = run.best.miss
        run.xs = [step.x for step in run.best.steps]
        run.ys = [step.y[0] for step in run.best.steps]
        run.zs = [step.y[1] for step in run.best.steps]

    if run.problem_type == "nonlinear":
        slope = run.initial_slope
        hint = (
            f"Shooting found the solution with y'(a) = {slope:g}."
            if slope is not None
            else "No slope was found."
        )
        run.warnings.append(
            "Nonlinear BVPs can have more than one solution. "
            + hint
            + " If a different solution is expected, try other guesses s1 and s2."
        )
    run.warnings.extend(run.notices)
    return run


# ---------------------------------------------------------------------------
# Public driver
# ---------------------------------------------------------------------------


def run_shooting(
    bvp: BVP,
    s1: float = 0.0,
    s2: float = 1.0,
    update: str = "secant",
    *,
    n: int | None = None,
    max_iterations: int | None = None,
    tolerance: float | None = None,
) -> ShootingRun:
    """Find ``y'(a)`` so that the right boundary condition is satisfied.

    Linear problems need one secant interpolation plus a verification shot;
    nonlinear problems use secant (default) or the sensitivity-based Newton
    update. Blow-up or a large increase in ``|phi|`` triggers halving towards
    the last good slope, up to five times.
    """
    if s1 == s2:
        raise InvalidInputError("The two shooting guesses must be different.")
    mode = str(update).strip().lower()
    if mode not in {"secant", "newton"}:
        raise InvalidInputError(f"Unknown shooting update rule '{update}'.")
    if n is not None:
        if n < 2:
            raise InvalidInputError("A shooting grid needs at least two subintervals.")
        bvp = replace(bvp, n=n, h=(bvp.b - bvp.a) / n)
    limit = bvp.max_iterations if max_iterations is None else max_iterations
    tol = bvp.tolerance if tolerance is None else tolerance
    augmented = mode == "newton"
    problem_type = "linear" if bvp.linearity is not None else "nonlinear"
    run = ShootingRun(
        shots=[],
        status=SolveStatus.FAILED,
        xs=[],
        ys=[],
        zs=[],
        warnings=[],
        problem_type=problem_type,
        update_rule=mode,
        notices=list(bvp.notices),
    )

    try:
        first = _fire(bvp, s1, 1, augmented=augmented)
    except InvalidInputError as exc:
        run.message = str(exc)
        return _finalise(run, None)
    _record(run, first)
    if first.status == "diverged":
        run.status = SolveStatus.DIVERGED
        run.message = (
            f"Shot 1 with slope s = {s1:g} diverged"
            + (
                f" at step {first.diverged_at}"
                if first.diverged_at is not None
                else ""
            )
            + ". Choose a smaller slope or more subintervals."
        )
        return _finalise(run, None)
    if abs(first.miss) < tol and problem_type == "nonlinear":
        run.status = SolveStatus.CONVERGED
        return _finalise(run, first)

    if limit < 2:
        run.status = SolveStatus.MAX_ITER
        run.message = (
            f"The shot budget of {limit} was exhausted after shot 1; "
            "at least two distinct guesses are needed."
        )
        return _finalise(run, first)

    second = _backtrack(bvp, s1, s2, first.miss, 2, augmented=augmented)
    _record(run, second)
    if second.status == "diverged":
        run.status = SolveStatus.DIVERGED
        run.message = (
            f"Shot 2 with slope s = {second.slope:g} diverged"
            + (
                f" at step {second.diverged_at}"
                if second.diverged_at is not None
                else ""
            )
            + f" (starting from s1 = {s1:g}, s2 = {s2:g}); backtracking did not help."
        )
        return _finalise(run, first)
    if abs(second.miss) < tol and problem_type == "nonlinear":
        run.status = SolveStatus.CONVERGED
        return _finalise(run, second)

    if flat_miss(first.miss, second.miss, linear=problem_type == "linear"):
        run.status = SolveStatus.FAILED
        run.message = FLAT_MISS_MESSAGE
        return _finalise(run, None)

    # Linear: phi(s) is affine, so one interpolation is exact up to RK4 error.
    if problem_type == "linear":
        denominator = second.miss - first.miss
        s_star = s1 - first.miss * (s2 - s1) / denominator
        first.next_slope = s_star
        if limit < 3:
            run.status = SolveStatus.MAX_ITER
            run.message = (
                f"The shot budget of {limit} leaves no room for the verification shot "
                f"at s = {s_star:g}."
            )
            return _finalise(run, second)
        verification = _backtrack(
            bvp, second.slope, s_star, second.miss, 3, augmented=augmented
        )
        _record(run, verification)
        second.next_slope = verification.slope
        if verification.status == "diverged":
            run.status = SolveStatus.DIVERGED
            run.message = (
                f"Shot 3 with slope s = {verification.slope:g} diverged; "
                "backtracking did not help."
            )
            return _finalise(run, second)
        run.status = SolveStatus.CONVERGED
        run.message = (
            "Linear case: one interpolation suffices; the third shot only verifies "
            "the boundary residual at the RK4 error level."
        )
        if abs(verification.miss) > max(tol, LINEAR_VERIFICATION_FLOOR):
            run.status = SolveStatus.FAILED
            run.message = (
                "The interpolated slope did not verify the boundary condition; "
                "the grid is too coarse for this linear problem."
            )
        return _finalise(run, verification)

    previous, current = first, second
    for number in range(3, limit + 1):
        if mode == "secant":
            denominator = current.miss - previous.miss
            if flat_miss(previous.miss, current.miss):
                run.status = SolveStatus.FAILED
                run.message = FLAT_MISS_MESSAGE
                return _finalise(run, current)
            candidate = current.slope - current.miss * (current.slope - previous.slope) / denominator
        else:
            derivative = current.miss_derivative
            if derivative is None or not math.isfinite(derivative) or abs(derivative) <= DERIVATIVE_FLOOR:
                run.status = SolveStatus.FAILED
                run.message = (
                    "The sensitivity derivative dphi/ds vanished; choose different guesses "
                    "or use update_rule = secant."
                )
                return _finalise(run, current)
            candidate = current.slope - current.miss / derivative
        shot = _backtrack(
            bvp, current.slope, candidate, current.miss, number, augmented=augmented
        )
        current.next_slope = shot.slope
        _record(run, shot)
        if shot.status == "diverged":
            run.status = SolveStatus.DIVERGED
            run.message = (
                f"Shot {number} with slope s = {shot.slope:g} diverged"
                + (f" at step {shot.diverged_at}" if shot.diverged_at is not None else "")
                + f" while moving from s = {current.slope:g}; backtracking did not help."
            )
            return _finalise(run, current)
        if abs(shot.miss) < tol:
            run.status = SolveStatus.CONVERGED
            return _finalise(run, shot)
        previous, current = current, shot

    best = run.best or current
    run.status = SolveStatus.MAX_ITER
    run.message = (
        f"The budget of {limit} shots was exhausted. Best slope s = {best.slope:g} "
        f"with |phi| = {abs(best.miss):.3g}; increase max_iterations or choose closer guesses."
    )
    return _finalise(run, best)


__all__ = ["ShootingRun", "Shot", "run_shooting"]
