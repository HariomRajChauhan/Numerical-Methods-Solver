"""Shared problem model and helpers for the Chapter 5 boundary value solvers.

Private module (leading underscore) so the auto-loader skips it. It holds the
BVP input schema and validation, the SymPy linearity test, the ``solve_bvp``
reference used only for comparisons, the common error/plot helpers and the one
implementation of the shooting-versus-finite-difference comparison toggle.
"""

from __future__ import annotations

import importlib
import math
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

import numpy as np
import sympy as sp

from app.core.errors import InvalidInputError
from app.core.models import DataTable, InputField, PlotPayload, SelectOption
from app.core.parser import differentiate, expr_to_latex, make_function, parse_expression
from app.solvers._common import (
    boolean_field,
    format_num,
    function_field,
    number_field,
    precision_field,
    tolerance_field,
)
from app.solvers.ch3_interpolation._interp import targets_field
from app.solvers.ch5_ode._ivp import MAX_SYMBOLIC_OPS, Study
from app.solvers.ch5_ode._targets import check_targets

OdeFunction = Callable[[float, float, float], float]
ExactFunction = Callable[[float], float]

X, Y, Z = sp.symbols("x y z")
MAX_N: int = 2_000
MAX_SUBTABS: int = 100
MAX_BC_ITERATIONS: int = 100
FLAT_RELATIVE: float = 1e-14
_LINEAR_FLAT_RELATIVE: float = 1e-3
CONDITION_BASELINE_FACTOR: float = 0.4
CONDITION_WARN_FACTOR: float = 10.0
REFERENCE_MAX_NODES: int = 1_000
REFERENCE_TOLERANCE: float = 1e-6
REFERENCE_BUDGET_SECONDS: float = 0.5
REFERENCE_CACHE_LIMIT: int = 32

DIRICHLET = "dirichlet"
ROBIN = "robin"


class _ReferenceTimeout(Exception):
    """The bounded SciPy comparison run used its wall-clock budget."""


_REFERENCE_CACHE: dict[tuple[Any, ...], tuple[ReferenceSolution | None, str | None]] = {}


# ---------------------------------------------------------------------------
# Data containers
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class Linearity:
    """The coefficients of ``y'' = p(x) y' + q(x) y + r(x)`` when linear."""

    p: ExactFunction
    q: ExactFunction
    r: ExactFunction
    p_expr: sp.Expr
    q_expr: sp.Expr
    r_expr: sp.Expr

    @property
    def latex(self) -> str:
        """The equation in coefficient form, for exam-style working."""
        return (
            rf"p(x) = {expr_to_latex(self.p_expr)},\quad "
            rf"q(x) = {expr_to_latex(self.q_expr)},\quad "
            rf"r(x) = {expr_to_latex(self.r_expr)}"
        )


@dataclass(frozen=True)
class BVP:
    """A validated two-point boundary value problem ``y'' = f(x, y, y')``."""

    expr: sp.Expr
    f: OdeFunction
    f_y: OdeFunction | None
    f_z: OdeFunction | None
    a: float
    b: float
    alpha: float
    bc_right: str
    beta: float | None
    kappa: float | None
    gamma: float | None
    n: int
    h: float
    tolerance: float
    max_iterations: int
    decimals: int
    exact: ExactFunction | None
    targets: list[float]
    linearity: Linearity | None = None
    initial_guess: ExactFunction | None = None
    notices: list[str] = field(default_factory=list)

    @property
    def right_latex(self) -> str:
        """The right boundary condition in KaTeX form."""
        if self.bc_right == DIRICHLET:
            beta = format_num(float(self.beta or 0.0), self.decimals)
            return rf"y({format_num(self.b, self.decimals)}) = {beta}"
        kappa = format_num(float(self.kappa or 0.0), self.decimals)
        gamma = format_num(float(self.gamma or 0.0), self.decimals)
        return (
            rf"y'({format_num(self.b, self.decimals)}) + "
            rf"{kappa}y({format_num(self.b, self.decimals)}) = {gamma}"
        )

    @property
    def expected_right_value(self) -> float:
        """The value the right-hand boundary residual must reach (zero)."""
        return 0.0

    def residual(self, y_b: float, z_b: float) -> float:
        """The signed right-boundary residual at ``x = b``."""
        if self.bc_right == DIRICHLET:
            return y_b - float(self.beta or 0.0)
        return z_b + float(self.kappa or 0.0) * y_b - float(self.gamma or 0.0)


