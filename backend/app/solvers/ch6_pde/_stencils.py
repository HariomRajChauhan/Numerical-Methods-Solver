"""Exact finite-difference weight engine for 1D stencils and rendering helpers.

Provides exact rational arithmetic using fractions.Fraction for weight calculation,
leading truncation error analysis, named presets, and LaTeX rendering.
"""

from __future__ import annotations

import math
from fractions import Fraction
from functools import lru_cache
from typing import NamedTuple

import sympy as sp


class Stencil(NamedTuple):
    """A 1D stencil: u^(m) ~= (1/h^m) * sum_j weights[j] * u(x + offsets[j]*h)."""

    offsets: list[int]
    weights: list[Fraction]
    derivative_order: int
    accuracy: int


def fd_weights(offsets: list[int], derivative_order: int) -> list[Fraction]:
    """Calculate exact finite-difference weights for a 1D stencil with integer offsets.

    Solves the Taylor moment conditions
        sum_j w_j * s_j^p / p! = 1 if p == m else 0
    for p = 0 .. n-1, where n = len(offsets), m = derivative_order.
    """
    n = len(offsets)
    if n <= derivative_order:
        raise ValueError(
            f"Number of offsets ({n}) must be greater than derivative order ({derivative_order})."
        )
    moments = sp.Matrix(n, n, lambda p, j: sp.Rational(offsets[j] ** p, math.factorial(p)))
    target = sp.Matrix(n, 1, lambda p, _: int(p == derivative_order))
    return [Fraction(int(w.p), int(w.q)) for w in moments.LUsolve(target)]


def leading_error(offsets: list[int], weights: list[Fraction], m: int) -> tuple[Fraction, int]:
    """Find the first p > m with nonzero moment c_p = sum_j w_j * s_j^p / p!.

    Returns (c_p, p) where approximation is u^(m) + c_p * h^(p-m) * u^(p) + ...
    Order of accuracy = p - m.
    """
    for p in range(m + 1, m + 21):
        moment = sum(
            (w * Fraction(s**p, math.factorial(p)) for w, s in zip(weights, offsets, strict=True)),
            Fraction(0),
        )
        if moment != 0:
            return moment, p
    raise ValueError("No leading truncation error term was found for this stencil.")


# name -> (offsets, derivative order)
_PRESETS: dict[str, tuple[list[int], int]] = {
    "forward_1": ([0, 1], 1),
    "backward_1": ([-1, 0], 1),
    "central_1": ([-1, 0, 1], 1),
    "central_2": ([-1, 0, 1], 2),
    "one_sided_forward_first": ([0, 1, 2], 1),
    "one_sided_backward_first": ([-2, -1, 0], 1),
    "forward_second_3pt": ([0, 1, 2], 2),
    "forward_second_4pt": ([0, 1, 2, 3], 2),
    "backward_second_3pt": ([-2, -1, 0], 2),
    "backward_second_4pt": ([-3, -2, -1, 0], 2),
}


@lru_cache
def get_stencil_preset(name: str) -> Stencil:
    """Return the named stencil with exact weights and its order of accuracy."""
    if name not in _PRESETS:
        raise ValueError(f"Unknown stencil preset: {name}")
    offsets, m = _PRESETS[name]
    weights = fd_weights(offsets, m)
    _, p = leading_error(offsets, weights, m)
    return Stencil(offsets, weights, m, p - m)


def render_fraction_latex(f: Fraction) -> str:
    """Render a Fraction as a clean LaTeX string."""
    if f.denominator == 1:
        return str(f.numerator)
    sign = "-" if f.numerator < 0 else ""
    return f"{sign}\\frac{{{abs(f.numerator)}}}{{{f.denominator}}}"


def node_label(offset: int, var: str = "x") -> str:
    """Grid subscript of a node ``offset`` steps along ``var``: i+1,j or i,j-1."""
    shift = f"{offset:+d}" if offset else ""
    return f"i{shift},j" if var == "x" else f"i,j{shift}"


def stencil_formula_latex(stencil: Stencil, var: str = "x", step: str = "h") -> str:
    """Render a stencil along ``var`` in LaTeX with exact weights."""
    terms: list[str] = []
    for w, s in zip(stencil.weights, stencil.offsets, strict=True):
        if w == 0:
            continue
        coefficient = "" if abs(w) == 1 else render_fraction_latex(abs(w))
        sign = "-" if w < 0 else ("+" if terms else "")
        terms.append(f"{sign} {coefficient}u_{{{node_label(s, var)}}}")
    m = stencil.derivative_order
    power = f"^{{{m}}}" if m > 1 else ""
    return (
        f"\\frac{{\\partial{power} u}}{{\\partial {var}{power}}} \\approx "
        f"\\frac{{1}}{{{step}{power}}} \\left[{' '.join(terms)}\\right]"
    )
