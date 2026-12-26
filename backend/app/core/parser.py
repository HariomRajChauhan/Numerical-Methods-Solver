"""Safe mathematical expression parsing.

User input is never executed. Expressions go through SymPy's ``parse_expr``
with an explicit whitelist of symbols, functions and constants, standard plus
implicit-multiplication and ``^``-as-power transformations, and a set of
pre-parse character/size guards. Anything else raises :class:`ExpressionError`.
"""

from __future__ import annotations

import ast as pyast
import math
import re
from collections.abc import Callable, Sequence
from typing import Any

import numpy as np
import sympy as sp
from scipy.special import gamma, polygamma
from sympy.core.function import AppliedUndef
from sympy.parsing.sympy_parser import (
    convert_xor,
    eval_expr,
    implicit_multiplication_application,
    standard_transformations,
    stringify_expr,
)

from app.core.errors import EvaluationError, ExpressionError

MAX_EXPRESSION_LENGTH: int = 300
MAX_NUMERIC_LITERAL_DIGITS: int = 9
MAX_POW_EXPONENT_DIGITS: int = 3
# Numeric-magnitude guards (see _guard_numeric_explosion): exponent values up
# to 10^6 and constant results up to 10^1000 are plenty for numerical methods
# while making integer bombs impossible to express.
MAX_POW_EXPONENT_LOG10: float = 6.0
MAX_FACTORIAL_ARGUMENT: int = 1_000
MAX_EXPR_LOG10: float = 1_000.0

# standard_transformations: auto_number / auto_symbol / factorial / repeated_decimals
# implicit_multiplication_application: 2x -> 2*x, x(x+1) -> x*(x+1)
# convert_xor: x^2 -> x**2
_TRANSFORMATIONS = (*standard_transformations, implicit_multiplication_application, convert_xor)

# Characters with no place in an arithmetic expression; also the building
# blocks of every python sandbox-escape attempt. '^' stays allowed (convert_xor).
_FORBIDDEN_CHARS = frozenset("_\"'`;[]{}@#$%&|~!?\\<>=")

_INTEGER_LITERAL_RE = re.compile(r"\d+")
_POW_EXPONENT_RE = re.compile(r"(?:\*\*|\^)\s*(\d+)")
_FLOAT_MASK_RE = re.compile(r"\d+\.\d+")

# Multi-character replacements (str.maketrans is 1:1 only).
_UNICODE_SEQUENCES: tuple[tuple[str, str], ...] = (
    ("\u221a(", "sqrt("),  # square-root sign before an opening bracket
)

# Characters students often paste from word processors / other maths software.
# They are folded into their ASCII equivalents before the forbidden-char guard
# so friendly input like "4-x" typed as "4-x" (unicode minus) still works.
_UNICODE_OPERATORS = str.maketrans(
    {
        "\u2212": "-",  # minus sign
        "\u2013": "-",  # en dash
        "\u2014": "-",  # em dash
        "\u00d7": "*",  # multiplication sign
        "\u22c5": "*",  # dot operator
        "\u00b7": "*",  # middle dot
        "\u2219": "*",  # bullet operator
        "\u00f7": "/",  # division sign
        "\u2044": "/",  # fraction slash
        "\u03c0": "pi",  # greek small letter pi
        "\u00a0": " ",  # non-breaking space
    }
)

# Unicode superscript digits, e.g. x^2 written as x-superscript-two.
_SUPERSCRIPT_DIGITS = {
    "\u2070": "0",
    "\u00b9": "1",
    "\u00b2": "2",
    "\u00b3": "3",
    "\u2074": "4",
    "\u2075": "5",
    "\u2076": "6",
    "\u2077": "7",
    "\u2078": "8",
    "\u2079": "9",
}


def _normalize(text: str) -> str:
    """Fold common unicode maths notation into the ASCII the parser expects."""
    normalized = text
    for source, target in _UNICODE_SEQUENCES:
        normalized = normalized.replace(source, target)
    normalized = normalized.translate(_UNICODE_OPERATORS)
    if not any(char in _SUPERSCRIPT_DIGITS for char in normalized):
        return normalized
    out: list[str] = []
    index = 0
    length = len(normalized)
    while index < length:
        char = normalized[index]
        if char in _SUPERSCRIPT_DIGITS:
            digits: list[str] = []
            while index < length and normalized[index] in _SUPERSCRIPT_DIGITS:
                digits.append(_SUPERSCRIPT_DIGITS[normalized[index]])
                index += 1
            out.append("^" + "".join(digits))
        else:
            out.append(char)
            index += 1
    return "".join(out)

