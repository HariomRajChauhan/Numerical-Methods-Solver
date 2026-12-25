"""Classification of Second-Order Partial Differential Equations (Syllabus 6.1)."""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import sympy as sp

from app.core.errors import InvalidInputError
from app.core.models import (
    Chapter,
    DataTable,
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
from app.core.parser import make_function
from app.core.registry import register
from app.solvers._common import (
    failed_response,
    format_num,
    number_field,
    precision_field,
)
from app.solvers.ch6_pde._pde_common import (
    PdeCoefficients,
    extract_pde_coefficients,
    parse_pde_coefficient,
    table_num,
    tidy,
)

MODE_OPTIONS = [
    SelectOption(value="coefficients", label="Coefficients (A, B, C, ...)"),
    SelectOption(value="equation", label="PDE Equation (e.g. u_xx + 2*u_xy + 3*u_yy = 0)"),
]

VAR_OPTIONS = [
    SelectOption(value="y", label="Second spatial variable y"),
    SelectOption(value="t", label="Time variable t"),
]

META = MethodMeta(
    id="pde_classification",
    chapter=Chapter.CH6_PDE,
    variables=["x", "y", "t"],
    name="Classification of PDEs",
    summary="Classify a second-order partial differential equation as elliptic, parabolic, or hyperbolic from its discriminant.",
    theory=(
        "A second-order linear PDE in two independent variables has the general form:\n"
        "  A u_xx + B u_xy + C u_yy + D u_x + E u_y + F u + G = 0.\n\n"
        "The classification is determined by the discriminant Delta = B^2 - 4AC:\n"
        "  * Delta < 0: Elliptic (e.g., Laplace / Poisson equation, steady-state equilibrium)\n"
        "  * Delta = 0: Parabolic (e.g., Heat / diffusion equation, transient progression)\n"
        "  * Delta > 0: Hyperbolic (e.g., Wave equation, vibration / wave propagation)\n\n"
        "This classification dictates the mathematical nature of the PDE, the appropriate boundary "
        "and initial conditions required for well-posedness, and the stable numerical schemes to apply."
    ),
    formulas=[
        LabeledLatex(
            label="General Second-Order PDE",
            latex=r"A u_{xx} + B u_{xy} + C u_{yy} + D u_x + E u_y + F u + G = 0",
        ),
        LabeledLatex(
            label="Discriminant",
            latex=r"\Delta = B^2 - 4AC",
        ),
        LabeledLatex(
            label="Characteristic Slopes",
            latex=r"\frac{dy}{dx} = \frac{B \pm \sqrt{\Delta}}{2A}",
        ),
    ],
    pseudocode=(
        "ClassifyPDE(A, B, C):\n"
        "    Delta <- B^2 - 4*A*C\n"
        "    if Delta < 0: return 'elliptic'\n"
        "    elif Delta == 0: return 'parabolic'\n"
        "    else: return 'hyperbolic'"
    ),
    input_schema=[
        InputField(
            key="mode",
            label="Input mode",
            type="select",
            required=True,
            default="coefficients",
            options=list(MODE_OPTIONS),
            help="Enter PDE coefficients directly or type the equation string.",
        ),
        InputField(
            key="equation",
            label="PDE Equation",
            type="text",
            required=False,
            default="u_xx + 2*u_xy + 3*u_yy = 0",
            placeholder="y*u_xx + u_yy = 0",
            help="Used in equation mode. Write derivatives as u_xx, u_xy, u_yy, u_x, u_y (or u_xt, u_tt, u_t).",
        ),
        InputField(
            key="A",
            label="Coefficient A (u_xx)",
            type="text",
            required=False,
            default="1",
            help="Coefficient of u_xx.",
        ),
        InputField(
            key="B",
            label="Coefficient B (u_xy or u_xt)",
            type="text",
            required=False,
            default="0",
            help="Coefficient of the mixed derivative.",
        ),
        InputField(
            key="C",
            label="Coefficient C (u_yy or u_tt)",
            type="text",
            required=False,
            default="1",
            help="Coefficient of the second derivative in y or t; 0 for the heat equation.",
        ),
        InputField(
            key="second_variable",
            label="Second independent variable",
            type="select",
            required=True,
            default="y",
            options=list(VAR_OPTIONS),
        ),
        number_field("x0", "Evaluation point x0 (optional)", 0.0, required=False, help="Point x0 for evaluation."),
        number_field("y0", "Evaluation point y0 (optional)", 0.0, required=False, help="Point y0 or t0 for evaluation."),
        number_field("xmin", "Domain xmin (optional)", -2.0, required=False, help="For variable coefficient region scan."),
        number_field("xmax", "Domain xmax (optional)", 2.0, required=False, help="For variable coefficient region scan."),
        number_field("ymin", "Domain ymin/tmin (optional)", -2.0, required=False, help="For variable coefficient region scan."),
        number_field("ymax", "Domain ymax/tmax (optional)", 2.0, required=False, help="For variable coefficient region scan."),
        precision_field(),
    ],
    examples=[
        MethodExample(
            name="Laplace Equation (Elliptic)",
            description="u_xx + u_yy = 0 -> Delta = -4 < 0 (Elliptic)",
            inputs={"mode": "coefficients", "A": "1", "B": "0", "C": "1", "second_variable": "y"},
        ),
        MethodExample(
            name="Heat Equation (Parabolic)",
            description="u_xx - u_t = 0 -> A = 1, B = 0, C = 0 -> Delta = 0 (Parabolic)",
            inputs={"mode": "coefficients", "A": "1", "B": "0", "C": "0", "second_variable": "t"},
        ),
        MethodExample(
            name="Wave Equation (Hyperbolic)",
            description="u_tt - c^2*u_xx = 0 -> A = -1, B = 0, C = 1 (with c=1) -> Delta = 4 > 0 (Hyperbolic)",
            inputs={"mode": "coefficients", "A": "-1", "B": "0", "C": "1", "second_variable": "t"},
        ),
        MethodExample(
            name="Wave Equation (typed as an equation)",
            description="u_tt = 4*u_xx -> A = -4, B = 0, C = 1 -> Delta = 16 > 0 (Hyperbolic)",
            inputs={"mode": "equation", "equation": "u_tt = 4*u_xx", "second_variable": "t"},
        ),
        MethodExample(
            name="Tricomi Equation (Mixed Type)",
            description="y*u_xx + u_yy = 0 -> Delta = -4y (Mixed elliptic/parabolic/hyperbolic)",
            inputs={
                "mode": "equation",
                "equation": "y*u_xx + u_yy = 0",
                "second_variable": "y",
                "xmin": -2.0,
                "xmax": 2.0,
                "ymin": -2.0,
                "ymax": 2.0,
            },
        ),
    ],
)


_SCAN_POINTS = 41
_MIXED = "mixed (variable type across domain)"
_TYPES = ("elliptic", "parabolic", "hyperbolic")
_TYPE_STYLE = {
    "elliptic": ("Elliptic (Delta < 0)", "<", 5, "#3b82f6"),
    "parabolic": ("Parabolic (Delta = 0)", "=", 6, "#10b981"),
    "hyperbolic": ("Hyperbolic (Delta > 0)", ">", 5, "#ef4444"),
}
_RECOMMENDED = {
    "elliptic": ["laplace", "poisson"],
    "parabolic": ["heat_bendre_schmidt", "heat_crank_nicolson"],
    "hyperbolic": ["wave"],
    _MIXED: ["laplace", "heat_bendre_schmidt", "wave"],
}
_CANONICAL = {
    "elliptic": "Canonical form: u_alpha_alpha + u_beta_beta = lower-order terms.",
    "parabolic": "Canonical form: u_eta_eta = lower-order terms.",
    "hyperbolic": "Canonical form: u_xi_xi - u_eta_eta = lower-order terms (wave-like).",
    _MIXED: "The canonical form changes with the region; reduce each region separately.",
}


def _type_of(delta: float, scale: float) -> str:
    """Classify by the sign of ``delta``; |delta| below round-off of ``scale`` is zero."""
    if abs(delta) <= 1e-12 * scale:
        return "parabolic"
    return "elliptic" if delta < 0 else "hyperbolic"


def _real_value(expr: sp.Expr, point: dict[sp.Symbol, float]) -> float | None:
    """Value of ``expr`` at ``point``, or ``None`` where it is undefined or not real."""
    try:
        value = float(expr.subs(point).evalf())
    except (TypeError, ValueError, OverflowError):
        return None
    return value if math.isfinite(value) else None


def _characteristics(
    kind: str, coefficients: tuple[float | None, ...], second: str, decimals: int
) -> str:
    """Describe the characteristic curves, with numeric slopes for constant A, B, C."""
    if kind == "elliptic":
        return "No real characteristics (elliptic PDE)."
    if kind == _MIXED:
        return (
            f"Real characteristics d{second}/dx = (B +- sqrt(Delta)) / (2A) exist only where "
            "Delta >= 0."
        )
    families = "One real family" if kind == "parabolic" else "Two real families"
    a, b, c = coefficients
    if a is None or b is None or c is None:
        root = "B / (2A)" if kind == "parabolic" else "(B +- sqrt(Delta)) / (2A)"
        return f"{families} of characteristics: d{second}/dx = {root}, or x = constant where A = 0."
    if a == 0:
        slopes = ["x = constant"]
        if kind == "hyperbolic":
            slopes.append(f"d{second}/dx = {c / b:.{decimals}g}")
    elif kind == "parabolic":
        slopes = [f"d{second}/dx = {b / (2 * a):.{decimals}g}"]
    else:
        root_delta = math.sqrt(b * b - 4 * a * c)
        slopes = [
            f"d{second}/dx = {(b + sign * root_delta) / (2 * a):.{decimals}g}" for sign in (1, -1)
        ]
    return f"{families} of characteristics: {' and '.join(slopes)}."


def _scan(
    coeffs: PdeCoefficients, second: str, xs: np.ndarray, ys: np.ndarray
) -> dict[str, tuple[list[float], list[float]]]:
    """Classify every defined grid point; returns the (x, y) points of each type."""
    grid_x, grid_y = np.meshgrid(xs, ys)
    a, b, c = (
        np.broadcast_to(
            make_function(expr, ("x", second), strict=False)(grid_x, grid_y), grid_x.shape
        )
        for expr in (coeffs.A, coeffs.B, coeffs.C)
    )
    with np.errstate(invalid="ignore", over="ignore"):
        delta = b * b - 4 * a * c
        scale = b * b + np.abs(4 * a * c)
    defined = np.isfinite(delta)
    zero = 1e-12 * float(scale[defined].max()) if defined.any() else 0.0
    masks = {
        "elliptic": defined & (delta < -zero),
        "parabolic": defined & (np.abs(delta) <= zero),
        "hyperbolic": defined & (delta > zero),
    }
    return {
        kind: (grid_x[mask].tolist(), grid_y[mask].tolist()) for kind, mask in masks.items()
    }


@register(META)
def solve(inputs: dict[str, Any], limits: SolverLimits) -> SolveResponse:
    del limits
    second = str(inputs["second_variable"])
    decimals = int(inputs["decimal_precision"])
    x0, y0 = float(inputs["x0"]), float(inputs["y0"])
    xmin, xmax = float(inputs["xmin"]), float(inputs["xmax"])
    ymin, ymax = float(inputs["ymin"]), float(inputs["ymax"])
    if xmin >= xmax or ymin >= ymax:
        raise InvalidInputError("Each domain minimum must be less than its maximum.")

    if inputs["mode"] == "equation":
        coeffs = extract_pde_coefficients(str(inputs["equation"]), second)
    else:
        a, b, c = (parse_pde_coefficient(str(inputs[key]), key, second) for key in "ABC")
        coeffs = PdeCoefficients(a, b, c, None, None, None, None, "linear")

    if coeffs.A == 0 and coeffs.B == 0 and coeffs.C == 0:
        return failed_response(
            META.id,
            "Coefficients A, B, and C are all zero. This is not a second-order PDE.",
        )
    if coeffs.linearity == "quasilinear":
        return failed_response(
            META.id,
            "The coefficients of the second derivatives depend on u or its first derivatives "
            "(quasilinear PDE), so the type depends on the solution itself and cannot be "
            "decided from the equation alone.",
        )

    warnings: list[str] = []
    delta_expr = tidy(coeffs.B**2 - 4 * coeffs.A * coeffs.C)
    x_sym, second_sym = sp.symbols(("x", second))
    point = {x_sym: x0, second_sym: y0}

    # Type at the requested point.
    at_point = tuple(_real_value(expr, point) for expr in (coeffs.A, coeffs.B, coeffs.C))
    a0, b0, c0 = at_point
    delta_at_point: float | None = None
    point_type: str | None = None
    if a0 is None or b0 is None or c0 is None:
        warnings.append(f"The coefficients are undefined at (x, {second}) = ({x0:g}, {y0:g}).")
    else:
        delta_at_point = b0 * b0 - 4 * a0 * c0
        point_type = _type_of(delta_at_point, b0 * b0 + abs(4 * a0 * c0))

    # Type over the domain.
    constant_coefficients = not (
        coeffs.A.free_symbols | coeffs.B.free_symbols | coeffs.C.free_symbols
    )
    traces: list[dict[str, Any]] = []
    region_rows: list[list[Any]] = []
    if constant_coefficients:
        if point_type is None or delta_at_point is None:
            return failed_response(META.id, "The coefficients are not finite real numbers.")
        pde_type = point_type
        traces.append({
            "type": "scatter",
            "mode": "markers",
            "name": f"Delta = {delta_at_point:.{max(decimals, 1)}g} ({pde_type.capitalize()})",
            "x": [delta_at_point],
            "y": [0.0],
            "marker": {"size": 14, "color": "#8b5cf6", "symbol": "diamond"},
        })
    else:
        points = _scan(
            coeffs,
            second,
            np.linspace(xmin, xmax, _SCAN_POINTS),
            np.linspace(ymin, ymax, _SCAN_POINTS),
        )
        total = sum(len(xs) for xs, _ in points.values())
        if total == 0:
            return failed_response(
                META.id, "The discriminant is undefined everywhere in the chosen domain."
            )
        if total < _SCAN_POINTS**2:
            warnings.append("Points where the coefficients are undefined were left out of the scan.")
        present = [kind for kind in _TYPES if points[kind][0]]
        pde_type = present[0] if len(present) == 1 else _MIXED
        for kind in _TYPES:
            xs, ys = points[kind]
            name, relation, size, color = _TYPE_STYLE[kind]
            region_rows.append(
                [f"Delta(x, {second}) {relation} 0", kind, f"{len(xs) / total:.1%}"]
            )
            if xs:
                traces.append({
                    "type": "scatter",
                    "mode": "markers",
                    "name": name,
                    "x": xs,
                    "y": ys,
                    "marker": {"size": size, "color": color},
                })
        real_delta = delta_expr.subs(
            {x_sym: sp.Symbol("x", real=True), second_sym: sp.Symbol(second, real=True)}
        )
        proven = real_delta.is_negative or real_delta.is_positive or real_delta.is_zero
        if pde_type != _MIXED and not proven:
            warnings.append(
                f"The type was found by sampling {_SCAN_POINTS}x{_SCAN_POINTS} points, so "
                f"'{pde_type}' applies to the chosen domain only."
            )

    names = {
        "A": "A (u_xx)", "B": f"B (u_x{second})", "C": f"C (u_{second * 2})",
        "D": "D (u_x)", "E": f"E (u_{second})", "F": "F (u)", "G": "G",
    }
    coefficient_rows: list[list[Any]] = []
    for key, label in names.items():
        expr = getattr(coeffs, key)
        if expr is not None:
            coefficient_rows.append([label, str(expr), table_num(_real_value(expr, point), decimals)])
    coefficient_rows.append(["Delta (B^2 - 4AC)", str(delta_expr), table_num(delta_at_point, decimals)])
    tables = [
        DataTable(
            title="PDE Coefficients and Discriminant",
            columns=["Coefficient", "Expression", f"Value at ({x0:g}, {y0:g})"],
            rows=coefficient_rows,
        )
    ]
    if region_rows:
        tables.append(
            DataTable(
                title="Variable Coefficient Region Scan",
                columns=["Condition", "PDE Type", "Estimated Area Fraction"],
                rows=region_rows,
            )
        )

    s = second
    delta_text = format_num(delta_at_point, decimals) if delta_at_point is not None else ""
    steps = [
        Step(
            title="1. Identify PDE Form and Coefficients",
            latex=(
                f"A u_{{xx}} + B u_{{x{s}}} + C u_{{{s}{s}}} + D u_x + E u_{s} + F u + G = 0,\\quad "
                f"A = {sp.latex(coeffs.A)},\\; B = {sp.latex(coeffs.B)},\\; "
                f"C = {sp.latex(coeffs.C)}"
            ),
        ),
        Step(
            title="2. Compute Discriminant Delta = B^2 - 4AC",
            latex=(
                f"\\Delta = \\left({sp.latex(coeffs.B)}\\right)^2 - 4\\left({sp.latex(coeffs.A)}\\right)"
                f"\\left({sp.latex(coeffs.C)}\\right) = {sp.latex(delta_expr)}"
            ),
            note=f"At ({x0:g}, {y0:g}) the equation is {point_type}." if point_type else "",
        ),
        Step(
            title="3. Classification and Characteristics",
            latex=(
                rf"\Delta = {delta_text} \;\Rightarrow\; \text{{{pde_type}}}"
                if constant_coefficients
                else rf"\text{{Type: {pde_type}}}"
            ),
        ),
    ]

    return SolveResponse(
        method=META.id,
        status=SolveStatus.CONVERGED,
        result={
            "classification": pde_type,
            "discriminant_expression": str(delta_expr),
            "discriminant_numeric": delta_at_point,
            "point_classification": point_type,
            "is_constant_coefficients": constant_coefficients,
            "characteristics": _characteristics(
                pde_type,
                at_point if constant_coefficients else (None, None, None),
                second,
                max(decimals, 1),
            ),
            "canonical_form": _CANONICAL[pde_type],
            "recommended_methods": _RECOMMENDED[pde_type],
            "order": 2,
            "linearity": coeffs.linearity,
            # Unknown when only A, B, C were given or the PDE is not linear.
            "homogeneous": None if coeffs.G is None else bool(coeffs.G == 0),
        },
        steps=steps,
        tables=tables,
        plot=PlotPayload(
            traces=traces,
            layout={
                "title": f"PDE Classification: {pde_type.capitalize()}",
                "xaxis": {"title": "Delta" if constant_coefficients else "x"},
                "yaxis": {"title": "" if constant_coefficients else second},
            },
        ),
        warnings=warnings,
    )
