"""Finite Difference Approximations for PDEs (Syllabus 6.2)."""

from __future__ import annotations

import math
from collections.abc import Callable
from typing import Any

import sympy as sp

from app.core.errors import EvaluationError, InvalidInputError
from app.core.models import (
    Chapter,
    DataTable,
    ErrorInfo,
    InputField,
    LabeledLatex,
    MethodExample,
    MethodMeta,
    PlotPayload,
    SelectOption,
    SolveResponse,
    SolverLimits,
    SolveStatus,
    Step,
)
from app.core.parser import make_function, parse_expression
from app.core.registry import register
from app.solvers._common import (
    boolean_field,
    format_num,
    function_field,
    number_field,
    precision_field,
)
from app.solvers.ch6_pde._pde_common import table_num
from app.solvers.ch6_pde._stencils import (
    Stencil,
    get_stencil_preset,
    leading_error,
    node_label,
    stencil_formula_latex,
)

SOURCE_OPTIONS = [
    SelectOption(value="function", label="Function u(x, y) with evaluation point & step"),
    SelectOption(value="grid", label="Tabulated grid data u[i,j]"),
]

VAR_OPTIONS = [
    SelectOption(value="y", label="Second spatial variable y"),
    SelectOption(value="t", label="Time variable t"),
]

TEMPLATE_OPTIONS = [
    SelectOption(value="none", label="None (standard derivatives only)"),
    SelectOption(value="laplace", label="Laplace Equation (u_xx + u_yy = 0)"),
    SelectOption(value="poisson", label="Poisson Equation (u_xx + u_yy = f)"),
    SelectOption(value="heat", label="Heat Equation (u_t = alpha * u_xx)"),
    SelectOption(value="crank_nicolson", label="Crank-Nicolson Heat Equation"),
    SelectOption(value="wave", label="Wave Equation (u_tt = c^2 * u_xx)"),
]


def _index_field(key: str, label: str, help: str) -> InputField:
    return InputField(
        key=key, label=label, type="integer", required=False, default=1, min=0, help=help
    )