@dataclass(frozen=True)
class ReferenceSolution:
    """A dense SciPy ``solve_bvp`` solution, used only for comparisons."""

    sample: Callable[[float], float | None]
    slope: float | None
    label: str = "reference (SciPy solve_bvp)"


@dataclass(frozen=True)
class CompareEntry:
    """One row of the shared shooting-versus-finite-difference comparison."""

    name: str
    status: str
    xs: list[float]
    ys: list[float]
    max_error: float | None
    cost: str
    color: str


@dataclass
class BVPComparison:
    """The table and overlay plot produced by :func:`compare_methods`."""

    table: DataTable | None = None
    plot: PlotPayload | None = None
    notices: list[str] = field(default_factory=list)


# ---------------------------------------------------------------------------
# Schema and validation
# ---------------------------------------------------------------------------


def bvp_schema(
    *extra: InputField,
    default_h: float = 0.1,
    default_tolerance: float = 1e-6,
    default_max_iterations: int = 20,
) -> list[InputField]:
    """The input form shared by both boundary value methods.

    Shooting adds its slope guesses/update rule through ``extra``; finite
    differences adds its optional initial guess the same way.
    """
    return [
        function_field(
            key="function",
            label="Second-order equation y'' = f(x, y, y')",
            variable="x, y, z",
            placeholder="y",
            help=(
                "Right-hand side of y'' = f(x, y, y'). Use x for the independent "
                "variable, y for the unknown and z for y'."
            ),
        ),
        number_field("a", "Left endpoint a", 0.0),
        number_field("b", "Right endpoint b", 1.0),
        number_field("alpha", "Left boundary value y(a)", 0.0),
        InputField(
            key="bc_right",
            label="Right boundary condition",
            type="select",
            required=True,
            default=DIRICHLET,
            options=[
                SelectOption(value=DIRICHLET, label="Dirichlet: y(b) = beta"),
                SelectOption(value=ROBIN, label="Robin: y'(b) + kappa y(b) = gamma"),
            ],
            help="Choose Dirichlet, or Robin (Neumann is kappa = 0).",
        ),
        number_field(
            "beta",
            "Right boundary value beta (Dirichlet)",
            1.0,
            required=False,
            help="Required when the right condition is Dirichlet.",
        ),
        number_field(
            "kappa",
            "Robin coefficient kappa",
            0.0,
            required=False,
            help="Required when the right condition is Robin; kappa = 0 is Neumann.",
        ),
        number_field(
            "gamma",
            "Robin right-hand side gamma",
            1.0,
            required=False,
            help="Required when the right condition is Robin.",
        ),
        InputField(
            key="step_mode",
            label="Grid specification",
            type="select",
            required=True,
            default="step",
            options=[
                SelectOption(value="step", label="Step size h"),
                SelectOption(value="steps", label="Number of subintervals N"),
            ],
            help="Give h directly or ask for N equal subintervals.",
        ),
        number_field("h", "Step size h", default_h, required=False),
        InputField(
            key="n",
            label="Number of subintervals N",
            type="integer",
            required=True,
            default=10,
            min=2,
            max=MAX_N,
            help=f"Used when the grid is specified by N (minimum 2, maximum {MAX_N}).",
        ),
        tolerance_field(
            default=default_tolerance,
            help="Shooting: |miss| < tolerance. Finite difference: max|delta| < tolerance.",
        ),
        InputField(
            key="max_iterations",
            label="Maximum shots / Newton iterations",
            type="max_iterations",
            required=True,
            default=default_max_iterations,
            min=1,
            max=MAX_BC_ITERATIONS,
            help=f"Safety cap, between 1 and {MAX_BC_ITERATIONS}.",
        ),
        function_field(
            key="exact_solution",
            label="Exact solution y(x) (optional)",
            variable="x",
            placeholder="sinh(x)/sinh(1)",
            required=False,
            help="When given, error columns and the observed order use this exact curve.",
        ),
        targets_field(
            required=False,
            label="Target x values (optional)",
            help="Extra x values at which to report the interpolated solution.",
        ),
        boolean_field(
            "compare",
            "Compare with the other BVP method",
            False,
            help="Run both boundary value solvers on this problem and overlay them.",
        ),
        boolean_field(
            "verify_with_scipy",
            "Verify with SciPy solve_bvp (bounded)",
            False,
            help=(
                "Compute a dense SciPy reference. It is skipped by default, or when the "
                "grid is close to resonance, and is capped by nodes, tolerance and time."
            ),
        ),
        *extra,
        precision_field(),
    ]


