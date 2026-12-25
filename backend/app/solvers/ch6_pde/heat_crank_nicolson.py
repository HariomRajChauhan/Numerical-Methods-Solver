"""One-dimensional heat equation by the implicit Crank-Nicolson scheme (Syllabus 6.4)."""

from __future__ import annotations

from typing import Any

import numpy as np
from scipy.linalg import solve_banded

from app.core.models import (
    Chapter,
    DataTable,
    LabeledLatex,
    MethodExample,
    MethodMeta,
    SolveResponse,
    SolverLimits,
    Step,
)
from app.core.registry import register
from app.solvers._common import format_num
from app.solvers.ch2_linear._linear import matrix_latex
from app.solvers.ch3_interpolation._spline import thomas
from app.solvers.ch6_pde._marching import (
    MAX_SPACE_INTERVALS,
    MAX_WORKED_NODES,
    Data,
    Mesh,
    Method,
    Verdict,
    heat_fields,
    heat_ratio_step,
    level_step,
    march,
    mesh_step,
    solve_heat,
    without_noise,
)
from app.solvers.ch6_pde._pde_common import bracketed, compact, table_num

_MAX_MATRIX_UNKNOWNS = 6

META = MethodMeta(
    id="heat_crank_nicolson",
    chapter=Chapter.CH6_PDE,
    variables=["x", "t"],
    name="Heat Equation (Crank-Nicolson)",
    summary="Implicit, unconditionally stable scheme averaging the two time levels.",
    theory=(
        "The heat equation u_t = alpha u_xx describes the temperature of a rod of length L with "
        "given end temperatures and a given initial temperature.\n\n"
        "Crank-Nicolson averages the space difference at the current and the next time level. "
        "With h = L/nx and r = alpha k / h^2:\n"
        "  -(r/2) u(i-1,j+1) + (1 + r) u(i,j+1) - (r/2) u(i+1,j+1)\n"
        "      = (r/2) u(i-1,j) + (1 - r) u(i,j) + (r/2) u(i+1,j).\n"
        "Some books define r with an extra factor 1/2; here r is the same as in the "
        "Bender-Schmidt method.\n\n"
        "The new values appear on the left in groups of three, so every time step needs the "
        "solution of a tridiagonal system. The known end values are moved to the right-hand "
        "side and the system is solved by the Thomas algorithm (forward elimination and back "
        "substitution).\n\n"
        "The scheme is stable for every time step. For r > 1 it can still oscillate for a while "
        "when the data are not smooth. The error is of order h^2 + k^2, so halving both steps "
        "divides it by about 4."
    ),
    formulas=[
        LabeledLatex(
            label="Heat equation",
            latex=(
                r"\frac{\partial u}{\partial t} = \alpha \frac{\partial^2 u}{\partial x^2}, "
                r"\quad r = \frac{\alpha k}{h^2}"
            ),
        ),
        LabeledLatex(
            label="Crank-Nicolson scheme",
            latex=(
                r"-\frac{r}{2} u_{i-1,j+1} + (1+r) u_{i,j+1} - \frac{r}{2} u_{i+1,j+1} = "
                r"\frac{r}{2} u_{i-1,j} + (1-r) u_{i,j} + \frac{r}{2} u_{i+1,j}"
            ),
        ),
        LabeledLatex(
            label="Special case r = 1",
            latex=(
                r"-u_{i-1,j+1} + 4 u_{i,j+1} - u_{i+1,j+1} = u_{i-1,j} + u_{i+1,j}"
            ),
        ),
    ],
    pseudocode=(
        "CrankNicolson(alpha, L, nx, k, steps, initial, left, right):\n"
        "    h <- L/nx;  r <- alpha*k/h^2\n"
        "    u[i] <- initial(i*h) for every node i\n"
        "    for j = 1 .. steps:\n"
        "        for each interior i:\n"
        "            d[i] <- (r/2)*(u[i-1] + u[i+1]) + (1 - r)*u[i]\n"
        "        d[1]    <- d[1]    + (r/2)*left(j*k)\n"
        "        d[nx-1] <- d[nx-1] + (r/2)*right(j*k)\n"
        "        solve by Thomas:  -(r/2)*new[i-1] + (1+r)*new[i] - (r/2)*new[i+1] = d[i]\n"
        "        new[0] <- left(j*k);  new[nx] <- right(j*k)\n"
        "        u <- new"
    ),
    input_schema=heat_fields(),
    examples=[
        MethodExample(
            name="Rod with u(x, 0) = x(4 - x)",
            description="u_xx = 2 u_t with h = k = 1, so r = 1/2: three equations per step.",
            inputs={
                "alpha": 0.5,
                "length": 4,
                "nx": 4,
                "step_mode": "k",
                "k": 1,
                "steps": 3,
                "initial": "x*(4-x)",
            },
        ),
        MethodExample(
            name="Sine profile with exact solution",
            description="r = 1 with errors and the observed order (about 2).",
            inputs={
                "alpha": 1,
                "length": 1,
                "nx": 10,
                "step_mode": "r",
                "r": 1,
                "steps": 10,
                "initial": "sin(pi*x)",
                "exact": "exp(-pi^2*t)*sin(pi*x)",
                "step_study": True,
            },
        ),
    ],
)


