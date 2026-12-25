"""One-dimensional wave equation by the explicit central-difference scheme (Syllabus 6.5)."""

from __future__ import annotations

from typing import Any

import numpy as np

from app.core.models import (
    Chapter,
    LabeledLatex,
    MethodExample,
    MethodMeta,
    SelectOption,
    SolveResponse,
    SolverLimits,
    Step,
)
from app.core.registry import register
from app.solvers._common import format_num, number_field
from app.solvers.ch6_pde._marching import (
    MAX_WORKED_NODES,
    STABILITY_TOLERANCE,
    Data,
    Mesh,
    Method,
    Verdict,
    level_step,
    march,
    marching_fields,
    mesh_step,
    positive,
    read_conditions,
    read_mesh,
    solve_marching,
    without_noise,
)
from app.solvers.ch6_pde._pde_common import bracketed, compact

META = MethodMeta(
    id="wave",
    chapter=Chapter.CH6_PDE,
    variables=["x", "t"],
    name="Wave Equation",
    summary="Solve the 1-D hyperbolic wave equation u_tt = c^2 u_xx with an explicit scheme.",
    theory=(
        "The wave equation u_tt = c^2 u_xx describes a vibrating string of length L. The initial "
        "shape u(x, 0) = f(x), the initial velocity u_t(x, 0) = g(x) and the motion of both ends "
        "are given.\n\n"
        "With h = L/nx, time step k and the Courant number lambda = c k / h, central differences "
        "in space and time give\n"
        "  u(i,j+1) = lambda^2 [u(i-1,j) + u(i+1,j)] + 2 (1 - lambda^2) u(i,j) - u(i,j-1).\n"
        "Each level needs the two levels before it, so the first step is special. Eliminating "
        "the fictitious level j = -1 with the central difference for u_t gives\n"
        "  u(i,1) = (lambda^2/2) [f(i-1) + f(i+1)] + (1 - lambda^2) f(i) + k g(i).\n"
        "The simpler u(i,1) = f(i) + k g(i) is only first-order accurate.\n\n"
        "The scheme is stable when lambda <= 1, that is k <= h/c. For lambda = 1 the middle term "
        "vanishes, and with g = 0 and fixed ends the values at the nodes are exact.\n\n"
        "The error is of order h^2 + k^2, so halving both steps divides it by about 4."
    ),
    formulas=[
        LabeledLatex(
            label="Wave equation",
            latex=(
                r"\frac{\partial^2 u}{\partial t^2} = c^2 \frac{\partial^2 u}{\partial x^2}, "
                r"\quad \lambda = \frac{c k}{h}"
            ),
        ),
        LabeledLatex(
            label="First time level",
            latex=(
                r"u_{i,1} = \frac{\lambda^2}{2}\left(f_{i-1} + f_{i+1}\right) "
                r"+ (1 - \lambda^2) f_i + k g_i"
            ),
        ),
        LabeledLatex(
            label="Later levels",
            latex=(
                r"u_{i,j+1} = \lambda^2\left(u_{i-1,j} + u_{i+1,j}\right) "
                r"+ 2(1 - \lambda^2) u_{i,j} - u_{i,j-1}"
            ),
        ),
        LabeledLatex(
            label="Special case (lambda = 1)",
            latex=r"u_{i,j+1} = u_{i-1,j} + u_{i+1,j} - u_{i,j-1}",
        ),
        LabeledLatex(
            label="Stability",
            latex=r"\lambda \leq 1 \quad \text{or} \quad k \leq \frac{h}{c}",
        ),
    ],
    pseudocode=(
        "Wave(c, L, nx, k, steps, f, g, left, right):\n"
        "    h <- L/nx;  s <- (c*k/h)^2             # stable when c*k/h <= 1\n"
        "    old[i] <- f(i*h) for every node i\n"
        "    for each interior i:                   # first level\n"
        "        u[i] <- (s/2)*(old[i-1] + old[i+1]) + (1 - s)*old[i] + k*g(i*h)\n"
        "    u[0] <- left(k);  u[nx] <- right(k)\n"
        "    for j = 2 .. steps:\n"
        "        for each interior i:\n"
        "            new[i] <- s*(u[i-1] + u[i+1]) + 2*(1 - s)*u[i] - old[i]\n"
        "        new[0] <- left(j*k);  new[nx] <- right(j*k)\n"
        "        old <- u;  u <- new"
    ),
    input_schema=marching_fields(
        coefficient=number_field(
            "c",
            "Wave speed c in u_tt = c^2 u_xx",
            2,
            help="Must be positive. For example u_tt = 4 u_xx means c = 2.",
        ),
        parameter=number_field(
            "courant",
            "Courant number lambda = c k / h",
            1,
            help="Used when lambda is given; then k = lambda h / c.",
        ),
        parameter_mode=SelectOption(value="lambda", label="Courant number lambda"),
        time_step=0.5,
        steps=8,
        velocity=True,
    ),
    examples=[
        MethodExample(
            name="String with u(x, 0) = x(4 - x)",
            description="u_tt = 4 u_xx with h = 1, k = 0.5 (lambda = 1): one full period.",
            inputs={
                "c": 2,
                "length": 4,
                "nx": 4,
                "step_mode": "k",
                "k": 0.5,
                "steps": 8,
                "initial": "x*(4-x)",
            },
        ),
        MethodExample(
            name="Sine shape with exact solution",
            description="lambda = 0.8 with the exact solution sin(pi x) cos(pi t).",
            inputs={
                "c": 1,
                "length": 1,
                "nx": 10,
                "step_mode": "lambda",
                "courant": 0.8,
                "steps": 10,
                "initial": "sin(pi*x)",
                "exact": "sin(pi*x)*cos(pi*t)",
            },
        ),
        MethodExample(
            name="String struck at rest",
            description="Only an initial velocity: errors and the observed order (about 2).",
            inputs={
                "c": 1,
                "length": 1,
                "nx": 10,
                "step_mode": "lambda",
                "courant": 0.5,
                "steps": 10,
                "initial": "0",
                "velocity": "pi*sin(pi*x)",
                "exact": "sin(pi*x)*sin(pi*t)",
                "step_study": True,
            },
        ),
        MethodExample(
            name="Unstable step (lambda = 1.2)",
            description="lambda is above 1, so the values blow up. Try lambda = 1 to compare.",
            inputs={
                "c": 1,
                "length": 1,
                "nx": 10,
                "step_mode": "lambda",
                "courant": 1.2,
                "steps": 10,
                "initial": "Min(x, 1-x)",
            },
        ),
    ],
)