def _finite(value: Any, label: str) -> float:
    """Coerce ``value`` to a finite float or raise a student-friendly 400."""
    try:
        result = float(value)
    except (TypeError, ValueError) as exc:
        raise InvalidInputError(f"'{label}' must be a finite number.") from exc
    if not math.isfinite(result):
        raise InvalidInputError(f"'{label}' must be a finite number.")
    return result


def _optional(value: Any, label: str) -> float | None:
    """Return ``None`` for a missing optional number, otherwise :func:`_finite`."""
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    return _finite(value, label)


def _derivative(expr: sp.Expr, symbol: sp.Symbol) -> OdeFunction | None:
    """Lambdify ``df/dsymbol``, returning ``None`` if SymPy cannot differentiate."""
    try:
        derivative = differentiate(expr, symbol)
        return make_function(derivative, ("x", "y", "z"), strict=False)
    except Exception:  # pragma: no cover - exotic expressions only
        return None


def analyze_linearity(expr: sp.Expr) -> Linearity | None:
    """Extract ``p, q, r`` from ``y'' = p y' + q y + r``, or return ``None``.

    The problem is linear exactly when the three second/second/mixed derivatives
    with respect to ``(y, z)`` simplify to zero. Undecided simplifications and
    expressions over the symbolic budget are treated as nonlinear, the safe side.
    """
    try:
        if sp.count_ops(expr) > MAX_SYMBOLIC_OPS:
            return None
        checks = (sp.diff(expr, Y, 2), sp.diff(expr, Z, 2), sp.diff(expr, Y, Z))
        for derivative in checks:
            if sp.count_ops(derivative) > MAX_SYMBOLIC_OPS:
                return None
            simplified = sp.simplify(derivative)
            if sp.count_ops(simplified) > MAX_SYMBOLIC_OPS:
                return None
            if simplified != 0 and simplified.is_zero is not True:
                return None
        raw = (sp.diff(expr, Z), sp.diff(expr, Y), expr.subs({Y: 0, Z: 0}))
        coefficients: list[sp.Expr] = []
        for item in raw:
            simplified = sp.simplify(item)
            if sp.count_ops(simplified) > MAX_SYMBOLIC_OPS or not simplified.free_symbols <= {X}:
                return None
            coefficients.append(simplified)
        p_expr, q_expr, r_expr = coefficients
        return Linearity(
            p=make_function(p_expr, ("x",), strict=False),
            q=make_function(q_expr, ("x",), strict=False),
            r=make_function(r_expr, ("x",), strict=False),
            p_expr=p_expr,
            q_expr=q_expr,
            r_expr=r_expr,
        )
    except Exception:  # pragma: no cover - any symbolic failure means "nonlinear"
        return None


