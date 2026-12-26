"""Telling a root from a jump or a vertical asymptote inside a bracket.

A sign change guarantees a root only for a continuous function. ``1/x`` and
``floor(x) - 1.5`` change sign without ever being zero, and the bracketing
methods close in on that point just as they would on a root.
"""

from __future__ import annotations

from collections.abc import Callable

from app.core.errors import EvaluationError

_MAX_HALVINGS = 200
# The gap left across the closed bracket, relative to |f| at the original end
# points. For a continuous f it is of round-off size.
_GAP_FRACTION = 1e-3


def find_discontinuity(
    f: Callable[[float], float],
    left: float,
    right: float,
    scale: float,
) -> float | None:
    """The point where ``f`` changes sign without being zero, else ``None``.

    ``f(left)`` and ``f(right)`` must have opposite signs. The bracket is halved
    until its ends are neighbouring numbers; the two values then meet at a root
    but stay apart at a jump or an asymptote. ``scale`` is the size of ``f`` at
    the original end points.
    """
    f_left, f_right = f(left), f(right)
    width = abs(right - left)
    middle = left
    for _ in range(_MAX_HALVINGS):
        middle = left + (right - left) / 2
        if middle in (left, right):
            break
        try:
            value = f(middle)
        except EvaluationError:
            return middle
        if value == 0.0:
            return None
        if (value < 0) != (f_left < 0):
            right, f_right = middle, value
        else:
            left, f_left = middle, value
    if abs(f_right - f_left) <= _GAP_FRACTION * scale:
        return None
    # Halving towards 0 stops at a tiny number such as 1e-67; report it as 0.
    return 0.0 if abs(middle) < 1e-12 * width else middle


def discontinuity_message(x: float) -> str:
    """The warning shown instead of a root."""
    return (
        f"f(x) changes sign near x = {x:.6g} without being zero: it jumps or has a "
        "vertical asymptote there, so this point is not a root. Choose an interval on "
        "which f is continuous."
    )
