"""Shooting method for boundary value problems ``y'' = f(x, y, y')`` (Chapter 5).

The missing initial slope is found by turning the right boundary condition into
a miss function ``phi(s)`` and driving it to zero. Linear problems use a single
secant interpolation plus a verification shot; nonlinear problems iterate with
secant or with the sensitivity-based Newton update. Integration reuses the
shared vector RK4 stepper, and all output follows the unified solver contract.
"""

from __future__ import annotations

import math
from typing import Any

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
from app.core.parser import expr_to_latex
from app.core.registry import register
from app.solvers._common import boolean_field, format_num, number_field
from app.solvers.ch5_ode._bvp import (
    BVP,
    DIRICHLET,
    boundary_markers,
    bvp_schema,
    compare_methods,
    error_series,
    exact_curve,
    interpolate_targets,
    max_error,
    prepare_bvp,
    reference_label,
    reference_solution,
    step_study,
    summary_table,
    targets_table,
    two_panel_layout,
)
from app.solvers.ch5_ode._shooting import ShootingRun, Shot, run_shooting
from app.solvers.ch5_ode._system import vec_latex

_SHOOTING_EXAMPLE = {
    "function": "y",
    "a": 0.0,
    "b": 1.0,
    "alpha": 0.0,
    "bc_right": "dirichlet",
    "beta": 1.0,
    "step_mode": "steps",
    "n": 10,
    "s1": 0.0,
    "s2": 1.0,
    "update_rule": "secant",
    "tolerance": 1e-6,
    "max_iterations": 20,
    "exact_solution": "sinh(x)/sinh(1)",
    "targets": [0.5],
    "decimal_precision": 6,
}


def _shooting_schema() -> list[InputField]:
    """The shared BVP form plus the shooting guesses and update selector."""
    extra = [
        number_field(
            "s1",
            "First slope guess s1 = y'(a)",
            0.0,
            help="A first guess for the unknown initial slope.",
        ),
        number_field(
            "s2",
            "Second slope guess s2 = y'(a)",
            1.0,
            help="A second, different guess; it seeds the secant interpolation.",
        ),
        InputField(
            key="update_rule",
            label="Slope update rule",
            type="select",
            required=True,
            default="secant",
            options=[
                SelectOption(value="secant", label="Secant (default)"),
                SelectOption(value="newton", label="Newton with sensitivities"),
            ],
            help="Newton integrates the sensitivity equations alongside each shot.",
        ),
        boolean_field("step_study", "Grid refinement study (N, 2N, 4N)", False),
    ]
    return bvp_schema(*extra, default_tolerance=1e-6, default_max_iterations=20)