def prepare_bvp(inputs: dict[str, Any]) -> BVP:
    """Parse and validate the inputs shared by both boundary value methods.

    Raises:
        InvalidInputError: For malformed expressions or invalid parameters.
            Every mathematical breakdown (flat miss, singular system, blow-up)
            is reported by the solver as an HTTP-200 ``failed`` response instead.
    """
    text = inputs.get("function")
    if not text:
        raise InvalidInputError("The equation y'' = f(x, y, y') is required.")
    expr = parse_expression(str(text), ("x", "y", "z"))
    f = make_function(expr, ("x", "y", "z"), strict=False)

    a = _finite(inputs.get("a", 0.0), "a")
    b = _finite(inputs.get("b", 1.0), "b")
    if b <= a:
        raise InvalidInputError(
            f"The right endpoint b = {b:g} must be greater than a = {a:g}.",
            hint="Give an interval [a, b] with positive length.",
        )
    alpha = _finite(inputs.get("alpha", 0.0), "alpha")

    kind = str(inputs.get("bc_right") or DIRICHLET).strip().lower()
    if kind not in {DIRICHLET, ROBIN}:
        raise InvalidInputError(
            f"Unknown right boundary condition '{kind}'.",
            hint="Choose 'dirichlet' or 'robin'.",
        )
    beta = _optional(inputs.get("beta"), "beta")
    kappa = _optional(inputs.get("kappa"), "kappa")
    gamma = _optional(inputs.get("gamma"), "gamma")
    if kind == DIRICHLET and beta is None:
        raise InvalidInputError(
            "The Dirichlet right condition y(b) = beta needs a value for beta.",
            hint="Enter beta, or choose the Robin condition instead.",
        )
    if kind == ROBIN and (kappa is None or gamma is None):
        missing = "kappa" if kappa is None else "gamma"
        raise InvalidInputError(
            f"The Robin right condition needs a value for {missing}.",
            hint="Enter both kappa and gamma (kappa = 0 gives a Neumann condition).",
        )

    tolerance = _finite(inputs.get("tolerance", 1e-6), "tolerance")
    if tolerance <= 0:
        raise InvalidInputError("The tolerance must be positive.")
    max_iterations = int(_finite(inputs.get("max_iterations", 20), "max_iterations"))
    if not 1 <= max_iterations <= MAX_BC_ITERATIONS:
        raise InvalidInputError(
            f"The maximum number of shots/iterations must be between 1 and {MAX_BC_ITERATIONS}."
        )
    decimals = int(_finite(inputs.get("decimal_precision", 6), "decimal_precision"))

    notices: list[str] = []
    mode = str(inputs.get("step_mode", "step"))
    if mode == "steps":
        n = int(_finite(inputs.get("n", 10), "n"))
        if not 2 <= n <= MAX_N:
            raise InvalidInputError(f"N must be between 2 and {MAX_N}.")
        h = (b - a) / n
    else:
        h_input = _finite(inputs.get("h", 0.1), "h")
        if h_input <= 0:
            raise InvalidInputError("The step size h must be positive.", hint="Use h > 0.")
        n = round((b - a) / h_input)
        if n < 2:
            raise InvalidInputError(
                "The step size h is too large: at least two subintervals are needed.",
                hint="Choose h <= (b - a)/2 or use the N mode.",
            )
        if n > MAX_N:
            raise InvalidInputError(f"The step size h needs more than {MAX_N} subintervals.")
        h = (b - a) / n
        if not math.isclose(n * h_input, b - a, rel_tol=1e-9, abs_tol=1e-12):
            notices.append(
                f"h = {h_input:g} did not divide [a, b] exactly; N = {n} with "
                f"h = {h:g} was used instead."
            )

    exact: ExactFunction | None = None
    if inputs.get("exact_solution"):
        exact_expr = parse_expression(str(inputs["exact_solution"]), ("x",))
        exact = make_function(exact_expr, ("x",), strict=False)

    initial_guess: ExactFunction | None = None
    if inputs.get("y0"):
        guess_expr = parse_expression(str(inputs["y0"]), ("x",))
        initial_guess = make_function(guess_expr, ("x",), strict=False)

    targets = [
        _finite(value, "targets") for value in (inputs.get("targets") or [])
    ]
    check_targets(targets, a, b)
    s1 = _optional(inputs.get("s1"), "s1")
    s2 = _optional(inputs.get("s2"), "s2")
    if s1 is not None and s2 is not None and s1 == s2:
        raise InvalidInputError(
            "The two shooting guesses must be different.",
            hint="Choose distinct slopes, for example s1 = 0 and s2 = 1.",
        )

    return BVP(
        expr=expr,
        f=f,
        f_y=_derivative(expr, Y),
        f_z=_derivative(expr, Z),
        a=a,
        b=b,
        alpha=alpha,
        bc_right=kind,
        beta=beta,
        kappa=kappa,
        gamma=gamma,
        n=n,
        h=h,
        tolerance=tolerance,
        max_iterations=max_iterations,
        decimals=decimals,
        exact=exact,
        targets=targets,
        linearity=analyze_linearity(expr),
        initial_guess=initial_guess,
        notices=notices,
    )


# ---------------------------------------------------------------------------
# Reference solution and error helpers
# ---------------------------------------------------------------------------


def condition_baseline(n: int) -> float:
    """The condition number of a normal second-difference matrix on ``n`` intervals."""
    return max(1.0, CONDITION_BASELINE_FACTOR * float(n) * float(n))


def condition_warning_threshold(n: int) -> float:
    """A condition number above this value is reported as close to resonance."""
    return CONDITION_WARN_FACTOR * condition_baseline(n)


def _reference_key(
    bvp: BVP, slope_guess: float | None, high_condition: bool
) -> tuple[Any, ...]:
    """A hashable cache key; ``BVP`` itself holds lists and cannot be hashed."""
    return (
        str(bvp.expr),
        bvp.a,
        bvp.b,
        bvp.alpha,
        bvp.bc_right,
        bvp.beta,
        bvp.kappa,
        bvp.gamma,
        bvp.n,
        slope_guess,
        high_condition,
    )