# Whitelisted elementary functions (SymPy attribute names).
_FUNCTION_NAMES: tuple[str, ...] = (
    "sin", "cos", "tan", "cot", "sec", "csc",
    "asin", "acos", "atan", "acot", "asec", "acsc",
    "sinh", "cosh", "tanh", "coth",
    "asinh", "acosh", "atanh",
    "sqrt", "cbrt", "exp", "log", "Abs", "sign",
    "floor", "ceiling", "factorial", "Min", "Max",
)

# Aliases students expect: e/pi constants, ln = natural log, log10.
_CONSTANT_NAMES: dict[str, str] = {"pi": "pi", "E": "E", "e": "E"}
_EXTRA_FUNCTIONS: dict[str, Callable[..., Any]] = {
    "abs": sp.Abs,
    "ln": sp.log,
    "log10": lambda arg: sp.log(arg, 10),
}


def _guarded_factorial(argument: Any) -> Any:
    """``factorial`` that refuses constants too large to evaluate."""
    if isinstance(argument, sp.Integer) and argument > MAX_FACTORIAL_ARGUMENT:
        raise ExpressionError(
            f"factorial() of numbers above {MAX_FACTORIAL_ARGUMENT} is not allowed.",
        )
    return sp.factorial(argument)


def _guarded_pow(base: Any, exponent: Any) -> Any:
    """``base ** exponent`` that never builds an astronomically large exact number.

    SymPy evaluates powers of exact constants eagerly, also when the constant is
    only a factor of the base (``(2x)^n``) or a term of the exponent
    (``2^(x + n)``), so both parts are inspected before the power is taken.
    """
    if not (isinstance(base, sp.Expr) and isinstance(exponent, sp.Expr)):
        return base**exponent
    constant = exponent.as_coeff_Add()[0]
    factor = base.as_coeff_Mul()[0]
    if not constant.is_Rational or abs(constant) < 10**MAX_POW_EXPONENT_DIGITS:
        size = 0.0
    else:
        size = float(abs(constant))
    if size and not base.is_number:
        raise ExpressionError(
            f"Exponent {constant} is too large (limit {MAX_POW_EXPONENT_DIGITS} digits).",
        )
    if constant.is_Rational and factor.is_Rational and factor not in (-1, 0, 1):
        digits = math.log10(max(abs(factor.p), factor.q)) * float(abs(constant))
        if digits > MAX_EXPR_LOG10:
            magnitude = abs(math.log10(abs(factor.p)) - math.log10(factor.q)) * float(abs(constant))
            if base.is_number and exponent.is_number and magnitude <= MAX_EXPR_LOG10:
                # e.g. (1 + 1/10000)^10000: a modest value with a huge exact form.
                return sp.Float(base) ** exponent
            raise ExpressionError(
                "The numeric value of this expression is far too large "
                f"(over 10^{int(MAX_EXPR_LOG10)}).",
            )
    return base**exponent


# Not typeable by users: '_' is a forbidden character.
_POW_NAME = "_nms_pow"


class _PowToGuardedCall(pyast.NodeTransformer):
    """Rewrite every ``a ** b`` into ``_nms_pow(a, b)``."""

    def visit_BinOp(self, node: pyast.BinOp) -> pyast.AST:
        self.generic_visit(node)
        if isinstance(node.op, pyast.Pow):
            return pyast.Call(
                func=pyast.Name(id=_POW_NAME, ctx=pyast.Load()),
                args=[node.left, node.right],
                keywords=[],
            )
        return node


def _build_namespace() -> tuple[dict[str, Any], dict[str, Any]]:
    """Build the (local, global) dictionaries handed to SymPy's parser.

    ``local_dict`` holds every allowed function/constant name so the parser
    never auto-symbolises them. ``global_dict`` is a minimal whitelist of the
    SymPy constructors the parser's own transformations rely on.
    """
    local_dict: dict[str, Any] = {}
    for name in _FUNCTION_NAMES:
        obj = getattr(sp, name, None)
        if obj is not None:
            local_dict[name] = obj
    local_dict.update(_EXTRA_FUNCTIONS)
    local_dict["factorial"] = _guarded_factorial
    for alias, target in _CONSTANT_NAMES.items():
        local_dict[alias] = getattr(sp, target)
    global_dict: dict[str, Any] = {
        "Symbol": sp.Symbol,
        "Integer": sp.Integer,
        "Float": sp.Float,
        "Rational": sp.Rational,
        "Add": sp.Add,
        "Mul": sp.Mul,
        "Pow": sp.Pow,
        "Tuple": sp.Tuple,
        _POW_NAME: _guarded_pow,
    }
    return local_dict, global_dict


