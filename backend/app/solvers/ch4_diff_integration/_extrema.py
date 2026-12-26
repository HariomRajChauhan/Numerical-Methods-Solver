"""Shared building blocks for the Chapter 4 local-extrema solver.

Private module (leading underscore) so the auto-loader skips it. It builds the
interpolating polynomial through equally spaced data in the variable
``p = (x - x_0) / h``, differentiates it, and locates and classifies the turning
points of ``dy/dp``.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from app.solvers.ch3_interpolation._interp import forward_leading
from app.solvers.ch4_diff_integration._differentiation import forward_basis

MAXIMUM = "maximum"
MINIMUM = "minimum"
INCONCLUSIVE = "inconclusive"

# Tolerance for deciding a second derivative is (numerically) zero.
SECOND_DERIVATIVE_EPS = 1e-9
# Roots of the slope closer than this are one repeated root.
_ROOT_EPS = 1e-6


@dataclass(frozen=True)
class Extremum:
    """A stationary point of the interpolating polynomial."""

    p: float
    x: float
    y: float
    kind: str
    second_derivative: float


def interpolation_polynomial(ys: np.ndarray) -> np.ndarray:
    """Ascending-power coefficients of the interpolant in ``p`` (Newton form)."""
    differences = forward_leading(np.asarray(ys, dtype=float))
    coefficients = np.zeros(len(ys))
    for m, difference in enumerate(differences):
        coefficients[: m + 1] += difference * forward_basis(m)
    return coefficients


def _real_roots(roots: np.ndarray) -> list[tuple[float, bool]]:
    """``(value, repeated)`` for each distinct real root, in ascending order.

    A double root is computed as two values about ``1e-8`` apart, possibly with
    tiny imaginary parts, so close values are merged into one.
    """
    real = sorted(float(root.real) for root in roots if abs(root.imag) <= _ROOT_EPS)
    merged: list[tuple[float, bool]] = []
    for value in real:
        if merged and value - merged[-1][0] <= _ROOT_EPS:
            merged[-1] = ((merged[-1][0] + value) / 2.0, True)
        else:
            merged.append((value, False))
    return merged


def find_extrema(
    xs: np.ndarray, ys: np.ndarray
) -> tuple[list[Extremum], np.ndarray, np.ndarray]:
    """Return ``(extrema, polynomial, slope_polynomial)`` for the data.

    The interpolant is fitted in ``p``; its roots that lie inside the data range
    (``0 <= p <= n - 1``) are classified by the sign of the second derivative.
    """
    xs = np.asarray(xs, dtype=float)
    ys = np.asarray(ys, dtype=float)
    count = len(ys)
    h = float(xs[1] - xs[0])
    base = float(xs[0])

    coefficients = interpolation_polynomial(ys)
    slope = np.polynomial.polynomial.polyder(coefficients)
    curvature = np.polynomial.polynomial.polyder(coefficients, 2)

    extrema: list[Extremum] = []
    if slope.size > 1:
        for p, repeated in _real_roots(np.roots(slope[::-1])):
            if p < -1e-7 or p > (count - 1) + 1e-7:
                continue
            value = float(np.polynomial.polynomial.polyval(p, coefficients))
            second = float(np.polynomial.polynomial.polyval(p, curvature))
            if repeated:
                kind = INCONCLUSIVE
            elif second > SECOND_DERIVATIVE_EPS:
                kind = MINIMUM
            elif second < -SECOND_DERIVATIVE_EPS:
                kind = MAXIMUM
            else:
                kind = INCONCLUSIVE
            extrema.append(Extremum(p, base + p * h, value, kind, second))
    extrema.sort(key=lambda item: item.p)
    return extrema, coefficients, slope
