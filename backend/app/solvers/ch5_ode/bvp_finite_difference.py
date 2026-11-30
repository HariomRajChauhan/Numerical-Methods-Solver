"""Finite-difference method for two-point boundary value problems (Chapter 5).

Central differences turn ``y'' = f(x, y, y')`` into a tridiagonal system for the
grid values. Affine problems are solved once with the Thomas algorithm; nonlinear
problems use Newton corrections from the same tridiagonal Jacobian, with a short
exam-style derivation and the unified solver response.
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
    SolveResponse,
    SolverLimits,
    SolveStatus,
    Step,
)
from app.core.parser import expr_to_latex
from app.core.registry import register
from app.solvers._common import boolean_field, format_num, function_field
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
from app.solvers.ch5_ode._fdm import FDMRun, coefficient_rows, run_fd

_FDM_EXAMPLE = {
    "function": "y",
    "a": 0.0,
    "b": 1.0,
    "alpha": 0.0,
    "bc_right": "dirichlet",
    "beta": 1.0,
    "step_mode": "steps",
    "n": 10,
    "tolerance": 1e-8,
    "max_iterations": 30,
    "exact_solution": "sinh(x)/sinh(1)",
    "targets": [0.5],
    "decimal_precision": 6,
}


def _fdm_schema() -> list[InputField]:
    """The shared BVP form plus an optional nonlinear initial guess."""
    extra = [
        function_field(
            key="y0",
            label="Initial guess y0(x) (nonlinear)",
            variable="x",
            placeholder="4 - 3*x",
            required=False,
            help=(
                "Optional starting curve for Newton's method. A straight line between "
                "the boundary values is used when this is blank."
            ),
        ),
        boolean_field("step_study", "Grid refinement study (N, 2N, 4N)", False),
    ]
    return bvp_schema(*extra, default_tolerance=1e-8, default_max_iterations=30)


META = MethodMeta(
    id="bvp_finite_difference",
    chapter=Chapter.CH5_ODE,
    name="Boundary Value Problems (Finite Difference)",
    summary=(
        "Replace the derivatives by central differences, then solve the resulting "
        "tridiagonal system directly or by Newton iteration."
    ),
    variables=["x", "y", "z"],
    theory=(
        "A finite-difference method discretises the interval [a, b] into N equal "
        "subintervals and solves only for the grid values y_i = y(x_i). Centred "
        "differences approximate y''(x_i) and y'(x_i) with second-order accuracy, "
        "turning y'' = f(x, y, y') into a tridiagonal algebraic system. For affine f "
        "the system is linear and one Thomas solve gives the answer. For nonlinear "
        "f, Newton's method solves J delta = -F repeatedly; J has the same tridiagonal "
        "structure, so each iteration is cheap. Dirichlet values are moved to the "
        "right-hand side; a Robin (or Neumann) right condition is imposed at node N "
        "using a second-order ghost point, so the boundary stencil stays second order "
        "and the matrix stays tridiagonal. A negligible Thomas pivot is retried with a "
        "pivoted banded solve instead of being called singular; only an ill-conditioned "
        "solve (cond > 1e14) is reported as failed. Near resonance the condition number "
        "grows far beyond the normal 0.4*N^2 and a warning is emitted; it becomes a failed "
        "solve with the message 'the BVP likely has no solution at this resonance' only "
        "when the grid values are also implausibly large for the boundary data. A dense "
        "SciPy solve_bvp reference is opt-in and capped by max_nodes, tolerance and "
        "wall-clock time. Different initial guesses can find different nonlinear branches."
    ),
    formulas=[
        LabeledLatex(
            label="Centred stencil",
            latex=(
                r"y''(x_i) \approx \frac{y_{i-1} - 2y_i + y_{i+1}}{h^2},\qquad "
                r"y'(x_i) \approx \frac{y_{i+1} - y_{i-1}}{2h}"
            ),
        ),
        LabeledLatex(
            label="Scaled linear coefficients",
            latex=r"a_i = 1+\frac{h p_i}{2},\quad b_i = -(2+h^2 q_i),\quad c_i = 1-\frac{h p_i}{2},\quad d_i = h^2 r_i",
        ),
        LabeledLatex(
            label="Dirichlet boundary",
            latex=r"y_0 = \alpha,\qquad y_N = \beta",
        ),
        LabeledLatex(
            label="Second-order ghost point",
            latex=r"y_{N+1} = y_{N-1}+2h(\gamma-\kappa y_N),\quad y'(b)+\kappa y(b)=\gamma",
        ),
        LabeledLatex(
            label="Ghost row",
            latex=r"(a_N+c_N)y_{N-1}+(b_N-2h\kappa c_N)y_N=h^2 r_N-2h\gamma c_N",
        ),
        LabeledLatex(
            label="Newton correction",
            latex=r"J(y^{(k)})\,\delta^{(k)} = -h^2F(y^{(k)}),\qquad y^{(k+1)} = y^{(k)}+\lambda_k\delta^{(k)}",
        ),
        LabeledLatex(
            label="Scaled Jacobian entries",
            latex=r"J_{i,i-1} = 1+\frac{h f_z}{2},\quad J_{i,i} = -2-h^2 f_y,\quad J_{i,i+1} = 1-\frac{h f_z}{2}",
        ),
    ],
    pseudocode=(
        "FiniteDifferenceBVP(f, a, b, alpha, bc, h/N, tol, max_iter, y0):\n"
        "    build the grid x_i = a + i*h and the unknown vector y_1..y_N\n"
        "    for each interior node i:\n"
        "        F_i <- (y_{i-1}-2y_i+y_{i+1})/h^2 - f(x_i,y_i,(y_{i+1}-y_{i-1})/2h)\n"
        "    impose y(b)=beta, or eliminate the ghost y_(N+1)=y_(N-1)+2h(gamma-kappa*y_N)\n"
        "    if f is linear in (y, z):\n"
        "        assemble scaled a_i, b_i, c_i, d_i and solve once with Thomas\n"
        "    else while iterations < max_iter:\n"
        "        assemble the tridiagonal Jacobian J from df/dy and df/dz\n"
        "        solve J*delta = -h^2F with Thomas, or pivoted banded on a zero pivot\n"
        "        choose lambda by residual reduction; y <- y + lambda*delta\n"
        "        stop when max|delta| < tol\n"
        "    return the grid, computed slopes and residual summary"
    ),
    input_schema=_fdm_schema(),
    examples=[
        MethodExample(
            name="Linear Dirichlet: y'' = y, y(0) = 0, y(1) = 1",
            description="Exact y = sinh(x)/sinh(1); one tridiagonal solve on N = 10.",
            inputs=_FDM_EXAMPLE,
        ),
        MethodExample(
            name="Neumann: y'' = y, y(0) = 0, y'(1) = cosh(1)",
            description="Exact y = sinh(x); kappa = 0 gives a Neumann right condition.",
            inputs={
                **_FDM_EXAMPLE,
                "bc_right": "robin",
                "beta": None,
                "kappa": 0.0,
                "gamma": 1.5430806348152437,
                "exact_solution": "sinh(x)",
            },
        ),
        MethodExample(
            name="Nonlinear: y'' = 1.5 y^2, y(0) = 4, y(1) = 1",
            description="Newton from y0 = 4 - 3x converges to y = 4/(1+x)^2.",
            inputs={
                **_FDM_EXAMPLE,
                "function": "1.5*y^2",
                "alpha": 4.0,
                "n": 100,
                "y0": "4-3*x",
                "exact_solution": "4/(1+x)^2",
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


def _tex_text(value: str) -> str:
    """Escape a plain note for safe KaTeX rendering."""
    return value.replace("&", r"\&").replace("%", r"\%").replace("#", r"\#").replace("_", r"\_")


def iteration_table(run: FDMRun, decimals: int) -> DataTable:
    """One row per direct solve or Newton correction, with norms and lambda."""
    rows: list[list[Any]] = []
    if run.method == "direct":
        for step in run.steps:
            rows.append(
                [
                    step.iteration,
                    _fmt(step.norm_residual, decimals),
                    _fmt(step.max_residual, decimals),
                    _fmt(run.condition_number, decimals),
                    run.linear_solver,
                    step.note,
                ]
            )
        columns = ["iteration", "||F||_2", "max|F|", "cond", "linear solver", "note"]
        title = "Direct tridiagonal solve"
    else:
        for step in run.steps:
            rows.append(
                [
                    step.iteration,
                    _fmt(step.norm_residual, decimals),
                    _fmt(step.norm_delta, decimals),
                    _fmt(step.lambd, decimals),
                    _fmt(step.max_residual, decimals),
                    step.note,
                ]
            )
        columns = ["iteration", "||F||_2", "||delta||_2", "lambda", "max|F|", "note"]
        title = "Newton iterations and residuals"
    return DataTable(title=title, columns=columns, rows=rows)


def thomas_sweep_table(run: FDMRun, decimals: int) -> DataTable:
    """Every forward-sweep row: N-1 for Dirichlet, N for Robin/Neumann."""
    return DataTable(
        title="Thomas sweep table",
        columns=["row", "a_i", "pivot m", "c'", "d'"],
        rows=[
            [
                number,
                _fmt(lower, decimals),
                _fmt(pivot, decimals),
                _fmt(c_prime, decimals),
                _fmt(d_prime, decimals),
            ]
            for number, lower, pivot, c_prime, d_prime in run.sweep_rows
        ],
    )


def coefficient_table(
    bvp: BVP, run: FDMRun, decimals: int, limit: int = 8
) -> DataTable:
    """The first tridiagonal equations with all coefficients substituted."""
    if not run.initial_ys:
        return DataTable(title="Tridiagonal coefficients", columns=[], rows=[])
    rows = coefficient_rows(bvp, run.xs, run.initial_ys, bvp.h)[:limit]
    return DataTable(
        title="Tridiagonal equations (first rows)",
        columns=["row", "a_i", "b_i", "c_i", "right side"],
        rows=[
            [
                number,
                _fmt(lower, decimals),
                _fmt(diag, decimals),
                _fmt(upper, decimals),
                _fmt(rhs, decimals),
            ]
            for number, lower, diag, upper, rhs in rows
        ],
    )


def solution_table(
    bvp: BVP, run: FDMRun, reference: Any, decimals: int
) -> DataTable:
    """The final grid values with exact/reference values and errors."""
    values, errors = error_series(bvp, run.xs, run.ys, reference)
    rows: list[list[Any]] = []
    for index, (x, y, z) in enumerate(zip(run.xs, run.ys, run.zs, strict=True)):
        exact = values[index] if index < len(values) else None
        error = errors[index] if index < len(errors) else None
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
        title="Finite-difference solution",
        columns=["i", "x_i", "y_i", "y'_i", reference_label(bvp), "|error|"],
        rows=rows,
    )


# ---------------------------------------------------------------------------
# Exam-style working
# ---------------------------------------------------------------------------


def _first_equation_step(bvp: BVP, run: FDMRun) -> Step | None:
    """Show the first tridiagonal equation with substituted coefficients."""
    if not run.initial_ys:
        return None
    rows = coefficient_rows(bvp, run.xs, run.initial_ys, bvp.h)
    if not rows:
        return None
    _, lower, diag, upper, rhs = rows[0]
    decimals = bvp.decimals
    fmt = _fmt
    latex = (
        rf"a_1 y_0 + b_1 y_1 + c_1 y_2 = d_1"
        rf"\\[1mm] ({fmt(lower, decimals)})({fmt(bvp.alpha, decimals)}) "
        rf"+ ({fmt(diag, decimals)})y_1 + ({fmt(upper, decimals)})y_2 "
        rf"= {fmt(rhs, decimals)}"
    )
    if bvp.linearity is not None:
        latex += rf"\\[1mm] {bvp.linearity.latex}"
    note = (
        "This is the first row of the tridiagonal system; the remaining rows use "
        "the same stencil and are solved by the Thomas algorithm."
    )
    return Step(title="Assemble the first equations", latex=latex, note=note)


def working_steps(bvp: BVP, run: FDMRun, s1: float, s2: float) -> list[Step]:
    """The setup, stencil, substituted equations, iterations and verification."""
    del s1, s2
    decimals = bvp.decimals
    fmt = _fmt
    steps = [
        Step(
            title="Problem and boundary conditions",
            latex=(
                rf"y'' = f(x, y, z),\qquad x \in [{fmt(bvp.a, decimals)}, {fmt(bvp.b, decimals)}],"
                rf"\qquad y({fmt(bvp.a, decimals)}) = {fmt(bvp.alpha, decimals)}"
                rf"\\[1mm] \text{{right: }}\ {bvp.right_latex}"
                rf"\\[1mm] h = {fmt(bvp.h, decimals)},\qquad N = {bvp.n}"
            ),
            note="The grid has N + 1 nodes; the unknowns are the interior values.",
        ),
        Step(
            title="Centred finite-difference stencil",
            latex=(
                r"\frac{y_{i-1} - 2y_i + y_{i+1}}{h^2} = "
                rf"f(x_i, y_i, \frac{{y_{{i+1}} - y_{{i-1}}}}{{2h}})"
                rf"\\[1mm] f(x, y, z) = {expr_to_latex(bvp.expr)}"
            ),
            note="Centred differences are second order; each interior node gives one equation.",
        ),
    ]
    first = _first_equation_step(bvp, run)
    if first is not None:
        steps.append(first)
    if bvp.bc_right != DIRICHLET:
        steps.append(
            Step(
                title="Right boundary equation (second-order ghost point)",
                latex=(
                    rf"y_{{{bvp.n + 1}}} = y_{{{bvp.n - 1}}} + 2h("
                    rf"{fmt(bvp.gamma, decimals)} - {fmt(bvp.kappa, decimals)}y_{{{bvp.n}}})"
                    rf"\\[1mm] ({'a_N + c_N'})y_{{{bvp.n - 1}}}"
                    rf"+ (b_N - 2h\kappa c_N)y_{{{bvp.n}}} "
                    rf"= h^2 r_N - 2h\gamma c_N"
                ),
                note=(
                    "Eliminating the ghost point keeps the boundary approximation second "
                    "order and the matrix tridiagonal; kappa = 0 is Neumann."
                ),
            )
        )
    if run.method == "newton":
        steps.append(
            Step(
                title="Newton linearisation",
                latex=(
                    r"J_{i,i-1} = 1+\frac{h f_z}{2},\quad "
                    r"J_{i,i} = -2-h^2 f_y,\quad "
                    r"J_{i,i+1} = 1-\frac{h f_z}{2}"
                    r"\\[1mm] J\,\delta^{(k)} = -h^2 F(y^{(k)}),\quad "
                    r"y^{(k+1)} = y^{(k)} + \lambda_k\delta^{(k)}"
                ),
                note="The same tridiagonal solver handles each Newton correction.",
            )
        )
        for step in run.steps:
            steps.append(
                Step(
                    title=f"Iteration {step.iteration}: correction",
                    latex=(
                        rf"\|F^{{({step.iteration})}}\|_2 = "
                        rf"{fmt(step.norm_residual, decimals)},\qquad "
                        rf"\|\delta^{{({step.iteration})}}\|_2 = "
                        rf"{fmt(step.norm_delta, decimals)},\qquad "
                        rf"\lambda_{{{step.iteration}}} = {fmt(step.lambd, decimals)}"
                        rf"\\[1mm] \max_i|\delta_i| = {fmt(step.max_delta, decimals)}"
                        rf"\qquad\text{{vs tolerance }}\ {fmt(bvp.tolerance, decimals)}"
                        rf"\\[1mm] \max_i|F_i| = {fmt(step.max_residual, decimals)}"
                    ),
                    note=step.note,
                )
            )
    for note in run.solver_notes:
        steps.append(
            Step(
                title="Linear solver note",
                latex=rf"\text{{{_tex_text(note)}}}",
                note=note,
            )
        )
    residual = run.boundary_residual
    if residual is not None and math.isfinite(residual):
        right_residual = (
            rf"y({fmt(bvp.b, decimals)}) - {fmt(bvp.beta, decimals)} = "
            rf"{fmt(run.ys[-1], decimals)} - {fmt(bvp.beta, decimals)} = {fmt(residual, decimals)}"
            if bvp.bc_right == DIRICHLET
            else rf"\frac{{3y_{bvp.n} - 4y_{bvp.n-1} + y_{bvp.n-2}}}"
            rf"{{2({fmt(bvp.h, decimals)})}} + {fmt(bvp.kappa, decimals)}y_{bvp.n} "
            rf"- {fmt(bvp.gamma, decimals)} = {fmt(residual, decimals)}"
        )
        steps.append(
            Step(
                title="Convergence check",
                latex=(
                    rf"\max_i|F_i| = {fmt(run.max_residual, decimals)}"
                    rf"\\[1mm] {right_residual}"
                ),
                note=(
                    "The discrete equations are satisfied to the requested tolerance."
                    if run.status == SolveStatus.CONVERGED
                    else "Best available grid when the run stopped."
                ),
            )
        )
    if bvp.targets and run.xs and run.ys:
        values = interpolate_targets(bvp, run.xs, run.ys)
        if all(math.isfinite(value) for value in values):
            lines = [
                rf"y({fmt(x, decimals)}) \approx {fmt(value, decimals)}"
                for x, value in zip(bvp.targets, values, strict=True)
            ]
            steps.append(
                Step(
                    title="Values at the target x",
                    latex=r"\\[1mm]".join(lines),
                    note="Linearly interpolated from the computed grid.",
                )
            )
    if run.status != SolveStatus.CONVERGED:
        detail = _tex_text(run.message)
        hint = _tex_text(run.hint) if run.hint else "See the warnings for a suggested fix."
        steps.append(
            Step(
                title=f"Stopped: {run.status}",
                latex=rf"\text{{{detail}}}\\[1mm]\text{{Hint: {hint}}}",
                note=run.hint or "See the warnings for a suggested fix.",
            )
        )
    return steps


# ---------------------------------------------------------------------------
# Plot
# ---------------------------------------------------------------------------


def fdm_plot(
    bvp: BVP,
    run: FDMRun,
    reference: Any,
    title: str = "Finite differences: numerical vs exact",
) -> PlotPayload:
    """The computed grid plus an optional log-residual panel."""
    traces: list[dict[str, Any]] = []
    if run.xs and run.ys:
        traces.append(
            {
                "type": "scatter",
                "mode": "lines+markers",
                "name": "finite differences",
                "x": run.xs,
                "y": run.ys,
                "line": {"color": "#2563eb", "width": 3},
                "marker": {"size": 5, "color": "#2563eb"},
                "xaxis": "x",
                "yaxis": "y",
            }
        )
    traces.extend(boundary_markers(bvp))
    if reference is not None or bvp.exact is not None:
        traces.append(exact_curve(bvp, reference))
    if run.steps:
        traces.append(
            {
                "type": "scatter",
                "mode": "lines+markers",
                "name": "max residual",
                "x": [step.iteration for step in run.steps],
                "y": [max(step.max_residual, 1e-16) for step in run.steps],
                "line": {"color": "#f59e0b"},
                "marker": {"size": 7, "color": "#f59e0b"},
                "xaxis": "x2",
                "yaxis": "y2",
            }
        )
    layout = two_panel_layout(
        title, second_title="maximum residual (log)", logarithmic=True
    )
    layout["yaxis2"]["title"] = {"text": "max |F|"}
    return PlotPayload(traces=traces, layout=layout)


# ---------------------------------------------------------------------------
# Response assembly
# ---------------------------------------------------------------------------


def _runner(bvp: BVP, n: int) -> tuple[list[float], list[float], bool]:
    """Run finite differences on a refined grid for the shared study."""
    run = run_fd(bvp, n=n)
    return run.xs, run.ys, run.status == SolveStatus.CONVERGED


@register(META)
def solve(inputs: dict[str, Any], limits: SolverLimits) -> SolveResponse:
    """Solve the BVP with centred differences and return the unified response."""
    del limits
    bvp = prepare_bvp(inputs)
    run = run_fd(bvp)
    warnings = [
        value
        for value in (run.message, run.hint, *run.solver_notes, *run.warnings)
        if value
    ]
    reference = None
    if inputs.get("verify_with_scipy") or (inputs.get("compare") and bvp.exact is None):
        reference = reference_solution(
            bvp, condition_number=run.condition_number, note_sink=warnings
        )

    aligned = len(run.xs) == len(run.ys)
    values, errors = error_series(bvp, run.xs, run.ys, reference) if aligned else ([], [])
    del values
    error = max_error(errors)
    exact_error = (
        max_error(
            [
                abs(y - float(bvp.exact(x)))
                if bvp.exact is not None and math.isfinite(float(bvp.exact(x)))
                else None
                for x, y in zip(run.xs, run.ys, strict=True)
            ]
        )
        if aligned
        else None
    )
    target_values = interpolate_targets(bvp, run.xs, run.ys) if aligned else []

    tables: list[DataTable] = [iteration_table(run, bvp.decimals)]
    tables.append(thomas_sweep_table(run, bvp.decimals))
    if run.initial_ys:
        tables.append(coefficient_table(bvp, run, bvp.decimals))
    if run.xs and run.ys:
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
                ("Solution method", run.method),
                ("Iterations / solves", run.iterations),
                ("Newton iterations", run.newton_iterations),
                ("Max |delta|", run.max_delta),
                ("Max |residual|", run.max_residual),
                ("Linear solver", run.linear_solver),
                ("Condition number", run.condition_number),
                ("Right boundary residual", run.boundary_residual),
                ("Max |error| vs exact", exact_error),
            ],
            bvp.decimals,
        )
    )

    plot = fdm_plot(bvp, run, reference)

    if inputs.get("step_study"):
        study = step_study(
            bvp,
            lambda problem, count: _runner(problem, count),
            reference=reference,
            label="grid",
        )
        warnings.extend(study.notices)
        if study.table is not None:
            tables.append(study.table)
        if study.orders is not None:
            tables.append(study.orders)

    if inputs.get("compare"):
        comparison = compare_methods(bvp, fd_run=run, reference=reference)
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
        "iterations": run.iterations,
        "linear_solves": run.linear_solves,
        "newton_iterations": run.newton_iterations,
        "method": run.method,
        "problem_type": run.problem_type,
        "max_delta": run.max_delta,
        "max_residual": run.max_residual,
        "linear_solver": run.linear_solver,
        "condition_number": run.condition_number,
        "boundary_residual": run.boundary_residual,
        "y_at_b": run.ys[-1] if run.ys else None,
        "max_error_vs_exact": exact_error,
        "max_error_vs_reference": error,
        "target_values": target_values,
        "target_x": bvp.targets,
        "status_detail": run.message,
        "hint": run.hint,
    }
    return SolveResponse(
        method=META.id,
        status=run.status,
        result=result,
        steps=working_steps(bvp, run, 0.0, 1.0),
        tables=tables,
        plot=plot,
        errors=ErrorInfo(absolute=error),
        warnings=warnings,
    )


__all__ = [
    "META",
    "fdm_plot",
    "iteration_table",
    "solve",
    "thomas_sweep_table",
    "working_steps",
]