def _compute_reference(
    bvp: BVP, *, slope_guess: float | None = None
) -> tuple[ReferenceSolution | None, str | None]:
    """Run one bounded SciPy comparison and report why it was skipped, if skipped."""
    try:
        from scipy.integrate import solve_bvp as scipy_solve_bvp
    except ImportError:  # pragma: no cover - scipy is a required dependency
        return None, None

    deadline = time.perf_counter() + REFERENCE_BUDGET_SECONDS
    mesh = np.linspace(bvp.a, bvp.b, max(21, min(4 * bvp.n + 1, 201)))
    right_target = (
        float(bvp.beta or 0.0)
        if bvp.bc_right == DIRICHLET
        else float(bvp.alpha)
    )
    default_slope = (right_target - bvp.alpha) / (bvp.b - bvp.a)
    candidates = (
        [slope_guess]
        if slope_guess is not None
        else [default_slope, 0.0, -default_slope]
    )
    timed_out = False

    def check_budget() -> None:
        if time.perf_counter() >= deadline:
            raise _ReferenceTimeout

    def rhs(x: Any, state: Any) -> np.ndarray:
        check_budget()
        values = [
            bvp.f(float(t), float(y), float(z))
            for t, y, z in zip(x, state[0], state[1], strict=True)
        ]
        return np.vstack([state[1], np.asarray(values, dtype=float)])

    def boundary(left: np.ndarray, right: np.ndarray) -> np.ndarray:
        check_budget()
        if bvp.bc_right == DIRICHLET:
            return np.array([left[0] - bvp.alpha, right[0] - float(bvp.beta or 0.0)])
        return np.array(
            [
                left[0] - bvp.alpha,
                right[1] + float(bvp.kappa or 0.0) * right[0] - float(bvp.gamma or 0.0),
            ]
        )

    for slope in candidates:
        if time.perf_counter() >= deadline:
            timed_out = True
            break
        y_guess = bvp.alpha + slope * (mesh - bvp.a)
        z_guess = np.full_like(mesh, slope)
        try:
            solution = scipy_solve_bvp(
                rhs,
                boundary,
                mesh,
                np.vstack([y_guess, z_guess]),
                tol=REFERENCE_TOLERANCE,
                max_nodes=REFERENCE_MAX_NODES,
            )
        except _ReferenceTimeout:
            timed_out = True
            break
        except Exception:
            continue
        if not solution.success:
            continue

        def sample(x: float, sol: Any = solution) -> float | None:
            try:
                value = float(np.asarray(sol.sol(x))[0])
            except Exception:
                return None
            return value if math.isfinite(value) else None

        return ReferenceSolution(sample=sample, slope=slope), None

    if timed_out:
        return None, (
            f"SciPy reference skipped: {REFERENCE_BUDGET_SECONDS:g}s wall-clock budget "
            f"expired (max_nodes={REFERENCE_MAX_NODES}, tol={REFERENCE_TOLERANCE:g})."
        )
    return None, "SciPy reference unavailable for this problem under the bounded settings."


def reference_solution(
    bvp: BVP,
    *,
    slope_guess: float | None = None,
    condition_number: float | None = None,
    note_sink: list[str] | None = None,
) -> ReferenceSolution | None:
    """A bounded, cached dense SciPy ``solve_bvp`` solution, used only on request.

    Args:
        bvp: The validated problem.
        slope_guess: Optional initial slope, useful for finding a second
            solution of a nonlinear problem from a different starting profile.
        condition_number: Condition number of the main solve; a value above the
            resonance warning threshold skips SciPy before any work starts.
        note_sink: Optional list that receives a skip/timeout note for the API.
    """
    threshold = condition_warning_threshold(bvp.n)
    high_condition = condition_number is not None and condition_number > threshold
    if high_condition:
        note = (
            f"SciPy reference skipped: cond = {condition_number:.3g} exceeds the "
            f"warning threshold {threshold:.3g} for N = {bvp.n}."
        )
        if note_sink is not None:
            note_sink.append(note)
        return None

    key = _reference_key(bvp, slope_guess, high_condition)
    cached = _REFERENCE_CACHE.get(key)
    if cached is not None:
        solution, cached_note = cached
        if cached_note is not None and note_sink is not None:
            note_sink.append(cached_note)
        return solution

    solution, computed_note = _compute_reference(bvp, slope_guess=slope_guess)
    _REFERENCE_CACHE[key] = (solution, computed_note)
    if len(_REFERENCE_CACHE) > REFERENCE_CACHE_LIMIT:
        _REFERENCE_CACHE.pop(next(iter(_REFERENCE_CACHE)))
    if computed_note is not None and note_sink is not None:
        note_sink.append(computed_note)
    return solution


def reference_label(bvp: BVP) -> str:
    """The label used for curves and tables that are not the user's exact y."""
    return "Exact y(x)" if bvp.exact is not None else "Reference (SciPy solve_bvp)"


