"""Laplace equation on a rectangle by the five-point formula (Syllabus 6.3)."""

from __future__ import annotations

from typing import Any

from app.core.models import (
    Chapter,
    LabeledLatex,
    MethodExample,
    MethodMeta,
    SolveResponse,
    SolverLimits,
)
from app.core.registry import register
from app.solvers.ch6_pde._elliptic import elliptic_fields, solve_elliptic

META = MethodMeta(
    id="laplace",
    chapter=Chapter.CH6_PDE,
    variables=["x", "y"],
    name="Laplace Equation",
    summary="Solve the steady-state (Laplace) equation on a grid by finite differences.",
    theory=(
        "The Laplace equation u_xx + u_yy = 0 governs steady-state problems such as the "
        "temperature of a plate whose edges are held at known temperatures.\n\n"
        "The rectangle 0 <= x <= a, 0 <= y <= b is divided into nx by ny intervals of size "
        "h = a/nx and k = b/ny. Replacing both second derivatives by central differences gives "
        "one equation per interior node, with beta = (h/k)^2:\n"
        "  u(i,j) = [u(i+1,j) + u(i-1,j) + beta (u(i,j+1) + u(i,j-1))] / (2 (1 + beta)).\n"
        "On a square mesh (h = k) this is the average of the four neighbours.\n\n"
        "The equations are solved by sweeping over the nodes from the top row down, left to "
        "right, until no value changes by more than the tolerance. Jacobi uses only values of "
        "the previous sweep. Gauss-Seidel (Liebmann's method) uses new values as soon as they "
        "are available and needs about half as many sweeps. SOR over-corrects each Gauss-Seidel "
        "update by a factor omega between 1 and 2 and is much faster on fine meshes. The direct "
        "method solves the linear system in one go.\n\n"
        "The formula has a truncation error of order h^2 + k^2, so halving both steps divides "
        "the error by about 4. A small change per sweep does not by itself mean a small error."
    ),
    formulas=[
        LabeledLatex(
            label="Laplace equation",
            latex=r"\frac{\partial^2 u}{\partial x^2} + \frac{\partial^2 u}{\partial y^2} = 0",
        ),
        LabeledLatex(
            label="Square mesh (h = k)",
            latex=r"u_{i,j} = \frac{u_{i+1,j} + u_{i-1,j} + u_{i,j+1} + u_{i,j-1}}{4}",
        ),
        LabeledLatex(
            label="General mesh",
            latex=(
                r"u_{i,j} = \frac{u_{i+1,j} + u_{i-1,j} + \beta(u_{i,j+1} + u_{i,j-1})}"
                r"{2(1+\beta)}, \quad \beta = \left(\frac{h}{k}\right)^2"
            ),
        ),
        LabeledLatex(
            label="Optimal SOR factor",
            latex=(
                r"\omega = \frac{2}{1 + \sqrt{1 - \rho^2}}, \quad "
                r"\rho = \frac{\cos(\pi/n_x) + \beta\cos(\pi/n_y)}{1+\beta}"
            ),
        ),
    ],
    pseudocode=(
        "Laplace(boundary, h, k, omega, tol, max_iter):    # omega = 1: Gauss-Seidel\n"
        "    beta <- (h/k)^2\n"
        "    set the interior to the starting value\n"
        "    repeat up to max_iter times:\n"
        "        for each row j from top to bottom, for each i from left to right:\n"
        "            avg <- (u[i+1,j] + u[i-1,j] + beta*(u[i,j+1] + u[i,j-1])) / (2*(1+beta))\n"
        "            u[i,j] <- (1 - omega)*u[i,j] + omega*avg\n"
        "        stop when the largest change in the sweep < tol\n"
        "    # Jacobi: compute every avg from the previous sweep only"
    ),
    input_schema=elliptic_fields(size=1.0, intervals=4, top="100"),
    examples=[
        MethodExample(
            name="Heated plate: top edge at 100",
            description="Unit square, 4x4 mesh, other edges at 0, Gauss-Seidel.",
            inputs={"a": 1, "b": 1, "nx": 4, "ny": 4, "top": "100", "method": "gauss_seidel"},
        ),
        MethodExample(
            name="Boundary values read from a figure",
            description="3x3 mesh with four unknowns: 1208.33, 791.67, 1041.67, 458.33.",
            inputs={
                "boundary_mode": "grid",
                "boundary_grid": [
                    [1000, 1000, 1000, 1000],
                    [2000, 0, 0, 500],
                    [2000, 0, 0, 0],
                    [1000, 500, 0, 0],
                ],
                "method": "gauss_seidel",
            },
        ),
        MethodExample(
            name="Sine boundary with exact solution",
            description="Top edge sin(pi x): errors and the observed order (about 2), using SOR.",
            inputs={
                "a": 1,
                "b": 1,
                "nx": 4,
                "ny": 4,
                "top": "sin(pi*x)",
                "method": "sor",
                "exact": "sin(pi*x)*sinh(pi*y)/sinh(pi)",
                "step_study": True,
            },
        ),
    ],
)


@register(META)
def solve(inputs: dict[str, Any], limits: SolverLimits) -> SolveResponse:
    """Solve u_xx + u_yy = 0 with the shared five-point engine."""
    return solve_elliptic(META.id, "Laplace equation: u(x, y)", inputs, limits)