META = MethodMeta(
    id="bvp_shooting",
    chapter=Chapter.CH5_ODE,
    name="Boundary Value Problems (Shooting)",
    summary=(
        "Convert a two-point boundary value problem into a root-finding problem for "
        "the initial slope, then integrate with RK4 and correct by secant or Newton."
    ),
    variables=["x", "y", "z"],
    theory=(
        "A boundary value problem specifies y at both ends of [a, b], while RK4 needs "
        "a full initial vector (y(a), y'(a)). Shooting supplies the missing slope s = "
        "y'(a), reduces the problem to y' = z, z' = f(x, y, z), and integrates to x = b. "
        "The right condition defines a miss function: phi(s) = y(b; s) - beta for "
        "Dirichlet data, or phi(s) = z(b; s) + kappa y(b; s) - gamma for Robin data "
        "(kappa = 0 is Neumann). A zero of phi solves the BVP. When f is affine in "
        "(y, z), phi is affine in s and one interpolation is exact apart from RK4 "
        "truncation error. Otherwise the secant update, or Newton with the sensitivity "
        "system u = dy/ds, v = dz/ds, u' = v, v' = f_y u + f_z v, drives phi to zero. "
        "Shooting is simple and reuses IVP machinery, but sensitive problems with "
        "exponential modes or long intervals can amplify a slope error; a bad shot "
        "may blow up before b is reached. Nonlinear BVPs may have several solutions, "
        "so the guesses decide which one is found."
    ),
    formulas=[
        LabeledLatex(
            label="Reduction",
            latex=r"y' = z,\qquad z' = f(x, y, z),\qquad y(a) = \alpha,\quad z(a) = s",
        ),
        LabeledLatex(
            label="Miss (Dirichlet)",
            latex=r"\phi(s) = y(b; s) - \beta",
        ),
        LabeledLatex(
            label="Miss (Robin)",
            latex=r"\phi(s) = z(b; s) + \kappa\, y(b; s) - \gamma",
        ),
        LabeledLatex(
            label="Secant / linear interpolation",
            latex=r"s_{k+1} = s_k - \phi_k\,\frac{s_k - s_{k-1}}{\phi_k - \phi_{k-1}}",
        ),
        LabeledLatex(
            label="Sensitivity equations",
            latex=r"u' = v,\qquad v' = f_y\,u + f_z\,v,\qquad u(a)=0,\quad v(a)=1",
        ),
        LabeledLatex(
            label="Newton update",
            latex=r"s_{k+1} = s_k - \frac{\phi_k}{d\phi/ds},\qquad "
            r"\frac{d\phi}{ds} = u(b)\ \text{or}\ v(b) + \kappa u(b)",
        ),
    ],
    pseudocode=(
        "ShootingBVP(f, a, b, alpha, bc, s1, s2, tol, max_shots, update):\n"
        "    y' = z; z' = f(x, y, z); y(a) = alpha; z(a) = s\n"
        "    fire shot 1 at s1 -> y(b; s1), z(b; s1), phi1\n"
        "    fire shot 2 at s2 -> y(b; s2), z(b; s2), phi2\n"
        "    if f is linear in (y, z):\n"
        "        s* <- s1 - phi1*(s2-s1)/(phi2-phi1)\n"
        "        fire one verification shot at s*\n"
        "    else while shots < max_shots:\n"
        "        secant: s_new <- s_k - phi_k*(s_k-s_{k-1})/(phi_k-phi_{k-1})\n"
        "        or Newton: s_new <- s_k - phi_k/(dphi/ds) from (u, v)\n"
        "        backtrack by halving towards s_k up to 5 times if |phi| grows or blows up\n"
        "        fire shot at s_new; stop when |phi| < tol\n"
        "    return the best slope and the full RK4 solution"
    ),
    input_schema=_shooting_schema(),
    examples=[
        MethodExample(
            name="Linear Dirichlet: y'' = y, y(0) = 0, y(1) = 1",
            description=(
                "Exact y = sinh(x)/sinh(1), y'(0) = 0.850918; three shots with s1 = 0, s2 = 1."
            ),
            inputs=_SHOOTING_EXAMPLE,
        ),
        MethodExample(
            name="Neumann: y'' = y, y(0) = 0, y'(1) = cosh(1)",
            description="Exact y = sinh(x); the initial slope is 1.",
            inputs={
                **_SHOOTING_EXAMPLE,
                "bc_right": "robin",
                "beta": None,
                "kappa": 0.0,
                "gamma": 1.5430806348152437,
                "exact_solution": "sinh(x)",
            },
        ),
        MethodExample(
            name="Nonlinear: y'' = 1.5 y^2, y(0) = 4, y(1) = 1",
            description=(
                "One solution is y = 4/(1+x)^2 with y'(0) = -8; guesses -7 and -9 find it."
            ),
            inputs={
                **_SHOOTING_EXAMPLE,
                "function": "1.5*y^2",
                "alpha": 4.0,
                "step_mode": "steps",
                "n": 100,
                "s1": -7.0,
                "s2": -9.0,
                "exact_solution": "4/(1+x)^2",
                "targets": [0.5],
            },
        ),
    ],
)