META = MethodMeta(
    id="fd_approximations",
    chapter=Chapter.CH6_PDE,
    variables=["x", "y", "t"],
    name="Finite Difference Approximations for PDEs",
    summary="Derive and apply finite difference stencils for partial derivatives, measure errors, and assemble PDE templates.",
    theory=(
        "Finite difference methods approximate partial derivatives by evaluating function values "
        "at discrete grid points based on Taylor series expansions.\n\n"
        "Using exact rational weight engines (solving Taylor moment conditions), forward, backward, "
        "and central stencils are derived with rigorous truncation error bounds and order of accuracy.\n\n"
        "Discretized PDE templates (Laplace, Poisson, explicit/implicit heat, and wave equations) "
        "replace differential operators with these stencils to yield linear algebraic equations or marching schemes."
    ),
    formulas=[
        LabeledLatex(label="Central First Derivative", latex=r"\frac{\partial u}{\partial x} \approx \frac{u_{i+1,j} - u_{i-1,j}}{2h}"),
        LabeledLatex(label="Central Second Derivative", latex=r"\frac{\partial^2 u}{\partial x^2} \approx \frac{u_{i+1,j} - 2u_{i,j} + u_{i-1,j}}{h^2}"),
        LabeledLatex(label="Five-Point Laplacian", latex=r"\nabla^2 u \approx \frac{u_{i+1,j} + u_{i-1,j} + u_{i,j+1} + u_{i,j-1} - 4u_{i,j}}{h^2}"),
    ],
    pseudocode=(
        "FiniteDifferenceApproximations(source, h, k):\n"
        "    generate exact weights via fd_weights(offsets, order)\n"
        "    evaluate stencils on function or grid data\n"
        "    compute absolute/relative errors and truncation order\n"
        "    assemble chosen PDE template update formula"
    ),
    input_schema=[
        InputField(
            key="source",
            label="Input source",
            type="select",
            required=True,
            default="function",
            options=list(SOURCE_OPTIONS),
        ),
        function_field(
            key="function",
            label="Function u(x, y) or u(x, t)",
            variable="x, y, t",
            placeholder="x^3 * y",
            required=False,
            help="Used in function mode.",
        ),
        InputField(
            key="grid",
            label="Grid values u[i,j]",
            type="matrix",
            required=False,
            default=[[0.6561, 0.9, 1.1979], [0.729, 1.0, 1.331], [0.8019, 1.1, 1.4641]],
            rows=3,
            cols=3,
            help="Used in grid mode. Columns are x nodes (i); rows are y or t nodes (j), increasing downwards.",
        ),
        _index_field("grid_i", "Grid column i", "x index of the node, counted from 0 (grid mode)."),
        _index_field("grid_j", "Grid row j", "y or t index of the node, counted from 0 (grid mode)."),
        number_field("x0", "Evaluation point x0", 1.0, required=False),
        number_field("y0", "Evaluation point y0 / t0", 1.0, required=False),
        number_field("h", "Step size h (x)", 0.1, required=False, help="h > 0"),
        number_field("k", "Step size k (y or t)", 0.1, required=False, help="k > 0"),
        InputField(
            key="second_variable",
            label="Second variable label",
            type="select",
            required=True,
            default="y",
            options=list(VAR_OPTIONS),
        ),
        InputField(
            key="pde_template",
            label="PDE Template",
            type="select",
            required=True,
            default="none",
            options=list(TEMPLATE_OPTIONS),
        ),
        number_field("alpha", "Thermal diffusivity alpha", 1.0, required=False, help="For heat equations."),
        number_field("wave_c", "Wave speed c", 1.0, required=False, help="For wave equation."),
        boolean_field("step_study", "Perform step-size study (h, h/2, h/4)", default=True),
        precision_field(),
    ],
    examples=[
        MethodExample(
            name="Cubic Function Derivative Stencils (u = x^3*y)",
            description="Evaluate forward, backward, and central stencils at (1, 1) with h=0.1, k=0.1.",
            inputs={
                "source": "function",
                "function": "x^3 * y",
                "x0": 1.0,
                "y0": 1.0,
                "h": 0.1,
                "k": 0.1,
                "second_variable": "y",
                "pde_template": "none",
                "step_study": True,
            },
        ),
        MethodExample(
            name="Heat Equation Explicit Template (Bender-Schmidt)",
            description="Assemble heat equation explicit discretization and stability number r = alpha*k/h^2.",
            inputs={
                "source": "function",
                "function": "exp(-t/2)*sin(x)",
                "x0": 0.5,
                "y0": 0.5,
                "h": 0.1,
                "k": 0.005,
                "second_variable": "t",
                "pde_template": "heat",
                "alpha": 0.5,
            },
        ),
        MethodExample(
            name="Tabulated grid (3x3)",
            description="Derivatives at the centre node of a table of u values with h = k = 0.1.",
            inputs={
                "source": "grid",
                "grid": [[0.6561, 0.9, 1.1979], [0.729, 1.0, 1.331], [0.8019, 1.1, 1.4641]],
                "grid_i": 1,
                "grid_j": 1,
                "h": 0.1,
                "k": 0.1,
                "second_variable": "y",
                "pde_template": "laplace",
            },
        ),
    ],
)


# u at the node (di, dj) steps from the evaluation point; None where undefined.
Sampler = Callable[[float, float], float | None]


def _function_expression(text: str, second: str) -> sp.Expr:
    """Parse u(x, s); the second variable may be written as either y or t."""
    expr = parse_expression(text, variables=("x", "y", "t"))
    other = sp.Symbol("t" if second == "y" else "y")
    if expr.has(other):
        if expr.has(sp.Symbol(second)):
            raise InvalidInputError("Use only one of y and t in u.")
        expr = expr.subs(other, sp.Symbol(second))
    return expr


def _function_sampler(expr: sp.Expr, second: str, x0: float, y0: float, h: float, k: float) -> Sampler:
    u = make_function(expr, ("x", second))

    def sample(di: float, dj: float) -> float | None:
        try:
            return float(u(x0 + di * h, y0 + dj * k))
        except EvaluationError:
            return None

    return sample


def _grid_sampler(grid: list[list[float]], i: int, j: int) -> Sampler:
    if j >= len(grid) or i >= len(grid[0]):
        raise InvalidInputError(
            f"Node (i, j) = ({i}, {j}) is outside the {len(grid[0])}x{len(grid)} grid.",
            hint="Indices are counted from 0: i is the column, j is the row.",
        )

    def sample(di: float, dj: float) -> float | None:
        column, row = i + int(di), j + int(dj)
        if 0 <= row < len(grid) and 0 <= column < len(grid[0]):
            return grid[row][column]
        return None

    return sample