def _system(
    mesh: Mesh, data: Data, old: np.ndarray, j: int
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Lower, main and upper diagonal and right-hand side for level ``j``."""
    half, size = mesh.ratio / 2, mesh.nx - 1
    lower, upper = np.full(size, -half), np.full(size, -half)
    lower[0] = upper[-1] = 0.0
    rhs = half * (old[:-2] + old[2:]) + (1 - mesh.ratio) * old[1:-1]
    rhs[0] += half * data.left[j]
    rhs[-1] += half * data.right[j]
    return lower, np.full(size, 1 + mesh.ratio), upper, rhs


def solve_compiled(
    lower: np.ndarray, diag: np.ndarray, upper: np.ndarray, rhs: np.ndarray
) -> np.ndarray:
    """Same elimination as ``thomas`` in compiled code, for long runs on fine meshes."""
    bands = np.array([np.roll(upper, 1), diag, np.roll(lower, -1)])
    return np.asarray(solve_banded((1, 1), bands, rhs))


def _scheme(mesh: Mesh, data: Data) -> list[np.ndarray]:
    """March with the Thomas algorithm; only refinement-study meshes exceed the size limit."""

    def interior(levels: list[np.ndarray], j: int) -> np.ndarray:
        system = _system(mesh, data, levels[j - 1], j)
        return solve_compiled(*system) if mesh.nx > MAX_SPACE_INTERVALS else thomas(*system)[0]

    return march(mesh, data, interior)


def _judge(mesh: Mesh, data: Data, levels: list[np.ndarray]) -> Verdict:
    """The scheme is always stable; a large r may still cause oscillations."""
    warnings = []
    if mesh.ratio > 1:
        warnings.append(
            f"r = {mesh.ratio:.6g} is greater than 1. The scheme is still stable, but the "
            "values may oscillate when the data are not smooth."
        )
    return Verdict(stable=True, warnings=warnings)


def _rhs_steps(mesh: Mesh, data: Data, level: np.ndarray, decimals: int) -> list[Step]:
    """Right-hand side of the first system, node by node."""
    old, rhs = without_noise(level), without_noise(_system(mesh, data, level, 1)[3])
    half, centre = compact(mesh.ratio / 2, decimals), compact(1 - mesh.ratio, decimals)
    steps = []
    for i in range(1, min(mesh.nx, MAX_WORKED_NODES + 1)):
        left, middle, right = (bracketed(old[n], decimals) for n in (i - 1, i, i + 1))
        ends = [float(data.left[1])] if i == 1 else []
        ends += [float(data.right[1])] if i == mesh.nx - 1 else []
        known = "".join(rf" + {half} \times {bracketed(v, decimals)}" for v in ends if v != 0)
        steps.append(
            Step(
                title=f"Right-hand side at x = {mesh.x(i):.6g}",
                latex=(
                    rf"d_{{{i}}} = {half}\left({left} + {right}\right)"
                    rf" + \left({centre}\right) \times {middle}{known}"
                    f" = {format_num(rhs[i - 1], decimals)}"
                ),
                note="The last term comes from the known end value at the new level."
                if known
                else "",
            )
        )
    return steps


def _matrix_step(mesh: Mesh, data: Data, level: np.ndarray, decimals: int) -> Step:
    lower, diag, upper, rhs = _system(mesh, data, level, 1)
    matrix = np.diag(diag) + np.diag(lower[1:], -1) + np.diag(upper[:-1], 1)
    names = r" \\ ".join(f"u_{{{i},1}}" for i in range(1, mesh.nx))
    column = [[value] for value in without_noise(rhs)]
    return Step(
        title="Tridiagonal system for level 1",
        latex=(
            matrix_latex(matrix, min(decimals, 4))
            + rf"\begin{{bmatrix}} {names} \end{{bmatrix}} = "
            + matrix_latex(column, decimals)
        ),
    )


def _work(mesh: Mesh, data: Data, levels: list[np.ndarray], decimals: int) -> list[Step]:
    half, diagonal = compact(mesh.ratio / 2, decimals), compact(1 + mesh.ratio, decimals)
    steps = [
        mesh_step(mesh, decimals),
        heat_ratio_step(mesh, decimals, "Crank-Nicolson is stable for every r."),
        Step(
            title="Equation at each interior node",
            latex=(
                r"-\frac{r}{2} u_{i-1,j+1} + (1+r)\,u_{i,j+1} - \frac{r}{2} u_{i+1,j+1} = d_i"
            ),
        ),
        Step(
            title="Its right-hand side",
            latex=(
                r"d_i = \frac{r}{2}\left(u_{i-1,j} + u_{i+1,j}\right) + (1-r)\,u_{i,j}"
            ),
            note="Next to an end, r/2 times the known end value at level j+1 is added.",
        ),
        Step(
            title="With r substituted",
            latex=(
                rf"-{half}\,u_{{i-1,j+1}} + {diagonal}\,u_{{i,j+1}} - {half}\,u_{{i+1,j+1}} = d_i"
            ),
        ),
        *_rhs_steps(mesh, data, levels[0], decimals),
    ]
    if mesh.nx - 1 <= _MAX_MATRIX_UNKNOWNS:
        steps.append(_matrix_step(mesh, data, levels[0], decimals))
    solved = level_step(mesh, levels[:2], decimals)
    solved.note = "Solution of the system by the Thomas algorithm (see the table). " + solved.note
    steps.append(solved)
    if len(levels) > 2:
        steps.append(level_step(mesh, levels, decimals))
    return steps


def _thomas_table(
    mesh: Mesh, data: Data, levels: list[np.ndarray], decimals: int
) -> list[DataTable]:
    """Coefficients of the first step's elimination."""
    lower, diag, upper, rhs = _system(mesh, data, levels[0], 1)
    solution, c_prime, d_prime = thomas(lower, diag, upper, rhs)
    vectors = (lower, diag, upper, without_noise(rhs), c_prime, d_prime, solution)
    rows = zip(*(list(vector) for vector in vectors), strict=True)
    return [
        DataTable(
            title="Thomas algorithm, first time step",
            columns=["i", "Lower a", "Diagonal b", "Upper c", "d", "c'", "d'", "u"],
            rows=[
                [i, *(table_num(float(value), decimals) for value in row)]
                for i, row in enumerate(rows, start=1)
            ],
        )
    ]


_METHOD = Method(
    id=META.id,
    title="Heat equation (Crank-Nicolson): u(x, t)",
    symbol="r",
    scheme=_scheme,
    judge=_judge,
    work=_work,
    time_factor=2,
    ratio_factor=2,
    extra_tables=_thomas_table,
)


@register(META)
def solve(inputs: dict[str, Any], limits: SolverLimits) -> SolveResponse:
    """Solve u_t = alpha u_xx with the implicit Crank-Nicolson scheme."""
    return solve_heat(_METHOD, inputs)
