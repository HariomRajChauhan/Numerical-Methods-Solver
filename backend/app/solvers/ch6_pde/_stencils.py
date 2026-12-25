"""Exact finite-difference weight engine for 1D stencils and rendering helpers.

Provides exact rational arithmetic using fractions.Fraction for weight calculation,
leading truncation error analysis, named presets, and LaTeX rendering for stencils
and Taylor expansions.
"""

from __future__ import annotations

from fractions import Fraction
import sympy as sp


def fd_weights(offsets: list[int], derivative_order: int) -> list[Fraction]:
    """Calculate exact finite-difference weights for a 1D stencil with integer offsets.

    Solving the Taylor moment conditions:
        sum_j w_j * s_j^p / p! = 1 if p == m else 0
    for p = 0 .. n-1, where n = len(offsets), m = derivative_order.
    Using exact rational arithmetic (fractions.Fraction).
    """
    n = len(offsets)
    if n <= derivative_order:
        raise ValueError(
            f"Number of offsets ({n}) must be greater than derivative order ({derivative_order})."
        )
    
    # Construct system of linear equations over Fraction
    # Matrix A has entries A[p, j] = s_j^p / p! (for p = 0..n-1, j = 0..n-1)
    # RHS b has b[p] = 1 if p == derivative_order else 0
    A_rows = []
    b_vals = []
    
    for p in range(n):
        row = []
        fact_p = Fraction(1, math_factorial(p))
        for s in offsets:
            row.append(Fraction(s ** p) * fact_p)
        A_rows.append(row)
        b_vals.append(Fraction(1, 1) if p == derivative_order else Fraction(0, 1))

    # Solve using SymPy Matrix over Rationals or manual Gaussian elimination with Fraction
    mat_A = sp.Matrix([[sp.Rational(val.numerator, val.denominator) for val in row] for row in A_rows])
    vec_b = sp.Matrix([sp.Rational(val.numerator, val.denominator) for val in b_vals])
    
    sol = mat_A.LUsolve(vec_b)
    
    weights = [Fraction(str(val)) for val in sol]
    return weights


def math_factorial(n: int) -> int:
    """Helper factorial function."""
    import math
    return math.factorial(n)


def leading_error(offsets: list[int], weights: list[Fraction], m: int) -> tuple[Fraction, int]:
    """Find the first p > m with nonzero moment c_p = sum_j w_j * s_j^p / p!.

    Returns (c_p, p) where approximation is u^(m) + c_p * h^(p-m) * u^(p) + ...
    Order of accuracy = p - m.
    """
    n = len(offsets)
    # Check moments for p from m+1 upwards
    p = m + 1
    while p <= m + 20:
        moment = Fraction(0, 1)
        fact_p = Fraction(1, math_factorial(p))
        for w, s in zip(weights, offsets):
            moment += w * Fraction(s ** p) * fact_p
        
        if moment != 0:
            return moment, p
        p += 1
    
    # Fallback
    return Fraction(0, 1), m + 1


# Named presets built from fd_weights
def get_stencil_preset(name: str) -> tuple[list[int], list[Fraction], int, int]:
    """Return (offsets, weights, derivative_order, order_of_accuracy) for preset names."""
    if name == "forward_1":
        offsets = [0, 1]
        m = 1
        w = fd_weights(offsets, m)
        _, p = leading_error(offsets, w, m)
        return offsets, w, m, p - m
    elif name == "backward_1":
        offsets = [-1, 0]
        m = 1
        w = fd_weights(offsets, m)
        _, p = leading_error(offsets, w, m)
        return offsets, w, m, p - m
    elif name == "central_1":
        offsets = [-1, 0, 1]
        m = 1
        w = fd_weights(offsets, m)
        _, p = leading_error(offsets, w, m)
        return offsets, w, m, p - m
    elif name == "central_2":
        offsets = [-1, 0, 1]
        m = 2
        w = fd_weights(offsets, m)
        _, p = leading_error(offsets, w, m)
        return offsets, w, m, p - m
    elif name == "one_sided_forward_first":
        offsets = [0, 1, 2]
        m = 1
        w = fd_weights(offsets, m)
        _, p = leading_error(offsets, w, m)
        return offsets, w, m, p - m
    elif name == "one_sided_backward_first":
        offsets = [-2, -1, 0]
        m = 1
        w = fd_weights(offsets, m)
        _, p = leading_error(offsets, w, m)
        return offsets, w, m, p - m
    elif name == "forward_second_3pt":
        offsets = [0, 1, 2]
        m = 2
        w = fd_weights(offsets, m)
        _, p = leading_error(offsets, w, m)
        return offsets, w, m, p - m
    elif name == "forward_second_4pt":
        offsets = [0, 1, 2, 3]
        m = 2
        w = fd_weights(offsets, m)
        _, p = leading_error(offsets, w, m)
        return offsets, w, m, p - m
    elif name == "backward_second_3pt":
        offsets = [-2, -1, 0]
        m = 2
        w = fd_weights(offsets, m)
        _, p = leading_error(offsets, w, m)
        return offsets, w, m, p - m
    elif name == "backward_second_4pt":
        offsets = [-3, -2, -1, 0]
        m = 2
        w = fd_weights(offsets, m)
        _, p = leading_error(offsets, w, m)
        return offsets, w, m, p - m
    else:
        raise ValueError(f"Unknown stencil preset: {name}")


def render_fraction_latex(f: Fraction) -> str:
    """Render a Fraction as a clean LaTeX string."""
    if f.denominator == 1:
        return str(f.numerator)
    sign = "-" if f.numerator < 0 else ""
    num = abs(f.numerator)
    den = f.denominator
    return f"{sign}\\frac{{{num}}}{{{den}}}"


def stencil_formula_latex(offsets: list[int], weights: list[Fraction], derivative_order: int, var: str = "x") -> str:
    """Render stencil formula in LaTeX using exact fractions and u_{i+s} notation."""
    deriv_notation = "''" if derivative_order == 2 else ("'" if derivative_order == 1 else f"^{{({derivative_order})}}")
    terms = []
    for w, s in zip(weights, offsets):
        if w == 0:
            continue
        # Format weight
        w_abs = abs(w)
        w_str = "" if w_abs == 1 and len(offsets) > 1 else render_fraction_latex(w_abs)
        
        # Sign
        sign = "+" if w > 0 else "-"
        if not terms:
            sign = "-" if w < 0 else ""
            
        # Offset index string
        if s == 0:
            sub = "i,j" if var in ("y", "t") else "i"
        elif s > 0:
            sub = f"i+{s},j" if var in ("y", "t") else f"i+{s}"
        else:
            sub = f"i{s},j" if var in ("y", "t") else f"i{s}" # e.g. i-1
            
        term_str = f"{w_str}u_{{{sub}}}"
        terms.append(f" {sign} {term_str}")
        
    h_pow = f"h^{{{derivative_order}}}" if derivative_order > 1 else "h"
    expr = "".join(terms)
    return f"\\frac{{\\partial^{{{derivative_order}}} u}}{{\\partial {var}^{{{derivative_order}}}}} \\approx \\frac{{1}}{{{h_pow}}} \\left[{expr} \\right]"