def _apply(stencil: Stencil, sample: Sampler, axis: str, step: float) -> float | None:
    """Evaluate a 1D stencil along x or the second variable."""
    total = 0.0
    for weight, offset in zip(stencil.weights, stencil.offsets, strict=True):
        if weight == 0:
            continue
        value = sample(offset, 0) if axis == "x" else sample(0, offset)
        if value is None:
            return None
        total += float(weight) * value
    return total / step**stencil.derivative_order


def _exact_derivative(
    expr: sp.Expr, second: str, x0: float, y0: float, nx: int, ny: int
) -> float | None:
    """Exact partial derivative at the point, or ``None`` where it does not exist."""
    x, s = sp.Symbol("x", real=True), sp.Symbol(second, real=True)
    derivative = expr.subs({sp.Symbol("x"): x, sp.Symbol(second): s})
    try:
        for symbol, count in ((x, nx), (s, ny)):
            if count:
                derivative = sp.diff(derivative, symbol, count)
        value = float(derivative.subs({x: x0, s: y0}).evalf())
    except Exception:  # SymPy raises a grab-bag of types at singular points.
        return None
    return value if math.isfinite(value) else None


def _step_study(
    sample: Sampler, exact: float, h: float, decimals: int
) -> tuple[DataTable | None, float | None]:
    """Central u_xx at h, h/2 and h/4 with the order observed between halvings."""
    stencil = get_stencil_preset("central_2")
    rows: list[list[Any]] = []
    previous: float | None = None
    order: float | None = None
    for factor in (1.0, 0.5, 0.25):
        step = h * factor
        nodes = [sample(factor * offset, 0) for offset in stencil.offsets]
        values = [value for value in nodes if value is not None]
        if len(values) < len(nodes):
            return None, None
        approx = sum(float(w) * v for w, v in zip(stencil.weights, values, strict=True)) / step**2
        error = abs(approx - exact)
        # Below this floor the error is cancellation noise, not truncation error.
        floor = 1e-15 * max(1e-300, *(abs(value) for value in values)) / step**2
        observed = "-"
        if error <= 4 * floor:
            observed, previous = "round-off", None
        else:
            if previous is not None:
                order = math.log2(previous / error)
                observed = f"{order:.3f}"
            previous = error
        rows.append(
            [f"h = {step:g}", table_num(approx, decimals), table_num(error, decimals), observed]
        )
    table = DataTable(
        title="Step-Size Convergence Study (central u_xx)",
        columns=["Step Size", "Approximation", "Absolute Error", "Observed Order"],
        rows=rows,
    )
    return table, order


def _template_summary(
    template: str, h: float, k: float, alpha: float, wave_c: float
) -> dict[str, Any] | None:
    """Update formula and stability verdict of the chosen PDE discretisation."""
    if template == "none":
        return None
    if template == "heat":
        r = alpha * k / h**2
        stable = r <= 0.5
        return {
            "template": "Bender-Schmidt Explicit Heat Equation",
            "update_formula": f"u_{{i,j+1}} = {r:.3f}*u_{{i-1,j}} + (1 - {2 * r:.3f})*u_{{i,j}} + {r:.3f}*u_{{i+1,j}}",
            "r = alpha*k/h^2": r,
            "stable": stable,
            "stability": f"{'Stable' if stable else 'Unstable'} (r = {r:.3f} {'<=' if stable else '>'} 0.5)",
        }
    if template == "crank_nicolson":
        r = alpha * k / h**2
        return {
            "template": "Crank-Nicolson Implicit Heat Equation",
            "update_formula": f"-(r/2)*u_{{i-1,j+1}} + (1+r)*u_{{i,j+1}} - (r/2)*u_{{i+1,j+1}} = (r/2)*u_{{i-1,j}} + (1-r)*u_{{i,j}} + (r/2)*u_{{i+1,j}} (r = {r:.3f})",
            "r = alpha*k/h^2": r,
            "stable": True,
            "stability": "Unconditionally stable",
        }
    if template == "wave":
        lam = wave_c * k / h
        stable = lam <= 1.0
        return {
            "template": "Explicit Wave Equation",
            "update_formula": f"u_{{i,j+1}} = 2(1 - lambda^2)u_{{i,j}} + lambda^2(u_{{i+1,j}} + u_{{i-1,j}}) - u_{{i,j-1}} (lambda = {lam:.3f})",
            "lambda = c*k/h": lam,
            "stable": stable,
            "stability": f"{'Stable' if stable else 'Unstable'} (lambda = {lam:.3f} {'<=' if stable else '>'} 1.0)",
        }
    poisson = template == "poisson"
    source = " - h^2 * f_{i,j}" if poisson else ""
    if math.isclose(h, k):
        update = f"u_{{i,j}} = (u_{{i+1,j}} + u_{{i-1,j}} + u_{{i,j+1}} + u_{{i,j-1}}{source}) / 4"
    else:
        update = (
            f"u_{{i,j}} = (u_{{i+1,j}} + u_{{i-1,j}} + beta*(u_{{i,j+1}} + u_{{i,j-1}}){source}) "
            f"/ (2*(1 + beta)) (beta = (h/k)^2 = {(h / k) ** 2:.4g})"
        )
    return {
        "template": f"{'Poisson' if poisson else 'Laplace'} Equation 5-Point Stencil",
        "update_formula": update,
        "stable": True,
        "stability": "Elliptic with source term" if poisson else "Elliptic steady-state (direct/iterative solver)",
    }