def reference_at(
    bvp: BVP, x: float, reference: ReferenceSolution | None
) -> float | None:
    """The exact (or reference) y at ``x``, guarded against domain failures."""
    if bvp.exact is not None:
        try:
            value = float(bvp.exact(x))
        except Exception:
            value = float("nan")
        return value if math.isfinite(value) else None
    if reference is None:
        return None
    return reference.sample(x)


def error_series(
    bvp: BVP, xs: list[float], ys: list[float], reference: ReferenceSolution | None
) -> tuple[list[float | None], list[float | None]]:
    """Return ``(exact/reference values, errors)`` aligned with ``xs``."""
    values = [reference_at(bvp, x, reference) for x in xs]
    errors = [
        None if value is None else abs(y - value) for y, value in zip(ys, values, strict=True)
    ]
    return values, errors


def max_error(errors: list[float | None]) -> float | None:
    """The largest finite error in a series, or ``None`` when there is none."""
    finite = [value for value in errors if value is not None and math.isfinite(value)]
    return max(finite) if finite else None


StepRunner = Callable[[BVP, int], "tuple[list[float], list[float], bool]"]


def step_study(
    bvp: BVP,
    runner: StepRunner,
    *,
    reference: ReferenceSolution | None = None,
    label: str = "grid",
) -> Study:
    """A shared N, 2N, 4N refinement study using the Chapter 5 ``Study`` shape.

    ``runner`` receives the problem and a subinterval count and returns
    ``(xs, ys, ok)``; the error is the maximum deviation from the exact or SciPy
    reference over the returned nodes.
    """
    ref = reference
    if ref is None and bvp.exact is None:
        return Study(notices=["The refinement study needs an exact or reference solution."])
    rows: list[list[Any]] = []
    errors: list[float] = []
    hs: list[float] = []
    for factor in (1, 2, 4):
        n = bvp.n * factor
        xs, ys, ok = runner(bvp, n)
        if not ok or len(xs) < 2:
            return Study(notices=["The refinement study stopped because a run failed."])
        values, deviations = error_series(bvp, xs, ys, ref)
        del values
        error = max_error(deviations)
        if error is None:
            return Study(notices=["The refinement study has no usable reference values."])
        rows.append(
            [
                label if factor == 1 else f"{label}/{factor}",
                format_num(n, 0),
                format_num((bvp.b - bvp.a) / n, bvp.decimals),
                format_num(error, bvp.decimals),
            ]
        )
        errors.append(error)
        hs.append((bvp.b - bvp.a) / n)
    order_rows: list[list[Any]] = []
    for index in range(1, len(errors)):
        if errors[index - 1] > 0.0 and errors[index] > 0.0:
            order = math.log(errors[index - 1] / errors[index]) / math.log(2.0)
            order_rows.append([f"N vs {2**index}N", format_num(order, max(bvp.decimals, 3))])
    study = DataTable(
        title="Grid refinement study",
        columns=["Run", "N", "h", "Max |error|"],
        rows=rows,
    )
    orders = (
        DataTable(title="Observed order of accuracy", columns=["Comparison", "p"], rows=order_rows)
        if order_rows
        else None
    )
    return Study(table=study, orders=orders, hs=hs, errors=errors)


def interpolate_targets(
    bvp: BVP, xs: list[float], ys: list[float], targets: list[float] | None = None
) -> list[float]:
    """Linearly interpolate the computed solution at the requested target x."""
    if len(xs) < 2:
        return [float("nan") for _ in (targets if targets is not None else bvp.targets)]
    axis_x, axis_y = xs, ys
    if xs[0] > xs[-1]:
        axis_x, axis_y = xs[::-1], ys[::-1]
    return [float(np.interp(x, axis_x, axis_y)) for x in (targets or bvp.targets)]


def targets_table(
    bvp: BVP,
    targets: list[float],
    values: list[float],
    reference: ReferenceSolution | None,
    decimals: int,
    *,
    label: str = "y (interpolated)",
) -> DataTable:
    """The shared interpolated target table for both boundary value methods."""
    exact_values = [reference_at(bvp, x, reference) for x in targets]
    rows: list[list[Any]] = []
    for x, value, exact_value in zip(targets, values, exact_values, strict=True):
        row: list[Any] = [format_num(x, decimals), format_num(value, decimals)]
        if exact_value is not None:
            row += [format_num(exact_value, decimals), format_num(abs(value - exact_value), decimals)]
        rows.append(row)
    columns = (
        ["Target x", label, reference_label(bvp), "|error|"]
        if any(value is not None for value in exact_values)
        else ["Target x", label]
    )
    return DataTable(title="Values at the target x", columns=columns, rows=rows)