_LOCAL_DICT, _GLOBAL_DICT = _build_namespace()


def _check_raw_text(text: str) -> None:
    """Cheap syntactic guards applied before SymPy sees the text."""
    if not text or not text.strip():
        raise ExpressionError("The expression is empty.", hint="Example: x^3 - x - 1")
    if len(text) > MAX_EXPRESSION_LENGTH:
        raise ExpressionError(
            f"The expression is too long (limit {MAX_EXPRESSION_LENGTH} characters).",
        )
    offending = sorted({ch for ch in text if ch in _FORBIDDEN_CHARS})
    if offending:
        shown = ", ".join(repr(ch) for ch in offending)
        raise ExpressionError(
            f"Unsupported character(s) in the expression: {shown}.",
            hint="Use only numbers, the variable, operators (+ - * / ^), parentheses and whitelisted functions.",
        )
    # Digits of a literal: ignore the fractional part of floats.
    for literal in _INTEGER_LITERAL_RE.findall(_FLOAT_MASK_RE.sub("", text)):
        if len(literal) > MAX_NUMERIC_LITERAL_DIGITS:
            raise ExpressionError(
                f"Number {literal} has too many digits (limit {MAX_NUMERIC_LITERAL_DIGITS}).",
            )
    for exponent in _POW_EXPONENT_RE.findall(text):
        if len(exponent) > MAX_POW_EXPONENT_DIGITS:
            raise ExpressionError(
                f"Exponent {exponent} is too large (limit {MAX_POW_EXPONENT_DIGITS} digits).",
            )


class _NumberTooLarge(Exception):
    """Internal: a constant subexpression exceeds the numeric budget."""


_NEG_INF = float("-inf")


def _log10_bound(node: pyast.AST) -> float:
    """Conservative upper bound on log10(|value|) of a numeric subexpression.

    Returns ``+inf`` for symbolic (unknown) parts, which are always allowed —
    only provably enormous constant arithmetic is rejected. Raises
    :class:`_NumberTooLarge` for constant powers/factorials past the budget.
    """
    if isinstance(node, pyast.Constant):
        value = node.value
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            return float("inf")
        if value == 0:
            return _NEG_INF
        return math.log10(abs(float(value)))
    if isinstance(node, pyast.UnaryOp) and isinstance(node.op, (pyast.USub, pyast.UAdd)):
        return _log10_bound(node.operand)
    if isinstance(node, pyast.BinOp):
        left = _log10_bound(node.left)
        right = _log10_bound(node.right)
        if isinstance(node.op, pyast.Pow):
            if math.isfinite(right) and right > MAX_POW_EXPONENT_LOG10:
                raise _NumberTooLarge(
                    "Exponents above 10^6 are not allowed in an expression.",
                )
            if left == _NEG_INF:
                return _NEG_INF
            if math.isfinite(left) and math.isfinite(right):
                exponent = math.pow(10.0, right)
                return exponent * left
            return float("inf")
        if isinstance(node.op, (pyast.Mult, pyast.FloorDiv)):
            if math.isfinite(left) and math.isfinite(right):
                return left + right
            return float("inf")
        if isinstance(node.op, (pyast.Add, pyast.Sub)):
            if math.isfinite(left) and math.isfinite(right):
                return max(left, right) + 1.0
            return float("inf")
        if isinstance(node.op, pyast.Div):
            if right == _NEG_INF:
                return float("inf")
            if math.isfinite(left) and math.isfinite(right):
                return left - right
            return float("inf")
        return float("inf")
    if isinstance(node, pyast.Call):
        callee = node.func
        if (
            isinstance(callee, pyast.Name)
            and callee.id == "factorial"
            and len(node.args) == 1
            and isinstance(node.args[0], pyast.Constant)
            and isinstance(node.args[0].value, int)
            and not isinstance(node.args[0].value, bool)
        ):
            argument = node.args[0].value
            if argument < 0:
                return float("inf")
            if argument > MAX_FACTORIAL_ARGUMENT:
                raise _NumberTooLarge(
                    f"factorial() of numbers above {MAX_FACTORIAL_ARGUMENT} is not allowed.",
                )
            return math.lgamma(argument + 1) / math.log(10)
        return float("inf")
    return float("inf")