def _molecule_plot(
    template: str, second: str, h: float, k: float, *, alpha: float, wave_c: float
) -> PlotPayload:
    """Draw the grid molecule of the chosen scheme with the weight of every node."""
    # (di, dj) -> weight; None marks a node that is used without a fixed weight.
    nodes: dict[tuple[int, int], float | None]
    unknown = (0, 1)
    if template == "heat":
        r = alpha * k / h**2
        title = "Bender-Schmidt molecule (weights on the known level j)"
        nodes = {(0, 1): 1.0, (-1, 0): r, (0, 0): 1 - 2 * r, (1, 0): r}
    elif template == "crank_nicolson":
        r = alpha * k / h**2
        title = "Crank-Nicolson molecule (level j+1 = left side, level j = right side)"
        nodes = {
            (-1, 1): -r / 2, (0, 1): 1 + r, (1, 1): -r / 2,
            (-1, 0): r / 2, (0, 0): 1 - r, (1, 0): r / 2,
        }
    elif template == "wave":
        square = (wave_c * k / h) ** 2
        title = "Explicit wave molecule (weights on the known levels)"
        nodes = {
            (0, 1): 1.0, (-1, 0): square, (0, 0): 2 * (1 - square), (1, 0): square, (0, -1): -1.0,
        }
    elif template == "none" and second == "t":
        title = "Grid nodes used by the difference formulas"
        nodes = {(di, dj): None for dj in (-1, 0, 1) for di in (-1, 0, 1)}
        unknown = (0, 0)
    else:
        beta = (h / k) ** 2
        title = "Five-point Laplacian molecule (weights times h^2)"
        nodes = {(0, 0): -2 * (1 + beta), (-1, 0): 1.0, (1, 0): 1.0, (0, -1): beta, (0, 1): beta}
        unknown = (0, 0)
    labels = [
        f"u({'i' if not di else f'i{di:+d}'}, {'j' if not dj else f'j{dj:+d}'})"
        + ("" if weight is None else f": {weight:.4g}")
        for (di, dj), weight in nodes.items()
    ]
    return PlotPayload(
        traces=[
            {
                "type": "scatter",
                "mode": "markers+text",
                "name": "Stencil molecule",
                "x": [di for di, _ in nodes],
                "y": [dj for _, dj in nodes],
                "text": labels,
                "textposition": "top center",
                "marker": {
                    "size": 12,
                    "color": ["#dc2626" if node == unknown else "#3b82f6" for node in nodes],
                },
            }
        ],
        layout={
            "title": title,
            "xaxis": {"title": "x offset (steps)", "range": [-1.5, 1.5]},
            "yaxis": {"title": f"{second} offset (steps)", "range": [-1.5, 1.5]},
        },
    )


def _stencil_row(symbol: str, scheme: str, stencil: Stencil, axis: str, step: str) -> list[Any]:
    """Formula-table row generated from the exact weights."""
    constant, p = leading_error(stencil.offsets, stencil.weights, stencil.derivative_order)

    def power(exponent: int) -> str:
        return step if exponent == 1 else f"{step}^{exponent}"

    weights = ", ".join(str(weight) for weight in stencil.weights)
    return [
        symbol,
        scheme,
        f"[{weights}] / {power(stencil.derivative_order)}",
        f"({constant}) * {power(stencil.accuracy)} * u_{axis * p}",
        str(stencil.accuracy),
    ]