def summary_table(
    bvp: BVP,
    values: list[tuple[str, Any]],
    decimals: int,
) -> DataTable:
    """A two-column summary built from labelled quantities."""
    return DataTable(
        title="Result summary",
        columns=["Quantity", "Value"],
        rows=[
            [
                label,
                format_num(value, decimals)
                if isinstance(value, int | float) and not isinstance(value, bool)
                else str(value),
            ]
            for label, value in values
        ],
    )


def flat_miss(previous: float, current: float, *, linear: bool = False) -> bool:
    """Is the miss function insensitive to the slope?

    Secants use the strict ``1e-14`` relative rule. Linear problems additionally
    use a looser test because RK4 discretisation error can hide an exactly flat
    (resonant) miss at a coarse grid.
    """
    relative = FLAT_RELATIVE if not linear else _LINEAR_FLAT_RELATIVE
    scale = max(1.0, abs(previous), abs(current))
    return not math.isfinite(current) or abs(current - previous) <= relative * scale


FLAT_MISS_MESSAGE = (
    "The slope has no effect on the right boundary value; choose different guesses, "
    "or the problem may have no solution (resonance)."
)


# ---------------------------------------------------------------------------
# Plot helpers
# ---------------------------------------------------------------------------

_FINAL_COLOR = "#2563eb"
_EXACT_COLOR = "#16a34a"
_BOUNDARY_COLOR = "#dc2626"


def boundary_markers(bvp: BVP) -> list[dict[str, Any]]:
    """Plotly markers for the two imposed boundary values."""
    return [
        {
            "type": "scatter",
            "mode": "markers",
            "name": "y(a) = alpha",
            "x": [bvp.a],
            "y": [bvp.alpha],
            "marker": {"size": 10, "color": _BOUNDARY_COLOR, "symbol": "diamond"},
            "xaxis": "x",
            "yaxis": "y",
        },
        {
            "type": "scatter",
            "mode": "markers",
            "name": "right boundary",
            "x": [bvp.b],
            "y": [
                float(bvp.beta)
                if bvp.bc_right == DIRICHLET and bvp.beta is not None
                else float(bvp.gamma or 0.0)
            ],
            "marker": {"size": 10, "color": _BOUNDARY_COLOR, "symbol": "square"},
            "xaxis": "x",
            "yaxis": "y",
        },
    ]


def exact_curve(bvp: BVP, reference: ReferenceSolution | None, points: int = 300) -> dict[str, Any]:
    """The dashed exact/reference curve, shared by both method plots."""
    grid = np.linspace(bvp.a, bvp.b, points)
    return {
        "type": "scatter",
        "mode": "lines",
        "name": reference_label(bvp),
        "x": grid.tolist(),
        "y": [reference_at(bvp, float(x), reference) for x in grid],
        "line": {"color": _EXACT_COLOR, "dash": "dash"},
        "xaxis": "x",
        "yaxis": "y",
    }


def two_panel_layout(title: str, *, second_title: str, logarithmic: bool = False) -> dict[str, Any]:
    """The project's standard two-panel Plotly layout."""
    second: dict[str, Any] = {
        "title": {"text": second_title},
        "domain": [0.56, 1.0],
        "anchor": "y2",
    }
    if logarithmic:
        second["type"] = "log"
    return {
        "title": {"text": title},
        "grid": {"rows": 1, "columns": 2, "pattern": "independent"},
        "xaxis": {"title": {"text": "x"}, "domain": [0.0, 0.44]},
        "yaxis": {"title": {"text": "y"}, "domain": [0.0, 1.0]},
        "xaxis2": second,
        "yaxis2": {
            "title": {"text": "miss phi(s)" if not logarithmic else "|delta|"},
            "anchor": "x2",
            **({"type": "log"} if logarithmic else {}),
        },
        "legend": {"orientation": "h", "y": -0.18},
    }


# ---------------------------------------------------------------------------
# Comparison (implemented once, shared by both methods)
# ---------------------------------------------------------------------------