# ---------------------------------------------------------------------------
# Tables
# ---------------------------------------------------------------------------


def _fmt(value: float | None, decimals: int) -> str:
    """Format a possibly missing value without rendering nan as infinity."""
    if value is None or not math.isfinite(value):
        return r"\text{--}"
    return format_num(value, decimals)


def shots_table(run: ShootingRun, decimals: int) -> DataTable:
    """Every trial slope, its endpoint values, miss and correction note."""
    rows: list[list[Any]] = []
    for shot in run.shots:
        rows.append(
            [
                shot.number,
                _fmt(shot.slope, decimals),
                _fmt(shot.y_end, decimals),
                _fmt(shot.z_end, decimals),
                _fmt(shot.miss, decimals),
                _fmt(abs(shot.miss) if math.isfinite(shot.miss) else None, decimals),
                _fmt(shot.next_slope, decimals),
                shot.note or "—",
            ]
        )
    return DataTable(
        title="Shots: slope corrections and boundary misses",
        columns=[
            "shot",
            "slope s_k",
            "y(b)",
            "z(b)",
            "miss phi_k",
            "|phi_k|",
            "next slope",
            "note",
        ],
        rows=rows,
    )


def solution_table(
    bvp: BVP, run: ShootingRun, reference: Any, decimals: int
) -> DataTable:
    """The final RK4 solution with exact/reference values and errors."""
    values, errors = error_series(bvp, run.xs, run.ys, reference)
    rows: list[list[Any]] = []
    for index, (x, y, z) in enumerate(zip(run.xs, run.ys, run.zs, strict=True)):
        error = errors[index] if index < len(errors) else None
        exact = values[index] if index < len(values) else None
        rows.append(
            [
                index,
                format_num(x, decimals),
                format_num(y, decimals),
                format_num(z, decimals),
                _fmt(exact, decimals),
                _fmt(error, decimals),
            ]
        )
    return DataTable(
        title="Final solution",
        columns=["i", "x_i", "y_i", "y'_i", reference_label(bvp), "|error|"],
        rows=rows,
    )


# ---------------------------------------------------------------------------
# Exam-style working
# ---------------------------------------------------------------------------


def _first_shot_step(bvp: BVP, shot: Shot) -> Step:
    """Show the four RK4 stage vectors of shot 1 with substituted numbers."""
    if len(shot.steps) < 2:
        return Step(title="RK4 first step", note="The first shot diverged before its first step.")
    start, end = shot.steps[0], shot.steps[1]
    data = end.data
    k1 = data.get("k1")
    k2 = data.get("k2")
    k3 = data.get("k3")
    k4 = data.get("k4")
    if not (
        isinstance(k1, list)
        and isinstance(k2, list)
        and isinstance(k3, list)
        and isinstance(k4, list)
    ):
        return Step(title="RK4 first step", note="Stage data is unavailable for this shot.")
    decimals = bvp.decimals
    x0 = format_num(start.x, decimals)
    y0 = format_num(start.y[0], decimals)
    z0 = format_num(start.y[1], decimals)
    h = format_num(bvp.h, decimals)
    lines = [
        rf"K_1 = F({x0}, ({y0}, {z0})) = {vec_latex(k1, decimals)}",
        rf"K_2 = F({x0} + \tfrac{{h}}{{2}},\; ({y0}, {z0}) + \tfrac{{h}}{{2}}K_1) = "
        rf"{vec_latex(k2, decimals)}",
        rf"K_3 = F({x0} + \tfrac{{h}}{{2}},\; ({y0}, {z0}) + \tfrac{{h}}{{2}}K_2) = "
        rf"{vec_latex(k3, decimals)}",
        rf"K_4 = F({x0} + h,\; ({y0}, {z0}) + hK_3) = {vec_latex(k4, decimals)}",
        rf"(y_1, z_1) = ({y0}, {z0}) + \tfrac{{{h}}}{{6}}"
        rf"\left(K_1 + 2K_2 + 2K_3 + K_4\right) = {vec_latex(end.y, decimals)}",
    ]
    return Step(
        title="Shot 1: first RK4 step",
        latex=r"\\[1mm]".join(lines),
        note=(
            "F = (z, f(x, y, z)); every later step is identical. The full shot table "
            "lists the endpoint and miss for each slope."
        ),
    )


