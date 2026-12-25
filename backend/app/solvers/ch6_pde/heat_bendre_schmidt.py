"""One-dimensional heat equation by the explicit Bender-Schmidt scheme (Syllabus 6.4)."""

from __future__ import annotations

from typing import Any

import numpy as np

from app.core.models import (
    Chapter,
    LabeledLatex,
    MethodExample,
    MethodMeta,
    SolveResponse,
    SolverLimits,
    Step,
)
from app.core.registry import register
from app.solvers._common import format_num
from app.solvers.ch6_pde._marching import (
    MAX_WORKED_NODES,
    STABILITY_TOLERANCE,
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
from app.solvers.ch6_pde._pde_common import bracketed, compact

META = MethodMeta(
    id="heat_bendre_schmidt",
    chapter=Chapter.CH6_PDE,
    variables=["x", "t"],
    name="Heat Equation (Bender-Schmidt)",
    summary="Explicit finite-difference scheme for the 1-D heat equation; stable when r <= 1/2.",
    theory=(
        "The heat equation u_t = alpha u_xx describes the temperature of a rod of length L with "
        "given end temperatures and a given initial temperature.\n\n"
        "The rod is divided into nx intervals of size h = L/nx and time into steps of size k. "
        "A forward difference in time and a central difference in space give the explicit "
        "Bender-Schmidt scheme, with r = alpha k / h^2:\n"
        "  u(i,j+1) = r u(i-1,j) + (1 - 2r) u(i,j) + r u(i+1,j).\n"
        "Every new value follows directly from three values of the previous time level. For "
        "r = 1/2 it is simply the average of the two neighbours.\n\n"
        "The scheme is stable only when r <= 1/2, that is k <= h^2 / (2 alpha). Beyond that "
        "limit errors grow from step to step and the values eventually oscillate without bound.\n\n"
        "The truncation error is of order k + h^2. With r held constant k is proportional to "
        "h^2, so halving h (and dividing k by 4) divides the error by about 4."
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
            label="Bender-Schmidt scheme",
            latex=r"u_{i,j+1} = r\,u_{i-1,j} + (1 - 2r)\,u_{i,j} + r\,u_{i+1,j}",
        ),
        LabeledLatex(
            label="Special case r = 1/2",
            latex=r"u_{i,j+1} = \frac{u_{i-1,j} + u_{i+1,j}}{2}",
        ),
        LabeledLatex(
            label="Stability",
            latex=r"r \leq \frac{1}{2} \quad \text{or} \quad k \leq \frac{h^2}{2\alpha}",
        ),
    ],
    pseudocode=(
        "BenderSchmidt(alpha, L, nx, k, steps, initial, left, right):\n"
        "    h <- L/nx;  r <- alpha*k/h^2          # stable when r <= 1/2\n"
        "    u[i] <- initial(i*h) for every node i\n"
        "    for j = 1 .. steps:\n"
        "        for each interior i:\n"
        "            new[i] <- r*u[i-1] + (1 - 2*r)*u[i] + r*u[i+1]\n"
        "        new[0] <- left(j*k);  new[nx] <- right(j*k)\n"
        "        u <- new"
    ),
    input_schema=heat_fields(),
    examples=[
        MethodExample(
            name="Rod with u(x, 0) = x(4 - x)",
            description="u_xx = 2 u_t with h = k = 1, so r = 1/2: each value is an average.",
            inputs={
                "alpha": 0.5,
                "length": 4,
                "nx": 4,
                "step_mode": "k",
                "k": 1,
                "steps": 5,
                "initial": "x*(4-x)",
            },
        ),
        MethodExample(
            name="Sine profile with exact solution",
            description="r = 0.4 with errors and the observed order (about 2).",
            inputs={
                "alpha": 1,
                "length": 1,
                "nx": 10,
                "step_mode": "r",
                "r": 0.4,
                "steps": 25,
                "initial": "sin(pi*x)",
                "exact": "exp(-pi^2*t)*sin(pi*x)",
                "step_study": True,
            },
        ),
        MethodExample(
            name="Unstable step (r = 0.6)",
            description="r is above 1/2, so the values blow up. Try r = 0.5 to compare.",
            inputs={
                "alpha": 1,
                "length": 1,
                "nx": 10,
                "step_mode": "r",
                "r": 0.6,
                "steps": 60,
                "initial": "Min(x, 1-x)",
            },
        ),
    ],
)