def _scheme(mesh: Mesh, data: Data) -> list[np.ndarray]:
    s = mesh.ratio**2

    def interior(levels: list[np.ndarray], j: int) -> np.ndarray:
        u = levels[j - 1]
        neighbours = u[:-2] + u[2:]
        if j == 1:
            return np.asarray(s / 2 * neighbours + (1 - s) * u[1:-1] + mesh.k * data.velocity)
        return np.asarray(s * neighbours + 2 * (1 - s) * u[1:-1] - levels[j - 2][1:-1])

    return march(mesh, data, interior)


def _is_stable(mesh: Mesh) -> bool:
    return mesh.ratio <= 1 + STABILITY_TOLERANCE


def _judge(mesh: Mesh, data: Data, levels: list[np.ndarray]) -> Verdict:
    """Unstable steps diverge once |u| is far beyond anything the data can produce."""
    if _is_stable(mesh):
        return Verdict(stable=True)
    largest = max(float(np.abs(level).max()) for level in levels)
    ends = max(float(np.abs(data.left[1:]).max()), float(np.abs(data.right[1:]).max()))
    bound = 10 * (
        float(np.abs(data.initial).max())
        + mesh.t(mesh.steps) * float(np.abs(data.velocity).max())
        + ends
    )
    diverged = largest > bound > 0
    message = (
        f"lambda = {mesh.ratio:.6g} is greater than 1, so the scheme is unstable. The largest "
        f"stable time step is k = h/c = {mesh.k / mesh.ratio:.6g}."
    )
    if diverged:
        message += f" The values grew to {largest:.4g}."
    else:
        message += " The values have not blown up yet within the requested steps."
    return Verdict(stable=False, diverged=diverged, warnings=[message])


def _ratio_step(mesh: Mesh, decimals: int) -> Step:
    speed = mesh.ratio * mesh.h / mesh.k
    note = "Stable, because lambda <= 1." if _is_stable(mesh) else "Unstable, because lambda > 1."
    if abs(mesh.ratio - 1) <= STABILITY_TOLERANCE:
        note += (
            " For lambda = 1 the scheme is exact at the nodes when g = 0 and the boundary "
            "values are 0."
        )
    return Step(
        title="Courant number and stability",
        latex=(
            rf"\lambda = \frac{{c k}}{{h}} = \frac{{{compact(speed, decimals)} \times "
            rf"{compact(mesh.k, decimals)}}}{{{compact(mesh.h, decimals)}}} = "
            rf"{compact(mesh.ratio, decimals)}, \quad "
            rf"\lambda^2 = {compact(mesh.ratio**2, decimals)}"
        ),
        note=note,
    )


