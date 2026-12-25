"""Shared building blocks and common parsing/validation logic for Chapter 6 PDE solvers.

Provides exact rational parsing, safe SymPy expression parsing with variables (x, y, t, u, and derivatives),
grid and point helpers, and stability number helpers.
"""

from __future__ import annotations

import re
from fractions import Fraction
from typing import Any

import sympy as sp

from app.core.errors import InvalidInputError
from app.core.parser import parse_expression, make_function


def parse_rational(val: Any) -> Fraction:
    """Parse a numeric input or string into an exact fractions.Fraction.

    Supports floats (e.g. 0.1 -> 1/10), strings like '1/3', ints, etc.
    """
    if isinstance(val, Fraction):
        return val
    if isinstance(val, int):
        return Fraction(val, 1)
    if isinstance(val, float):
        return Fraction(val).limit_denominator(1_000_000)
    if isinstance(val, str):
        val = val.strip()
        if "/" in val:
            parts = val.split("/")
            return Fraction(int(parts[0].strip()), int(parts[1].strip()))
        try:
            return Fraction(val)
        except Exception as e:
            raise InvalidInputError(f"Cannot parse '{val}' as an exact rational number: {e}")
    raise InvalidInputError(f"Invalid numeric input: {val}")


def parse_pde_expression(expr_str: str) -> sp.Expr:
    """Parse a PDE coefficient or expression safely using SymPy."""
    if not isinstance(expr_str, str) or not expr_str.strip():
        raise InvalidInputError("Expression cannot be empty.")
    try:
        return parse_expression(expr_str, variables=("x", "y", "t"))
    except Exception as e:
        raise InvalidInputError(f"Invalid mathematical expression '{expr_str}': {e}")