def _compare_entry(
    bvp: BVP,
    name: str,
    run: Any,
    kind: str,
    color: str,
    reference: ReferenceSolution | None,
) -> CompareEntry:
    """Build a comparison row from a shooting or finite-difference run."""
    status = str(getattr(run, "status", "failed"))
    xs = list(getattr(run, "xs", []))
    ys = list(getattr(run, "ys", []))
    errors = error_series(bvp, xs, ys, reference) if xs and ys else ([], [])
    error = max_error(errors[1]) if errors[1] else None
    if kind == "shooting":
        shots = len(getattr(run, "shots", []))
        cost = f"{shots} shots x {bvp.n} RK4 steps x 4 f-evaluations"
    else:
        solves = int(getattr(run, "linear_solves", 0))
        iterations = int(getattr(run, "newton_iterations", 0))
        cost = f"{solves} tridiagonal solve(s)" if solves else f"{iterations} Newton iteration(s)"
    return CompareEntry(name, status, xs, ys, error, cost, color)


def compare_methods(
    bvp: BVP,
    *,
    shooting_run: Any | None = None,
    fd_run: Any | None = None,
    reference: ReferenceSolution | None = None,
) -> BVPComparison:
    """Run/compare both BVP methods and build the shared table and overlay.

    A failing method still appears in the table with its status; it never breaks
    the comparison. Each solver passes its own completed run so it is not run
    twice; the other run is produced here lazily. The SciPy reference is built
    once by the caller only when verification was requested.
    """
    notices: list[str] = []
    entries: list[CompareEntry] = []
    shooting_name = "Boundary Value Problems (Shooting)"
    fd_name = "Boundary Value Problems (Finite Difference)"

    if shooting_run is None:
        try:
            module = importlib.import_module("app.solvers.ch5_ode._shooting")
            shooting_run = module.run_shooting(bvp, s1=0.0, s2=1.0, update="secant")
        except Exception as exc:  # pragma: no cover - defensive comparison
            notices.append(f"Shooting could not be compared: {exc}.")

    if fd_run is None:
        try:
            module = importlib.import_module("app.solvers.ch5_ode._fdm")
            fd_run = module.run_fd(bvp, bvp.n)
        except ImportError:
            fd_run = None
            notices.append(
                "Finite differences are not implemented yet: the comparison table keeps "
                "shooting and marks finite differences as 'unavailable'. Both methods "
                "will appear here when that solver lands."
            )
        except Exception as exc:  # pragma: no cover - defensive comparison
            notices.append(f"Finite differences could not be compared: {exc}.")

    if shooting_run is not None:
        entries.append(
            _compare_entry(bvp, shooting_name, shooting_run, "shooting", _FINAL_COLOR, reference)
        )
    if fd_run is not None:
        entries.append(_compare_entry(bvp, fd_name, fd_run, "fd", "#f59e0b", reference))
    else:
        entries.append(CompareEntry(fd_name, "unavailable", [], [], None, "—", "#94a3b8"))

    rows: list[list[Any]] = [
        [
            entry.name,
            entry.status,
            format_num(entry.max_error, bvp.decimals) if entry.max_error is not None else "n/a",
            entry.cost,
        ]
        for entry in entries
    ]
    table = DataTable(
        title="Method comparison",
        columns=["Method", "Status", "Max error (exact or SciPy reference)", "Cost"],
        rows=rows,
    )

    traces: list[dict[str, Any]] = []
    for entry in entries:
        if not entry.xs:
            continue
        traces.append(
            {
                "type": "scatter",
                "mode": "lines+markers",
                "name": entry.name,
                "x": entry.xs,
                "y": entry.ys,
                "line": {"color": entry.color},
                "marker": {"size": 4, "color": entry.color},
                "xaxis": "x",
                "yaxis": "y",
            }
        )
    if reference is not None or bvp.exact is not None:
        traces.append(exact_curve(bvp, reference))
    layout = {
        "title": {"text": "BVP methods: shooting vs finite differences"},
        "xaxis": {"title": {"text": "x"}},
        "yaxis": {"title": {"text": "y"}},
        "legend": {"orientation": "h", "y": -0.18},
    }
    return BVPComparison(table=table, plot=PlotPayload(traces=traces, layout=layout), notices=notices)


__all__ = [
    "BVP",
    "DIRICHLET",
    "FLAT_MISS_MESSAGE",
    "MAX_N",
    "ROBIN",
    "BVPComparison",
    "CompareEntry",
    "ReferenceSolution",
    "analyze_linearity",
    "boundary_markers",
    "bvp_schema",
    "compare_methods",
    "condition_baseline",
    "condition_warning_threshold",
    "error_series",
    "exact_curve",
    "flat_miss",
    "interpolate_targets",
    "max_error",
    "prepare_bvp",
    "reference_at",
    "reference_label",
    "reference_solution",
    "step_study",
    "summary_table",
    "targets_table",
    "two_panel_layout",
]