def _update_step(bvp: BVP, run: ShootingRun, shot: Shot) -> Step:
    """One slope correction with all numbers substituted."""
    decimals = bvp.decimals
    index = run.shots.index(shot)
    previous = run.shots[index - 1]
    before = run.shots[index - 2] if index >= 2 else previous
    def fmt(value: float | None) -> str:
        return _fmt(value, decimals)
    if run.problem_type == "linear" and shot.number == 3:
        latex = (
            r"p(y', z) \text{ is affine in } s:\quad "
            rf"s^{{*}} = s_1 - \phi_1\frac{{s_2 - s_1}}{{\phi_2 - \phi_1}} = "
            rf"{fmt(before.slope)} - ({fmt(before.miss)})"
            rf"\frac{{{fmt(previous.slope - before.slope)}}}"
            rf"{{{fmt(previous.miss - before.miss)}}} = {fmt(shot.slope)}"
        )
        note = "Linear case: one interpolation suffices; shot 3 verifies the residual."
    elif run.update_rule == "newton":
        derivative = previous.miss_derivative
        latex = (
            rf"s_{{{shot.number}}} = s_{{{shot.number - 1}}} - "
            rf"\frac{{\phi_{{{shot.number - 1}}}}}{{d\phi/ds}} = "
            rf"{fmt(previous.slope)} - \frac{{{fmt(previous.miss)}}}{{{fmt(derivative)}}} = "
            rf"{fmt(shot.slope)}"
        )
        note = "Newton update from the integrated sensitivity u(b), v(b)."
    else:
        latex = (
            rf"s_{{{shot.number}}} = s_{{{shot.number - 1}}} - \phi_{{{shot.number - 1}}}"
            rf"\frac{{s_{{{shot.number - 1}}} - s_{{{shot.number - 2}}}}}"
            rf"{{\phi_{{{shot.number - 1}}} - \phi_{{{shot.number - 2}}}}} = "
            rf"{fmt(previous.slope)} - ({fmt(previous.miss)})"
            rf"\frac{{{fmt(previous.slope - before.slope)}}}"
            rf"{{{fmt(previous.miss - before.miss)}}} = {fmt(shot.slope)}"
        )
        note = "Secant update through the last two (slope, miss) points."
    if "backtracked" in shot.note:
        note += " " + shot.note.capitalize() + "."
    return Step(title=f"Shot {shot.number}: slope update", latex=latex, note=note)


