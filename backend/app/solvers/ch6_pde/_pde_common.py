"""Shared building blocks for Chapter 6 PDE solvers.

Exact rational parsing, safe parsing of PDE coefficients and safe parsing of a
whole PDE equation. User text only ever reaches SymPy through
:func:`app.core.parser.parse_expression`; never call ``sympy.parse_expr`` or
``sympify`` on it directly, because both evaluate the text as Python.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass
from fractions import Fraction
from typing import Any

import sympy as sp

from app.core.errors import ExpressionError, InvalidInputError
from app.core.parser import make_function, parse_expression
from app.solvers._common import format_num

ScalarFunction = Callable[..., Any]


def parse_rational(val: Any) -> Fraction:
    """Parse a numeric input or string into an exact fractions.Fraction.

    Supports floats (e.g. 0.1 -> 1/10), strings like '1/3', ints, etc.
    """
    if isinstance(val, Fraction):
        return val
    if isinstance(val, int):
        return Fraction(val, 1)
    try:
        if isinstance(val, float):
            return Fraction(val).limit_denominator(1_000_000)
        if isinstance(val, str):
            numerator, slash, denominator = val.partition("/")
            if slash:
                return Fraction(int(numerator.strip()), int(denominator.strip()))
            return Fraction(val.strip())
    except (ValueError, OverflowError, ZeroDivisionError) as exc:
        raise InvalidInputError(f"Cannot parse '{val}' as an exact rational number.") from exc
    raise InvalidInputError(f"Invalid numeric input: {val}")


def tidy(expr: sp.Expr) -> sp.Expr:
    """``simplify`` for expressions small enough that it is sure to be quick.

    SymPy's simplify can run for minutes on nested or high-degree input, and a
    running solver thread cannot be stopped, so larger input is left as it is.
    """
    degrees = [abs(power.exp) for power in expr.atoms(sp.Pow) if power.exp.is_Integer]
    if sp.count_ops(expr) > 30 or max(degrees, default=0) > 8:
        return expr
    return sp.simplify(expr)


def table_num(value: float | None, decimals: int) -> str | None:
    """Plain-text number for table cells (``format_num`` returns LaTeX)."""
    if value is None:
        return None
    if value != 0 and (abs(value) < 1e-4 or abs(value) >= 10.0 ** (decimals + 4)):
        return f"{value:.{max(decimals, 1)}e}"
    return f"{value:.{decimals}f}"


def bracketed(value: float, decimals: int) -> str:
    """LaTeX number, in brackets when negative so it can follow an operator."""
    text = format_num(value, decimals)
    return rf"\left({text}\right)" if value < 0 else text


def compact(value: float, decimals: int) -> str:
    """LaTeX number without trailing zeros, for coefficients: 0.4, not 0.400000."""
    text = format_num(value, decimals)
    return text.rstrip("0").rstrip(".") if "." in text and "10^" not in text else text


def numeric_function(text: str, *variables: str) -> ScalarFunction:
    """Safely compile a user formula in ``variables`` for numbers and arrays."""
    return make_function(parse_expression(text, variables), variables)


def _require_real(expr: sp.Expr, text: str) -> sp.Expr:
    if expr.has(sp.I):
        raise InvalidInputError(f"'{text}' is not real-valued.")
    return expr


def parse_pde_coefficient(text: str, label: str, second_variable: str = "y") -> sp.Expr:
    """Parse one PDE coefficient, a function of x and the second variable."""
    try:
        expr = parse_expression(text, variables=("x", second_variable))
    except ExpressionError as exc:
        raise InvalidInputError(f"Coefficient {label}: {exc.message}", hint=exc.hint) from exc
    return _require_real(expr, text)


# ---------------------------------------------------------------------------
# Whole-equation parsing
# ---------------------------------------------------------------------------

# The safe parser rejects '_' and splits multi-letter names, so each derivative
# is swapped for a single-letter placeholder before parsing. Text that already
# contains a placeholder is rejected, so users can never address one directly.
_U_XX, _U_XS, _U_SS, _U_X, _U_S = "ξ", "ζ", "η", "κ", "θ"
_PLACEHOLDERS = (_U_XX, _U_XS, _U_SS, _U_X, _U_S)

# u_xx, u_{xx} and the bare form uxx.
_DERIVATIVE_RE = re.compile(
    r"u\s*_\s*(?:\{\s*(?P<braced>[A-Za-z]+)\s*\}|(?P<plain>[A-Za-z]+))(?![A-Za-z0-9])"
    r"|(?<![A-Za-z])u(?P<bare>[xyt]{1,2})(?![A-Za-z0-9])"
)

_EQUATION_HINT = "Example: u_xx + 2*u_xy + 3*u_yy = 0 (or u_tt = 4*u_xx with second variable t)."


@dataclass(frozen=True)
class PdeCoefficients:
    """Coefficients of A u_xx + B u_xs + C u_ss + D u_x + E u_s + F u + G = 0.

    ``s`` is the second independent variable (y or t). ``linearity`` is
    ``linear``, ``semilinear`` (only lower-order terms are nonlinear) or
    ``quasilinear`` (A, B or C depend on u or its first derivatives). D, E, F
    and G are ``None`` unless the equation is linear.
    """

    A: sp.Expr
    B: sp.Expr
    C: sp.Expr
    D: sp.Expr | None
    E: sp.Expr | None
    F: sp.Expr | None
    G: sp.Expr | None
    linearity: str


def _placeholder_for(suffix: str, second_variable: str) -> str:
    """Map a derivative suffix such as ``xx`` or ``tx`` to its placeholder."""
    name = f"u_{suffix}"
    if len(suffix) > 2:
        raise InvalidInputError(
            f"{name} is of order {len(suffix)}; only second-order PDEs can be classified."
        )
    foreign = sorted(set(suffix) - {"x", second_variable})
    if foreign:
        other = "t" if second_variable == "y" else "y"
        hint = (
            f"Set the second independent variable to {other}."
            if foreign == [other]
            else _EQUATION_HINT
        )
        raise InvalidInputError(
            f"{name} does not match the chosen variables x and {second_variable}.", hint=hint
        )
    if len(suffix) == 1:
        return _U_X if suffix == "x" else _U_S
    if suffix == "xx":
        return _U_XX
    return _U_SS if suffix == second_variable * 2 else _U_XS


def extract_pde_coefficients(eq_str: str, second_variable: str = "y") -> PdeCoefficients:
    """Safely parse a second-order PDE and extract its coefficients.

    Derivatives may be written u_xx, u_{xx} or uxx (likewise u_xy/u_yx, u_tt,
    u_x, ...). Text without '=' is read as ``expression = 0``.

    Raises:
        InvalidInputError: If the text is not a valid second-order PDE in x and
            ``second_variable``, or is nonlinear in its second derivatives.
    """
    if any(char in eq_str for char in _PLACEHOLDERS):
        raise InvalidInputError("The equation contains an unsupported symbol.", hint=_EQUATION_HINT)
    left, equals, right = eq_str.partition("=")
    if "=" in right:
        raise InvalidInputError("The equation must contain a single '='.", hint=_EQUATION_HINT)

    def swap(match: re.Match[str]) -> str:
        suffix = match["braced"] or match["plain"] or match["bare"]
        return f"({_placeholder_for(suffix, second_variable)})"

    def parse_side(text: str) -> sp.Expr:
        names = ("x", second_variable, "u", *_PLACEHOLDERS)
        try:
            expr = parse_expression(_DERIVATIVE_RE.sub(swap, text), variables=names)
        except ExpressionError as exc:
            # The parser's own hint would list the internal placeholders.
            raise InvalidInputError(
                f"Could not read the equation: {exc.message}", hint=_EQUATION_HINT
            ) from exc
        return _require_real(expr, text.strip())

    equation = parse_side(left) - (parse_side(right) if equals else sp.Integer(0))

    u, u_xx, u_xs, u_ss, u_x, u_s = sp.symbols(("u", *_PLACEHOLDERS))
    second = (u_xx, u_xs, u_ss)
    unknowns = {u, u_x, u_s}

    a, b, c = (tidy(sp.diff(equation, symbol)) for symbol in second)
    leading_symbols = a.free_symbols | b.free_symbols | c.free_symbols
    if leading_symbols & set(second):
        raise InvalidInputError(
            "The equation is nonlinear in its second derivatives, so it cannot be classified "
            "with B^2 - 4AC."
        )

    lower = equation.subs(dict.fromkeys(second, 0))
    d, e, f = (tidy(sp.diff(lower, symbol)) for symbol in (u_x, u_s, u))
    if leading_symbols & unknowns:
        linearity = "quasilinear"
    elif (d.free_symbols | e.free_symbols | f.free_symbols) & unknowns:
        linearity = "semilinear"
    else:
        g = tidy(lower.subs(dict.fromkeys(unknowns, 0)))
        return PdeCoefficients(a, b, c, d, e, f, g, "linear")
    return PdeCoefficients(a, b, c, None, None, None, None, linearity)