def _first_level_steps(
    mesh: Mesh, data: Data, levels: list[np.ndarray], decimals: int
) -> list[Step]:
    s = mesh.ratio**2
    half, centre = compact(s / 2, decimals), compact(1 - s, decimals)
    old, new = without_noise(levels[0]), without_noise(levels[1])
    steps = [
        Step(
            title="Formula for the first level",
            latex=(
                r"u_{i,1} = \frac{\lambda^2}{2}\left(f_{i-1} + f_{i+1}\right)"
                r" + (1 - \lambda^2)\,f_i + k\,g_i"
            ),
            note="It uses the initial velocity g instead of the missing level j = -1.",
        )
    ]
    for i in range(1, min(mesh.nx, MAX_WORKED_NODES + 1)):
        left, middle, right = (bracketed(old[n], decimals) for n in (i - 1, i, i + 1))
        speed = float(data.velocity[i - 1])
        push = (
            rf" + {compact(mesh.k, decimals)} \times {bracketed(speed, decimals)}" if speed else ""
        )
        steps.append(
            Step(
                title=f"Level 1: x = {mesh.x(i):.6g}",
                latex=(
                    rf"u_{{{i},1}} = {half}\left({left} + {right}\right)"
                    rf" + \left({centre}\right) \times {middle}{push}"
                    f" = {format_num(new[i], decimals)}"
                ),
            )
        )
    return steps


def _second_level_steps(mesh: Mesh, levels: list[np.ndarray], decimals: int) -> list[Step]:
    s = mesh.ratio**2
    side, centre = compact(s, decimals), compact(2 * (1 - s), decimals)
    older, old, new = (without_noise(level) for level in levels[:3])
    steps = [
        Step(
            title="Formula for the later levels",
            latex=(
                r"u_{i,j+1} = \lambda^2\left(u_{i-1,j} + u_{i+1,j}\right)"
                r" + 2(1 - \lambda^2)\,u_{i,j} - u_{i,j-1}"
            ),
        ),
        Step(
            title="With lambda substituted",
            latex=(
                rf"u_{{i,j+1}} = {side}\left(u_{{i-1,j}} + u_{{i+1,j}}\right)"
                rf" + \left({centre}\right) u_{{i,j}} - u_{{i,j-1}}"
            ),
        ),
    ]
    for i in range(1, min(mesh.nx, MAX_WORKED_NODES + 1)):
        left, middle, right = (bracketed(old[n], decimals) for n in (i - 1, i, i + 1))
        steps.append(
            Step(
                title=f"Level 2: x = {mesh.x(i):.6g}",
                latex=(
                    rf"u_{{{i},2}} = {side}\left({left} + {right}\right)"
                    rf" + \left({centre}\right) \times {middle} - {bracketed(older[i], decimals)}"
                    f" = {format_num(new[i], decimals)}"
                ),
            )
        )
    return steps


def _work(mesh: Mesh, data: Data, levels: list[np.ndarray], decimals: int) -> list[Step]:
    steps = [mesh_step(mesh, decimals), _ratio_step(mesh, decimals)]
    steps += _first_level_steps(mesh, data, levels, decimals)
    if len(levels) > 2:
        steps += _second_level_steps(mesh, levels, decimals)
    steps.append(level_step(mesh, levels, decimals))
    return steps


_METHOD = Method(
    id=META.id,
    title="Wave equation: u(x, t)",
    symbol="lambda",
    scheme=_scheme,
    judge=_judge,
    work=_work,
    time_factor=2,
    ratio_factor=1,
    conserves_size=True,
)


@register(META)
def solve(inputs: dict[str, Any], limits: SolverLimits) -> SolveResponse:
    """Solve u_tt = c^2 u_xx with the explicit central-difference scheme."""
    speed = positive(inputs, "c", "The wave speed c")
    mesh = read_mesh(
        inputs,
        parameter_key="courant",
        name="The Courant number lambda",
        ratio_per_k=lambda h: speed / h,
    )
    return solve_marching(_METHOD, read_conditions(inputs), mesh, inputs)