def working_steps(bvp: BVP, run: ShootingRun, s1: float, s2: float) -> list[Step]:
    """The setup, reduction, detection, first step, updates and verification."""
    decimals = bvp.decimals
    def fmt(value: float | None) -> str:
        return _fmt(value, decimals)
    steps = [
        Step(
            title="Problem and boundary conditions",
            latex=(
                rf"y'' = f(x, y, z),\qquad x \in [{fmt(bvp.a)}, {fmt(bvp.b)}],\qquad "
                rf"y({fmt(bvp.a)}) = {fmt(bvp.alpha)}"
                rf"\\[1mm] \text{{right: }}\ {bvp.right_latex}"
                rf"\\[1mm] h = {fmt(bvp.h)},\qquad N = {bvp.n}"
            ),
            note=(
                "The derivative y' is called z. Both methods can use the same problem "
                "so their results are comparable."
            ),
        ),
        Step(
            title="Reduce to a first-order system",
            latex=(
                rf"y' = z,\qquad z' = f(x, y, z) = {expr_to_latex(bvp.expr)}"
                rf"\\[1mm] (y({fmt(bvp.a)}), z({fmt(bvp.a)})) = ({fmt(bvp.alpha)}, s),"
                rf"\qquad s_1 = {fmt(s1)},\quad s_2 = {fmt(s2)}"
                rf"\\[1mm] \phi(s) = "
                + (
                    rf"y({fmt(bvp.b)}; s) - {fmt(bvp.beta)}"
                    if bvp.bc_right == DIRICHLET
                    else rf"z({fmt(bvp.b)}; s) + {fmt(bvp.kappa)}y({fmt(bvp.b)}; s) - {fmt(bvp.gamma)}"
                )
            ),
            note="Solving phi(s) = 0 solves the boundary value problem.",
        ),
    ]
    if bvp.linearity is not None:
        steps.append(
            Step(
                title="Linearity test",
                latex=(
                    r"f_{yy} = f_{zz} = f_{yz} = 0 \;\Rightarrow\; "
                    r"y'' = p(x)y' + q(x)y + r(x)"
                    rf"\\[1mm] {bvp.linearity.latex}"
                ),
                note="Linear: phi is affine, so one secant interpolation is exact.",
            )
        )
    else:
        steps.append(
            Step(
                title="Linearity test",
                latex=(
                    r"f_{yy},\ f_{zz}\ \text{or}\ f_{yz} \neq 0 "
                    r"\;\Rightarrow\; \text{nonlinear problem}"
                ),
                note=(
                    "Nonlinear: iterate the secant update"
                    + (
                        " with the integrated sensitivity equations."
                        if run.update_rule == "newton"
                        else "."
                    )
                ),
            )
        )
    if run.update_rule == "newton":
        steps.append(
            Step(
                title="Sensitivity system for Newton",
                latex=(
                    r"u = \frac{\partial y}{\partial s},\quad v = \frac{\partial z}{\partial s}"
                    r"\\[1mm] u' = v,\qquad v' = f_y u + f_z v,"
                    rf"\qquad u({fmt(bvp.a)}) = 0,\quad v({fmt(bvp.a)}) = 1"
                    rf"\\[1mm] \frac{{d\phi}}{{ds}} = "
                    + (
                        r"u(b)"
                        if bvp.bc_right == DIRICHLET
                        else rf"v(b) + {fmt(bvp.kappa)}u(b)"
                    )
                ),
                note="The augmented system (y, z, u, v) uses the same RK4 stepper.",
            )
        )
    if run.shots:
        steps.append(_first_shot_step(bvp, run.shots[0]))
    # Shot 2 is the second user guess, not a correction, so updates start at 3.
    for shot in run.shots[2:]:
        steps.append(_update_step(bvp, run, shot))
    final = run.final
    if final is not None and math.isfinite(final.miss):
        residual = (
            rf"y({fmt(bvp.b)}) - {fmt(bvp.beta)} = {fmt(final.y_end)} - {fmt(bvp.beta)} = "
            rf"{fmt(final.miss)}"
            if bvp.bc_right == DIRICHLET
            else rf"z({fmt(bvp.b)}) + {fmt(bvp.kappa)}y({fmt(bvp.b)}) - {fmt(bvp.gamma)} = "
            rf"{fmt(final.z_end)} + {fmt(bvp.kappa)}({fmt(final.y_end)}) - {fmt(bvp.gamma)} = "
            rf"{fmt(final.miss)}"
        )
        steps.append(
            Step(
                title="Convergence check",
                latex=(
                    rf"|\phi(s^{{*}})| = {fmt(abs(final.miss))}"
                    rf"\quad\text{{vs tolerance }}\ {fmt(bvp.tolerance)}"
                    rf"\\[1mm] {residual}"
                    rf"\\[1mm] s^{{*}} = {fmt(final.slope)},\qquad "
                    rf"y({fmt(bvp.b)}) \approx {fmt(final.y_end)}"
                ),
                note=(
                    "The final shot satisfies the right boundary condition to shooting "
                    "(RK4) accuracy."
                    if run.status == SolveStatus.CONVERGED
                    else "Best available shot when the run stopped."
                ),
            )
        )
    if bvp.targets and run.xs:
        values = interpolate_targets(bvp, run.xs, run.ys)
        if all(math.isfinite(value) for value in values):
            lines = [
                rf"y({fmt(x)}) \approx {fmt(value)}"
                for x, value in zip(bvp.targets, values, strict=True)
            ]
            steps.append(
                Step(
                    title="Values at the target x",
                    latex=r"\\[1mm]".join(lines),
                    note="Linearly interpolated from the final RK4 grid.",
                )
            )
    if run.status != SolveStatus.CONVERGED:
        safe_message = run.message.replace("&", r"\&").replace("%", r"\%")
        steps.append(
            Step(
                title=f"Stopped: {run.status}",
                latex=rf"\text{{{safe_message}}}",
                note="See the warnings for a suggested fix.",
            )
        )
    return steps


