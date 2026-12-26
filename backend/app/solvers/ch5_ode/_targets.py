"""The range check for the optional "Target x values" of the Chapter 5 methods."""

from __future__ import annotations

from app.core.errors import InvalidInputError


def check_targets(targets: list[float], start: float, end: float) -> None:
    """Reject targets outside the interval on which the equation is solved.

    Interpolation cannot reach beyond the last grid point, and returning the
    end value there would look like an answer.
    """
    low, high = min(start, end), max(start, end)
    slack = 1e-9 * max(1.0, abs(low), abs(high))
    outside = [target for target in targets if not low - slack <= target <= high + slack]
    if outside:
        raise InvalidInputError(
            f"The target x = {outside[0]:g} is outside the solved interval [{low:g}, {high:g}].",
            hint="Choose targets inside the interval, or extend the interval to reach them.",
        )