def _scheme(mesh: Mesh, data: Data) -> list[np.ndarray]:
    r = mesh.ratio

    def interior(levels: list[np.ndarray], j: int) -> np.ndarray:
        u = levels[j - 1]
        return np.asarray(r * (u[:-2] + u[2:]) + (1 - 2 * r) * u[1:-1])

    return march(mesh, data, interior)


def _is_stable(mesh: Mesh) -> bool:
    return mesh.ratio <= 0.5 * (1 + STABILITY_TOLERANCE)


def _judge(mesh: Mesh, data: Data, levels: list[np.ndarray]) -> Verdict:
    """Unstable steps diverge once the maximum principle is violated."""
    if _is_stable(mesh):
        return Verdict(stable=True)
    largest = max(float(np.abs(level).max()) for level in levels)
    diverged = largest > data.largest * (1 + 1e-9)
    # k is proportional to r, so the largest stable step is k * (1/2) / r.
    message = (
        f"r = {mesh.ratio:.6g} is greater than 1/2, so the scheme is unstable. The largest "
        f"stable time step is k = h^2/(2 alpha) = {mesh.k * 0.5 / mesh.ratio:.6g}."
    )
    if diverged:
        message += f" The values grew to {largest:.4g}."
    else:
        message += " The values have not blown up yet within the requested steps."
    return Verdict(stable=False, diverged=diverged, warnings=[message])


def _work(mesh: Mesh, data: Data, levels: list[np.ndarray], decimals: int) -> list[Step]:
    side, centre = compact(mesh.ratio, decimals), compact(1 - 2 * mesh.ratio, decimals)
    verdict = "Stable, because r <= 1/2." if _is_stable(mesh) else "Unstable, because r > 1/2."
    steps = [
        mesh_step(mesh, decimals),
        heat_ratio_step(mesh, decimals, verdict),
        Step(
            title="Update formula",
            latex=r"u_{i,j+1} = r\left(u_{i-1,j} + u_{i+1,j}\right) + (1 - 2r)\,u_{i,j}",
        ),
        Step(
            title="With r substituted",
            latex=(
                rf"u_{{i,j+1}} = {side}\left(u_{{i-1,j}} + u_{{i+1,j}}\right)"
                rf" + \left({centre}\right) u_{{i,j}}"
            ),
            note="With r = 1/2 this is the average of the two neighbours."
            if centre == "0"
            else "",
        ),
    ]
    old, new = without_noise(levels[0]), without_noise(levels[1])
    for i in range(1, min(mesh.nx, MAX_WORKED_NODES + 1)):
        left, middle, right = (bracketed(old[n], decimals) for n in (i - 1, i, i + 1))
        steps.append(
            Step(
                title=f"Level 1: x = {mesh.x(i):.6g}",
                latex=(
                    rf"u_{{{i},1}} = {side}\left({left} + {right}\right)"
                    rf" + \left({centre}\right) \times {middle} = {format_num(new[i], decimals)}"
                ),
            )
        )
    steps.append(level_step(mesh, levels, decimals))
    return steps


_METHOD = Method(
    id=META.id,
    title="Heat equation (Bender-Schmidt): u(x, t)",
    symbol="r",
    scheme=_scheme,
    judge=_judge,
    work=_work,
    time_factor=4,
    ratio_factor=1,
)


@register(META)
def solve(inputs: dict[str, Any], limits: SolverLimits) -> SolveResponse:
    """Solve u_t = alpha u_xx with the explicit Bender-Schmidt scheme."""
    return solve_heat(_METHOD, inputs)