def extract_pde_coefficients(eq_str: str, second_variable: str = "y") -> dict[str, sp.Expr]:
    """Parse a second-order PDE equation string and extract coefficients A, B, C, D, E, F, G.

    Supported second-order derivative tokens: u_xx, u_xy, u_yx, u_yy, u_tt, u_xt, u_tx, u_{xx}, uxx, etc.
    Equation can have '=' or be just an expression (assumed = 0).
    """
    if "=" in eq_str:
        left_str, right_str = eq_str.split("=", 1)
    else:
        left_str, right_str = eq_str, "0"

    # Clean up tokens like u_{xx} -> u_xx, uxx -> u_xx etc.
    cleaned_left = re.sub(r"u\s*_\s*\{\s*([a-zA-Z]+)\s*\}", r"u_\1", left_str)
    cleaned_left = re.sub(r"\buxx\b", "u_xx", cleaned_left)
    cleaned_left = re.sub(r"\buyy\b", "u_yy", cleaned_left)
    cleaned_left = re.sub(r"\buxy\b", "u_xy", cleaned_left)
    cleaned_left = re.sub(r"\butt\b", "u_tt", cleaned_left)
    cleaned_left = re.sub(r"\but\b", "u_t", cleaned_left)
    cleaned_left = re.sub(r"\bux\b", "u_x", cleaned_left)
    cleaned_left = re.sub(r"\buy\b", "u_y", cleaned_left)

    cleaned_right = re.sub(r"u\s*_\s*\{\s*([a-zA-Z]+)\s*\}", r"u_\1", right_str)
    cleaned_right = re.sub(r"\buxx\b", "u_xx", cleaned_right)
    cleaned_right = re.sub(r"\buyy\b", "u_yy", cleaned_right)
    cleaned_right = re.sub(r"\buxy\b", "u_xy", cleaned_right)
    cleaned_right = re.sub(r"\butt\b", "u_tt", cleaned_right)
    cleaned_right = re.sub(r"\but\b", "u_t", cleaned_right)
    cleaned_right = re.sub(r"\bux\b", "u_x", cleaned_right)
    cleaned_right = re.sub(r"\buy\b", "u_y", cleaned_right)

    # Define symbols including derivative symbols
    x, y, t = sp.symbols('x y t')
    u = sp.Symbol('u')
    u_x = sp.Symbol('u_x')
    u_y = sp.Symbol('u_y')
    u_t = sp.Symbol('u_t')
    u_xx = sp.Symbol('u_xx')
    u_xy = sp.Symbol('u_xy')
    u_yx = sp.Symbol('u_yx')
    u_yy = sp.Symbol('u_yy')
    u_tt = sp.Symbol('u_tt')
    u_xt = sp.Symbol('u_xt')
    u_tx = sp.Symbol('u_tx')

    local_dict = {
        "x": x, "y": y, "t": t, "u": u,
        "u_x": u_x, "u_y": u_y, "u_t": u_t,
        "u_xx": u_xx, "u_xy": u_xy, "u_yx": u_yx,
        "u_yy": u_yy, "u_tt": u_tt, "u_xt": u_xt, "u_tx": u_tx,
    }

    try:
        expr_l = sp.parse_expr(cleaned_left, local_dict=local_dict, transformations="all")
        expr_r = sp.parse_expr(cleaned_right, local_dict=local_dict, transformations="all")
        eq_expr = sp.simplify(expr_l - expr_r)
    except Exception as e:
        raise InvalidInputError(f"Could not parse equation '{eq_str}': {e}")

    # Determine second derivative symbols based on second_variable
    sec_var_sym = t if second_variable == "t" else y
    term_xx = u_tt if second_variable == "t" else u_xx
    term_yy = u_tt if second_variable == "t" else u_yy # wait, for t second variable, u_tt is yy position equivalent
    # Standard general form: A u_xx + B u_xy + C u_yy (or u_tt) + D u_x + E u_y (or u_t) + F u + G = 0
    # Let's map dynamically:
    sym_xx = u_tt if second_variable == "t" else u_xx
    sym_yy = u_tt if second_variable == "t" else u_yy # wait, wave equation has u_tt and u_xx. Heat has u_t and u_xx.
    # Let's support both u_yy and u_tt as second spatial/temporal derivatives.
    
    # We can extract coefficients by differentiating eq_expr with respect to second derivatives
    # Check linearity in second derivatives
    for s_sym in [u_xx, u_yy, u_tt, u_xy]:
        if eq_expr.has(s_sym):
            diff2 = sp.diff(eq_expr, s_sym, 2)
            if diff2 != 0:
                raise InvalidInputError(f"Equation is non-linear in second derivative {s_sym}.")

    # A (coefficient of u_xx or u_tt depending on context)
    # Let's check which second derivatives are present
    A = sp.diff(eq_expr, u_xx) if second_variable != "t" else sp.diff(eq_expr, u_tt)
    if A == 0 and second_variable == "t":
        A = sp.diff(eq_expr, u_xx)
    
    B = sp.diff(eq_expr, u_xy)
    if B == 0:
        B = sp.diff(eq_expr, u_yx)

    C = sp.diff(eq_expr, u_yy) if second_variable != "t" else sp.diff(eq_expr, u_tt)
    if second_variable == "t" and C == 0:
        # For wave equation u_tt = c^2 u_xx => u_tt - c^2 u_xx = 0
        # Here u_tt coefficient is A (or C), u_xx coefficient is C (or A).
        pass

    # Let's make it robust:
    # Standard form A u_xx + B u_xy + C u_yy + D u_x + E u_y + F u + G = 0
    # If second_variable == "t", replace u_yy with u_tt or treat u_tt as C.
    actual_C = sp.diff(eq_expr, u_yy)
    actual_TT = sp.diff(eq_expr, u_tt)
    if second_variable == "t" and actual_TT != 0 and actual_C == 0:
        C = actual_TT
    else:
        C = actual_C

    # First derivatives
    first_var_y = u_t if second_variable == "t" else u_y
    D = sp.diff(eq_expr, u_x)
    E = sp.diff(eq_expr, first_var_y)
    
    # Remaining terms independent of derivatives of order >= 1 (except u itself)
    # Substitute all derivatives with 0 to find F*u + G
    subs_dict = {u_xx: 0, u_xy: 0, u_yx: 0, u_yy: 0, u_tt: 0, u_xt: 0, u_tx: 0, u_x: 0, first_var_y: 0}
    remainder = eq_expr.subs(subs_dict)
    
    # F is coefficient of u, G is constant term (-remainder where u=0)
    F = sp.diff(remainder, u)
    G = remainder.subs(u, 0)
    
    # Note: PDE is usually written with terms on left = 0 or equated.
    # If eq_expr represents LHS - RHS = 0, coefficients are as extracted.
    # Ensure standard sign convention (move everything to left so = 0).
    return {
        "A": sp.simplify(A),
        "B": sp.simplify(B),
        "C": sp.simplify(C),
        "D": sp.simplify(D),
        "E": sp.simplify(E),
        "F": sp.simplify(F),
        "G": sp.simplify(G),
    }