# ---------------------------------------------------------------------------
# Plot
# ---------------------------------------------------------------------------


def shooting_plot(
    bvp: BVP, run: ShootingRun, reference: Any, title: str = "Shooting: all trial solutions"
) -> PlotPayload:
    """All shots (faded except the final one) plus the miss-versus-slope panel."""
    traces: list[dict[str, Any]] = []
    for shot in run.shots[:-1]:
        if len(shot.steps) < 2 or not math.isfinite(shot.miss):
            continue
        traces.append(
            {
                "type": "scatter",
                "mode": "lines",
                "name": f"shot {shot.number}: s = {shot.slope:g}",
                "x": [step.x for step in shot.steps],
                "y": [step.y[0] for step in shot.steps],
                "line": {"color": "#94a3b8", "width": 1},
                "opacity": 0.45,
                "xaxis": "x",
                "yaxis": "y",
            }
        )
    if run.final is not None and run.final.steps:
        traces.append(
            {
                "type": "scatter",
                "mode": "lines+markers",
                "name": f"final: s = {run.final.slope:g}",
                "x": [step.x for step in run.final.steps],
                "y": [step.y[0] for step in run.final.steps],
                "line": {"color": "#2563eb", "width": 3},
                "marker": {"size": 5, "color": "#2563eb"},
                "xaxis": "x",
                "yaxis": "y",
            }
        )
    traces.extend(boundary_markers(bvp))
    if reference is not None or bvp.exact is not None:
        traces.append(exact_curve(bvp, reference))
    if run.secant_path:
        slopes = [point[0] for point in run.secant_path]
        misses = [point[1] for point in run.secant_path]
        traces.append(
            {
                "type": "scatter",
                "mode": "lines+markers",
                "name": "secant path: phi(s)",
                "x": slopes,
                "y": misses,
                "line": {"color": "#f59e0b"},
                "marker": {"size": 7, "color": "#f59e0b", "symbol": "x"},
                "xaxis": "x2",
                "yaxis": "y2",
            }
        )
        low, high = min(slopes), max(slopes)
        margin = max(0.1 * (high - low), 0.1)
        traces.append(
            {
                "type": "scatter",
                "mode": "lines",
                "name": "phi = 0",
                "x": [low - margin, high + margin],
                "y": [0.0, 0.0],
                "line": {"color": "#dc2626", "dash": "dash", "width": 1},
                "xaxis": "x2",
                "yaxis": "y2",
            }
        )
    layout = two_panel_layout(title, second_title="miss phi(s) versus slope s")
    layout["yaxis2"]["title"] = {"text": "phi(s)"}
    return PlotPayload(traces=traces, layout=layout)


# ---------------------------------------------------------------------------
# Response assembly
# ---------------------------------------------------------------------------


