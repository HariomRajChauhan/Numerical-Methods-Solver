"""Classification of Second-Order Partial Differential Equations (Syllabus 6.1)."""

from __future__ import annotations

import math
from fractions import Fraction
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
    SolveStatus,
    SolverLimits,
    Step,
)
from app.core.parser import parse_expression
from app.core.registry import register
from app.solvers._common import (
    boolean_field,
    failed_response,
    format_num,
    number_field,
    precision_field,
)
from app.solvers.ch6_pde._pde_common import parse_rational, parse_pde_expression, extract_pde_coefficients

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
            help="Used in equation mode.",
        ),
        InputField(
            key="A",
            label="Coefficient A (u_xx)",
            type="text",
            required=False,
            default="1",
            help="Coefficient of second derivative u_xx (or u_tt).",
        ),
        InputField(
            key="B",
            label="Coefficient B (u_xy)",
            type="text",
            required=False,
            default="0",
            help="Coefficient of mixed derivative u_xy.",
        ),
        InputField(
            key="C",
            label="Coefficient C (u_yy)",
            type="text",
            required=False,
            default="1",
            help="Coefficient of second derivative u_yy.",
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
            description="u_t - alpha*u_xx = 0 -> A = alpha, B = 0, C = 0 -> Delta = 0 (Parabolic)",
            inputs={"mode": "coefficients", "A": "1", "B": "0", "C": "0", "second_variable": "t"},
        ),
        MethodExample(
            name="Wave Equation (Hyperbolic)",
            description="u_tt - c^2*u_xx = 0 -> A = -1, B = 0, C = 1 (with c=1) -> Delta = 4 > 0 (Hyperbolic)",
            inputs={"mode": "coefficients", "A": "-1", "B": "0", "C": "1", "second_variable": "t"},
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


@register(META)
def solve(inputs: dict[str, Any], limits: SolverLimits) -> SolveResponse:
    mode = inputs.get("mode", "coefficients")
    second_var = inputs.get("second_variable", "y")
    decimals = int(inputs.get("decimals", 4))

    x0 = inputs.get("x0")
    y0 = inputs.get("y0")
    xmin = inputs.get("xmin", -2.0)
    xmax = inputs.get("xmax", 2.0)
    ymin = inputs.get("ymin", -2.0)
    ymax = inputs.get("ymax", 2.0)

    try:
        xmin = float(xmin) if xmin is not None else -2.0
        xmax = float(xmax) if xmax is not None else 2.0
        ymin = float(ymin) if ymin is not None else -2.0
        ymax = float(ymax) if ymax is not None else 2.0
        if xmin >= xmax:
            return failed_response("xmin must be less than xmax.", code="invalid_input")
    except Exception:
        return failed_response("Non-numeric domain limits.", code="invalid_input")

    # Extract coefficients A, B, C, D, E, F, G
    if mode == "equation":
        eq_str = inputs.get("equation", "").strip()
        if not eq_str:
            return failed_response("Equation cannot be empty in equation mode.", code="invalid_input")
        try:
            coeffs = extract_pde_coefficients(eq_str, second_var)
            A_expr, B_expr, C_expr = coeffs["A"], coeffs["B"], coeffs["C"]
            D_expr, E_expr, F_expr, G_expr = coeffs["D"], coeffs["E"], coeffs["F"], coeffs["G"]
        except Exception as e:
            return failed_response(str(e), code="invalid_input")
    else:
        try:
            A_str = str(inputs.get("A", "1"))
            B_str = str(inputs.get("B", "0"))
            C_str = str(inputs.get("C", "1"))
            A_expr = parse_pde_expression(A_str)
            B_expr = parse_pde_expression(B_str)
            C_expr = parse_pde_expression(C_str)
            D_expr = sp.Integer(0)
            E_expr = sp.Integer(0)
            F_expr = sp.Integer(0)
            G_expr = sp.Integer(0)
        except Exception as e:
            return failed_response(f"Invalid coefficient expression: {e}")

    # Failure check: A = B = C = 0 (not second order)
    if A_expr == 0 and B_expr == 0 and C_expr == 0:
        return failed_response(
            "pde_classification",
            "Coefficients A, B, and C are all zero. This is not a second-order PDE.",
        )

    # Discriminant Delta = B^2 - 4AC
    Delta_expr = sp.simplify(B_expr**2 - 4 * A_expr * C_expr)

    # Determine if coefficients are constant
    x, y, t = sp.symbols('x y t')
    is_constant = not Delta_expr.has(x, y, t)

    # Point evaluation if x0, y0 provided
    point_type = None
    delta_numeric = None
    if x0 is not None and y0 is not None:
        try:
            x0_f = float(x0)
            y0_f = float(y0)
            eval_vars = {x: x0_f, y: y0_f, t: y0_f}
            d_val = float(Delta_expr.subs(eval_vars).evalf())
            delta_numeric = d_val
            if abs(d_val) < 1e-12:
                point_type = "parabolic"
            elif d_val < 0:
                point_type = "elliptic"
            else:
                point_type = "hyperbolic"
        except Exception:
            pass

    # Global type if constant
    if is_constant:
        try:
            d_const = float(Delta_expr.evalf())
            if abs(d_const) < 1e-12:
                pde_type = "parabolic"
            elif d_const < 0:
                pde_type = "elliptic"
            else:
                pde_type = "hyperbolic"
        except Exception:
            pde_type = "unknown"
    else:
        pde_type = "mixed (variable type across domain)"

    # Domain scan for variable coefficients
    regions_summary = []
    traces = []
    if not is_constant:
        grid_n = 41
        xs = np.linspace(xmin, xmax, grid_n)
        ys_grid = np.linspace(ymin, ymax, grid_n)
        
        ell_pts = []
        par_pts = []
        hyp_pts = []
        
        for xv in xs:
            for yv in ys_grid:
                eval_vars = {x: xv, y: yv, t: yv}
                try:
                    val = float(Delta_expr.subs(eval_vars).evalf())
                    if abs(val) < 1e-9:
                        par_pts.append((xv, yv))
                    elif val < 0:
                        ell_pts.append((xv, yv))
                    else:
                        hyp_pts.append((xv, yv))
                except Exception:
                    pass

        total_pts = max(1, len(ell_pts) + len(par_pts) + len(hyp_pts))
        frac_ell = len(ell_pts) / total_pts
        frac_par = len(par_pts) / total_pts
        frac_hyp = len(hyp_pts) / total_pts

        regions_summary = [
            {"region": "Entire domain scan", "condition": "Delta(x, y) < 0", "type": "elliptic", "fraction": f"{frac_ell:.1%}"},
            {"region": "Entire domain scan", "condition": "Delta(x, y) = 0", "type": "parabolic", "fraction": f"{frac_par:.1%}"},
            {"region": "Entire domain scan", "condition": "Delta(x, y) > 0", "type": "hyperbolic", "fraction": f"{frac_hyp:.1%}"},
        ]

        if ell_pts:
            ex, ey = zip(*ell_pts)
            traces.append({"type": "scatter", "mode": "markers", "name": "Elliptic (Delta < 0)", "x": list(ex), "y": list(ey), "marker": {"size": 5, "color": "#3b82f6"}})
        if par_pts:
            px, py = zip(*par_pts)
            traces.append({"type": "scatter", "mode": "markers", "name": "Parabolic (Delta = 0)", "x": list(px), "y": list(py), "marker": {"size": 6, "color": "#10b981"}})
        if hyp_pts:
            hx, hy = zip(*(hyp_pts))
            traces.append({"type": "scatter", "mode": "markers", "name": "Hyperbolic (Delta > 0)", "x": list(hx), "y": list(hy), "marker": {"size": 5, "color": "#ef4444"}})
    else:
        # Constant coefficient plot: discriminant number line or region
        d_val = float(Delta_expr.evalf())
        traces.append({
            "type": "scatter",
            "mode": "markers",
            "name": f"Discriminant Delta = {format_num(d_val, decimals)} ({pde_type.capitalize()})",
            "x": [d_val],
            "y": [0.0],
            "marker": {"size": 14, "color": "#8b5cf6", "symbol": "diamond"},
        })

    # Characteristics description
    if pde_type == "elliptic" or (is_constant and float(Delta_expr.evalf()) < 0):
        characteristics = "No real characteristics (elliptic PDE)."
        canonical_form = "Canonical form: u_alpha_alpha + u_beta_beta = lower-order terms."
    elif pde_type == "parabolic" or (is_constant and abs(float(Delta_expr.evalf())) < 1e-12):
        characteristics = "One family of real characteristics."
        canonical_form = "Canonical form: u_xi_xi = lower-order terms (or u_eta_eta)."
    else:
        characteristics = "Two real families of characteristics: dy/dx = (B +- sqrt(Delta)) / (2A)."
        canonical_form = "Canonical form: u_xi_xi - u_eta_eta = lower-order terms (wave-like)."

    # Recommended methods
    rec_methods = []
    if "elliptic" in pde_type or (is_constant and float(Delta_expr.evalf()) < 0):
        rec_methods = ["laplace", "poisson"]
    elif "parabolic" in pde_type or (is_constant and abs(float(Delta_expr.evalf())) < 1e-12):
        rec_methods = ["heat_bendre_schmidt", "heat_crank_nicolson"]
    elif "hyperbolic" in pde_type or (is_constant and float(Delta_expr.evalf()) > 0):
        rec_methods = ["wave"]
    else:
        rec_methods = ["laplace", "heat_bendre_schmidt", "wave"]

    # Properties
    is_linear = (D_expr == 0 or D_expr.is_number) and (E_expr == 0 or E_expr.is_number) and (F_expr == 0 or F_expr.is_number)
    is_homog = G_expr == 0
    order_val = 2

    steps = [
        Step(
            title="1. Identify PDE Form and Coefficients",
            latex=r"A u_{xx} + B u_{xy} + C u_{yy} + D u_x + E u_y + F u + G = 0",
            description=f"Extracted coefficients: A = {A_expr}, B = {B_expr}, C = {C_expr}, D = {D_expr}, E = {E_expr}, F = {F_expr}, G = {G_expr}.",
        ),
        Step(
            title="2. Compute Discriminant Delta = B^2 - 4AC",
            latex=r"\Delta = (" + sp.latex(B_expr) + r")^2 - 4(" + sp.latex(A_expr) + r")(" + sp.latex(C_expr) + r") = " + sp.latex(Delta_expr),
            description=f"Evaluated discriminant expression: Delta(x, y) = {Delta_expr}.",
        ),
        Step(
            title="3. Classification and Characteristics",
            latex=r"\text{Type}: \text{" + pde_type + r"}",
            description=f"Classification result: {pde_type}. Characteristics: {characteristics}. Canonical form: {canonical_form}.",
        ),
    ]

    coeff_table = DataTable(
        title="PDE Coefficients and Discriminant",
        columns=["Coefficient", "Expression", "Value at (x0, y0)"],
        rows=[
            ["A (u_xx / u_tt)", str(A_expr), str(A_expr.subs({x: x0 or 0, y: y0 or 0, t: y0 or 0}).evalf() if x0 is not None else "N/A")],
            ["B (u_xy)", str(B_expr), str(B_expr.subs({x: x0 or 0, y: y0 or 0, t: y0 or 0}).evalf() if x0 is not None else "N/A")],
            ["C (u_yy)", str(C_expr), str(C_expr.subs({x: x0 or 0, y: y0 or 0, t: y0 or 0}).evalf() if x0 is not None else "N/A")],
            ["Delta (B^2 - 4AC)", str(Delta_expr), str(delta_numeric if delta_numeric is not None else "N/A")],
        ],
    )

    tables = [coeff_table]
    if regions_summary:
        reg_table = DataTable(
            title="Variable Coefficient Region Scan",
            columns=["Region", "Condition", "PDE Type", "Estimated Area Fraction"],
            rows=[[r["region"], r["condition"], r["type"], r["fraction"]] for r in regions_summary],
        )
        tables.append(reg_table)

    plot_payload = PlotPayload(
        traces=traces,
        layout={
            "title": f"PDE Classification: {pde_type.capitalize()}",
            "xaxis": {"title": "x"},
            "yaxis": {"title": second_var},
        },
    )

    result_dict = {
        "discriminant_expression": str(Delta_expr),
        "discriminant_numeric": delta_numeric,
        "classification": pde_type,
        "point_classification": point_type,
        "is_constant_coefficients": is_constant,
        "characteristics": characteristics,
        "canonical_form": canonical_form,
        "recommended_methods": rec_methods,
        "properties": {
            "order": order_val,
            "linearity": "linear" if is_linear else "quasilinear/nonlinear",
            "homogeneous": is_homog,
        },
    }

    return SolveResponse(
        method="pde_classification",
        status=SolveStatus.CONVERGED,
        result=result_dict,
        steps=steps,
        tables=tables,
        plot=plot_payload,
    )