def _guard_numeric_explosion(text: str) -> None:
    """Reject constant arithmetic that would blow up memory or CPU at parse time."""
    try:
        tree = pyast.parse(text.replace("^", "**").strip(), mode="eval")
    except (SyntaxError, ValueError, MemoryError, RecursionError):
        return  # SymPy will raise the friendly syntax error itself
    try:
        bound = _log10_bound(tree.body)
    except _NumberTooLarge as exc:
        raise ExpressionError(str(exc)) from None
    if math.isfinite(bound) and bound > MAX_EXPR_LOG10:
        raise ExpressionError(
            "The numeric value of this expression is far too large "
            f"(over 10^{int(MAX_EXPR_LOG10)}).",
        )


def _multiply_before_brackets(text: str, variables: Sequence[str]) -> str:
    """Read ``x(x - 1)`` as ``x*(x - 1)``; the parser would call ``x`` as a function."""
    names = sorted({*variables, *_CONSTANT_NAMES}, key=len, reverse=True)
    pattern = rf"(?<![A-Za-z_])({'|'.join(map(re.escape, names))})\s*\("
    return re.sub(pattern, r"\1*(", text)


def _misspelled_call(text: str, variables: Sequence[str]) -> ExpressionError | None:
    """A specific message for ``sinx`` and ``xsin(x)``, else ``None``."""
    known = {*_LOCAL_DICT, *variables}
    functions = sorted(set(_LOCAL_DICT) - set(_CONSTANT_NAMES), key=len, reverse=True)
    for word in re.findall(r"[A-Za-z]+\d*", text):
        if word in known:
            continue
        for name in functions:
            if word.startswith(name):
                rest = word[len(name) :]
                return ExpressionError(
                    f"Could not read '{word}'.",
                    hint=f"Functions need brackets: write {name}({rest}) instead of {word}.",
                )
            if word.endswith(name):
                rest = word[: -len(name)]
                return ExpressionError(
                    f"Could not read '{word}'.",
                    hint=f"Use * for products: write {rest}*{name}(...) instead of {word}(...).",
                )
    return None


def parse_expression(text: str, variables: Sequence[str] = ("x",)) -> sp.Expr:
    """Safely parse ``text`` into a SymPy expression.

    Args:
        text: Raw user expression, e.g. ``"x^2 + 2x + 1"``.
        variables: Symbol names the expression is allowed to contain.

    Returns:
        The parsed SymPy expression.

    Raises:
        ExpressionError: If the text fails any guard or is not valid math.
    """
    text = _normalize(text)
    _check_raw_text(text)
    text = _multiply_before_brackets(text, variables)
    _guard_numeric_explosion(text)
    try:
        # The two halves of SymPy's parse_expr, with powers guarded in between.
        local_dict, global_dict = dict(_LOCAL_DICT), dict(_GLOBAL_DICT)
        code = stringify_expr(text, local_dict, global_dict, _TRANSFORMATIONS)
        tree = _PowToGuardedCall().visit(pyast.parse(code.strip(), mode="eval"))
        expr = eval_expr(pyast.unparse(tree), local_dict, global_dict)
    except ExpressionError:
        raise
    except Exception as exc:  # SymPy raises a grab-bag of types for hostile input.
        raise ExpressionError(
            "Could not understand the expression.",
            hint="Check the syntax — e.g. use ^ for powers and * for products like 2*x.",
        ) from exc

    if not isinstance(expr, sp.Expr):
        raise ExpressionError("The input must be a single mathematical expression.")
    if expr.has(sp.zoo, sp.nan, sp.oo, -sp.oo):
        raise ExpressionError(
            "The expression contains an undefined constant value.",
            hint="Check for division by zero or an out-of-domain constant (e.g. log(0)).",
        )

    allowed_symbols = {sp.Symbol(name) for name in variables}
    unknown = sorted(str(symbol) for symbol in expr.free_symbols - allowed_symbols)
    if unknown:
        misspelled = _misspelled_call(text, variables)
        if misspelled is not None:
            raise misspelled
        raise ExpressionError(
            f"Unknown symbol(s): {', '.join(unknown)}.",
            hint=f"This method expects a function of {', '.join(variables)}.",
        )
    undefined = expr.atoms(AppliedUndef)
    if undefined:
        names = sorted(str(fn) for fn in undefined)
        raise ExpressionError(
            f"Unknown function(s): {', '.join(names)}.",
            hint="Only the whitelisted functions listed in the field help are allowed.",
        )
    return expr


def expr_to_latex(expr: sp.Expr) -> str:
    """Render a parsed expression as a KaTeX-compatible LaTeX string."""
    return str(sp.latex(expr))


_PIECEWISE_CONSTANT = (sp.sign, sp.floor, sp.ceiling)


def is_smooth(expr: sp.Expr) -> bool:
    """Whether ``expr`` is free of functions with corners or jumps."""
    return not expr.has(sp.Abs, sp.Min, sp.Max, *_PIECEWISE_CONSTANT)