def _runner(bvp: BVP, n: int, s1: float, s2: float, update: str) -> Any:
    """Run shooting on a refined grid for the shared grid-refinement study."""
    run = run_shooting(bvp, s1, s2, update, n=n)
    if run.status != SolveStatus.CONVERGED:
        return [], [], False
    return run.xs, run.ys, True


@register(META)
def solve(inputs: dict[str, Any], limits: SolverLimits) -> SolveResponse:
    """Shoot for the missing initial slope and return the unified response."""
    del limits
    bvp = prepare_bvp(inputs)
    s1 = float(inputs.get("s1", 0.0))
    s2 = float(inputs.get("s2", 1.0))
    update = str(inputs.get("update_rule") or "secant")
    run = run_shooting(bvp, s1, s2, update)
    warnings = [run.message, *run.warnings] if run.message else list(run.warnings)
    reference = None
    if inputs.get("verify_with_scipy") or (inputs.get("compare") and bvp.exact is None):
        reference = reference_solution(bvp, note_sink=warnings)

    errors = error_series(bvp, run.xs, run.ys, reference)
    error = max_error(errors[1])
    exact_error = max_error(
        [
            abs(y - float(bvp.exact(x)))
            if bvp.exact is not None and math.isfinite(float(bvp.exact(x)))
            else None
            for x, y in zip(run.xs, run.ys, strict=True)
        ]
    )
    target_values = interpolate_targets(bvp, run.xs, run.ys)

    tables: list[DataTable] = [shots_table(run, bvp.decimals)]
    if run.xs:
        tables.append(solution_table(bvp, run, reference, bvp.decimals))
    if bvp.targets and target_values and all(math.isfinite(value) for value in target_values):
        tables.append(
            targets_table(bvp, bvp.targets, target_values, reference, bvp.decimals)
        )
    tables.append(
        summary_table(
            bvp,
            [
                ("Problem type", run.problem_type),
                ("Update rule", run.update_rule),
                ("Initial slope y'(a)", run.initial_slope),
                ("y(b)", run.ys[-1] if run.ys else None),
                ("Boundary miss phi", run.boundary_miss),
                ("Shots", run.shots_count),
                ("Max |error| vs exact", exact_error),
            ],
            bvp.decimals,
        )
    )

    plot = shooting_plot(bvp, run, reference)

    if inputs.get("step_study"):
        study = step_study(
            bvp, lambda problem, count: _runner(problem, count, s1, s2, update), reference=reference
        )
        warnings.extend(study.notices)
        if study.table is not None:
            tables.append(study.table)
        if study.orders is not None:
            tables.append(study.orders)

    if inputs.get("compare"):
        comparison = compare_methods(bvp, shooting_run=run, reference=reference)
        warnings.extend(comparison.notices)
        if comparison.table is not None:
            tables.append(comparison.table)
        if comparison.plot is not None:
            plot = comparison.plot

    result: dict[str, Any] = {
        "a": bvp.a,
        "b": bvp.b,
        "alpha": bvp.alpha,
        "bc_right": bvp.bc_right,
        "beta": bvp.beta,
        "kappa": bvp.kappa,
        "gamma": bvp.gamma,
        "h": bvp.h,
        "N": bvp.n,
        "initial_slope": run.initial_slope,
        "y_at_b": run.ys[-1] if run.ys else None,
        "boundary_miss": run.boundary_miss,
        "shots": run.shots_count,
        "update_rule": run.update_rule,
        "problem_type": run.problem_type,
        "max_error_vs_exact": exact_error,
        "max_error_vs_reference": error,
        "target_values": target_values,
        "target_x": bvp.targets,
        "status_detail": run.message,
    }
    return SolveResponse(
        method=META.id,
        status=run.status,
        result=result,
        steps=working_steps(bvp, run, s1, s2),
        tables=tables,
        plot=plot,
        errors=ErrorInfo(absolute=error),
        warnings=warnings,
    )


__all__ = ["META", "shooting_plot", "shots_table", "solve", "working_steps"]