@register(META)
def solve(inputs: dict[str, Any], limits: SolverLimits) -> SolveResponse:
    del limits
    second = str(inputs["second_variable"])
    template = str(inputs["pde_template"])
    decimals = int(inputs["decimal_precision"])
    h, k = float(inputs["h"]), float(inputs["k"])
    x0, y0 = float(inputs["x0"]), float(inputs["y0"])
    if h <= 0 or k <= 0:
        raise InvalidInputError("Step sizes h and k must be positive.")
    if inputs["alpha"] <= 0 or inputs["wave_c"] <= 0:
        raise InvalidInputError("The diffusivity alpha and the wave speed c must be positive.")

    warnings: list[str] = []
    expr: sp.Expr | None = None
    if inputs["source"] == "grid":
        i, j = int(inputs["grid_i"]), int(inputs["grid_j"])
        sample = _grid_sampler(inputs["grid"], i, j)
        where = f"node (i, j) = ({i}, {j})"
    else:
        if not inputs["function"]:
            raise InvalidInputError("Enter a function u, or switch the input source to grid data.")
        expr = _function_expression(inputs["function"], second)
        sample = _function_sampler(expr, second, x0, y0, h, k)
        where = f"(x, {second}) = ({x0:g}, {y0:g})"
        if sample(0, 0) is None:
            raise EvaluationError(
                f"u is undefined at {where}.", hint="Choose a point inside the domain of u."
            )

    # name -> (symbol, scheme, stencil, axis, step size, step name)
    ss = second * 2
    schemes: dict[str, tuple[str, str, Stencil, str, float, str]] = {
        "u_x_forward": ("u_x", "Forward", get_stencil_preset("forward_1"), "x", h, "h"),
        "u_x_backward": ("u_x", "Backward", get_stencil_preset("backward_1"), "x", h, "h"),
        "u_x_central": ("u_x", "Central", get_stencil_preset("central_1"), "x", h, "h"),
        "u_xx_central": ("u_xx", "Central", get_stencil_preset("central_2"), "x", h, "h"),
        f"u_{second}_forward": (f"u_{second}", "Forward", get_stencil_preset("forward_1"), second, k, "k"),
        f"u_{second}_central": (f"u_{second}", "Central", get_stencil_preset("central_1"), second, k, "k"),
        f"u_{ss}_central": (f"u_{ss}", "Central", get_stencil_preset("central_2"), second, k, "k"),
    }

    steps = [
        Step(
            title="Taylor series",
            latex=r"u(x \pm h) = u(x) \pm h u'(x) + \frac{h^2}{2} u''(x) \pm \frac{h^3}{6} u'''(x) + \dots",
            note="Combining these expansions so that unwanted terms cancel gives the stencil weights.",
        )
    ]
    formula_rows: list[list[Any]] = []
    # name -> (symbol, scheme, approximation, exact value, order)
    values: dict[str, tuple[str, str, float | None, float | None, int]] = {}

    for name, (symbol, scheme, stencil, axis, step, step_name) in schemes.items():
        approx = _apply(stencil, sample, axis, step)
        m = stencil.derivative_order
        exact = None
        if expr is not None:
            exact = _exact_derivative(expr, second, x0, y0, *((m, 0) if axis == "x" else (0, m)))
        values[name] = (symbol, scheme, approx, exact, stencil.accuracy)
        formula_rows.append(_stencil_row(symbol, scheme, stencil, axis, step_name))
        if approx is not None:
            nodes = [
                (offset, sample(offset, 0) if axis == "x" else sample(0, offset))
                for offset, weight in zip(stencil.offsets, stencil.weights, strict=True)
                if weight != 0
            ]
            steps.append(
                Step(
                    title=f"{scheme} difference for {symbol}",
                    latex=f"{stencil_formula_latex(stencil, axis, step_name)} = {format_num(approx, decimals)}",
                    note=", ".join(
                        f"u({node_label(offset, axis)}) = {value:.{max(decimals, 1)}g}"
                        for offset, value in nodes
                        if value is not None
                    ),
                )
            )

    corners = [(sign_x * sign_y, sample(sign_x, sign_y)) for sign_x in (1, -1) for sign_y in (1, -1)]
    known = [sign * value for sign, value in corners if value is not None]
    mixed = f"u_x{second}"
    values[mixed] = (
        mixed,
        "Central",
        sum(known) / (4.0 * h * k) if len(known) == len(corners) else None,
        None if expr is None else _exact_derivative(expr, second, x0, y0, 1, 1),
        2,
    )
    formula_rows.append([mixed, "Central", "[1, -1, -1, 1] / (4*h*k)", "O(h^2 + k^2)", "2"])

    # The Laplacian only makes sense for two space variables.
    if second == "y":
        _, _, approx_xx, exact_xx, _ = values["u_xx_central"]
        _, _, approx_yy, exact_yy, _ = values["u_yy_central"]
        values["laplacian"] = (
            "Laplacian",
            "5-Point",
            None if approx_xx is None or approx_yy is None else approx_xx + approx_yy,
            None if exact_xx is None or exact_yy is None else exact_xx + exact_yy,
            2,
        )
        formula_rows.append(["Laplacian", "5-Point", "u_xx + u_yy (central)", "O(h^2 + k^2)", "2"])

    if all(approx is None for _, _, approx, _, _ in values.values()):
        raise EvaluationError(
            f"No difference formula can be evaluated at {where}.",
            hint="Use a smaller step, another point, or a larger grid.",
        )
    missing = [f"{symbol} ({scheme.lower()})" for symbol, scheme, approx, _, _ in values.values() if approx is None]
    if missing:
        warnings.append(f"Not computed because a neighbouring value of u is unavailable: {', '.join(missing)}.")
    if expr is not None:
        no_exact = sorted({symbol for symbol, _, _, exact, _ in values.values() if exact is None})
        if no_exact:
            warnings.append(f"No exact derivative is available at {where} for: {', '.join(no_exact)}.")

    error_rows: list[list[Any]] = []
    for symbol, scheme, approx, exact, accuracy in values.values():
        row: list[Any] = [symbol, scheme, table_num(approx, decimals)]
        if expr is not None:
            error = None if approx is None or exact is None else abs(approx - exact)
            relative = None if error is None or not exact else 100 * error / abs(exact)
            row += [table_num(number, decimals) for number in (exact, error, relative)]
        error_rows.append([*row, str(accuracy)])
    error_columns = ["Exact Value", "Absolute Error", "Relative Error (%)"] if expr is not None else []

    tables = [
        DataTable(
            title="Standard Finite Difference Stencils",
            columns=["Derivative", "Scheme", "Formula / Weights", "Leading Truncation Error", "Order"],
            rows=formula_rows,
        ),
        DataTable(
            title="Derivative Approximation Errors" if expr is not None else "Derivative Approximations",
            columns=["Derivative", "Scheme", "Approximation", *error_columns, "Order"],
            rows=error_rows,
        ),
    ]
    observed_order: float | None = None
    exact_uxx = values["u_xx_central"][3]
    if inputs["step_study"] and exact_uxx is not None:
        study, observed_order = _step_study(sample, exact_uxx, h, decimals)
        if study is not None:
            tables.append(study)

    summary = _template_summary(template, h, k, float(inputs["alpha"]), float(inputs["wave_c"]))
    expected = {"heat": "t", "crank_nicolson": "t", "wave": "t", "laplace": "y", "poisson": "y"}
    if template in expected and expected[template] != second:
        warnings.append(
            f"The chosen PDE template uses x and {expected[template]}; "
            f"set the second variable to {expected[template]} to match it."
        )
    if summary is not None and not summary["stable"]:
        warnings.append(f"{summary['template']}: {summary['stability']}. Reduce k or increase h.")

    plot = _molecule_plot(
        template, second, h, k, alpha=float(inputs["alpha"]), wave_c=float(inputs["wave_c"])
    )

    # Flat on purpose: the answer panel and the PDF show one value per key.
    result: dict[str, Any] = {name: approx for name, (_, _, approx, _, _) in values.items()}
    if expr is not None:
        result |= {f"exact_{symbol.lower()}": exact for symbol, _, _, exact, _ in values.values()}
    if summary is not None:
        result |= summary

    return SolveResponse(
        method=META.id,
        status=SolveStatus.CONVERGED,
        result=result,
        steps=steps,
        tables=tables,
        plot=plot,
        errors=ErrorInfo(order_of_convergence=observed_order),
        warnings=warnings,
    )