def _abs_as_sign(argument: sp.Expr) -> sp.Expr:
    return sp.sign(argument) * argument


def differentiate(expr: sp.Expr, symbol: sp.Symbol, times: int = 1) -> sp.Expr:
    """``d^times expr / d symbol^times`` in a form that can always be evaluated.

    SymPy leaves the derivatives of ``Abs``, ``sign``, ``floor`` and ``ceiling``
    unevaluated for a general symbol. Here ``|u|`` becomes ``sign(u) u`` and the
    step functions are constants, which is the ordinary derivative everywhere
    except at the corner or jump itself.
    """
    if is_smooth(expr):
        return sp.diff(expr, symbol, times)

    def fold(pick: int) -> Callable[..., sp.Expr]:
        def combine(*args: sp.Expr) -> sp.Expr:
            total = args[0]
            for item in args[1:]:
                total = (total + item + pick * _abs_as_sign(total - item)) / 2
            return total

        return combine

    rewritten = expr.replace(sp.Max, fold(1)).replace(sp.Min, fold(-1))
    rewritten = rewritten.replace(sp.Abs, _abs_as_sign)
    constants = {atom: sp.Dummy() for atom in rewritten.atoms(*_PIECEWISE_CONSTANT)}
    derivative = sp.diff(rewritten.xreplace(constants), symbol, times)
    return derivative.xreplace({dummy: atom for atom, dummy in constants.items()})


def parse_function(
    text: str,
    variables: Sequence[str] = ("x",),
    *,
    strict: bool = True,
) -> Callable[..., Any]:
    """Parse and lambdify in one step (the common case for solvers)."""
    return make_function(parse_expression(text, variables), variables, strict=strict)


def _numeric_factorial(value: Any) -> Any:
    return gamma(np.asarray(value, dtype=float) + 1.0)


# Functions NumPy lacks. The last two appear in the derivative of factorial(x).
_NUMERIC_FUNCTIONS: dict[str, Callable[..., Any]] = {
    "factorial": _numeric_factorial,
    "gamma": gamma,
    "polygamma": polygamma,
}


def _point_text(variables: Sequence[str], args: Sequence[Any]) -> str:
    return ", ".join(f"{name}={arg!r}" for name, arg in zip(variables, args, strict=True))


def _to_real(value: Any) -> Any:
    """Convert a raw result to a float array; non-real entries become ``nan``."""
    array = np.asarray(value)
    if np.iscomplexobj(array):
        return np.where(array.imag == 0, array.real, np.nan)
    try:
        return array.astype(float)
    except OverflowError:  # an exact integer beyond the float range
        return np.asarray(np.nan)


def make_function(
    expr: sp.Expr,
    variables: Sequence[str] = ("x",),
    *,
    strict: bool = True,
) -> Callable[..., Any]:
    """Lambdify a SymPy expression into a NumPy-backed callable.

    Args:
        expr: Parsed expression.
        variables: Bound symbol order.
        strict: When ``True`` (default) non-finite results raise
            :class:`EvaluationError`; otherwise ``nan`` is returned (used for
            plot sampling across domain gaps).

    Returns:
        A callable mirroring ``variables``' arity; scalar in → float out,
        array in → ``numpy.ndarray`` out.
    """
    try:
        raw = sp.lambdify(variables, expr, modules=[_NUMERIC_FUNCTIONS, "numpy"])
    except NotImplementedError as exc:
        raise ExpressionError(
            "This expression, or a derivative the method needs, cannot be evaluated numerically.",
            hint="Use a method that needs no derivative, or a simpler expression.",
        ) from exc

    def wrapped(*args: Any) -> Any:
        if len(args) != len(variables):
            raise TypeError(f"Expected {len(variables)} argument(s), got {len(args)}")
        with np.errstate(divide="ignore", invalid="ignore", over="ignore"):
            try:
                value = raw(*args)
            except (ArithmeticError, ValueError, TypeError) as exc:
                if strict:
                    raise EvaluationError(
                        f"The expression is undefined at {_point_text(variables, args)}.",
                        hint="Check the domain — e.g. no division by zero, no log of a negative number.",
                    ) from exc
                value = np.nan
        array = _to_real(value)
        if strict and not np.all(np.isfinite(array)):
            point = _point_text(variables, args)
            raise EvaluationError(
                f"The expression is undefined at {point} (result is not a finite number).",
                hint="Check the domain — e.g. division by zero or a root of a negative number.",
            )
        if array.ndim == 0:
            return float(array)
        return array

    return wrapped
