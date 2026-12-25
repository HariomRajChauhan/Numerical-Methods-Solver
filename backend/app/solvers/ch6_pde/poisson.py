"""Poisson equation on a rectangle by the five-point formula (Syllabus 6.3)."""

from __future__ import annotations

from typing import Any

from app.core.models import (
    Chapter,
    InputField,
    LabeledLatex,
    MethodExample,
    MethodMeta,
    SolveResponse,
    SolverLimits,
)
from app.core.registry import register
from app.solvers.ch6_pde._elliptic import elliptic_fields, solve_elliptic

_DEFAULT_SOURCE = "-10*(x^2 + y^2 + 10)"

META = MethodMeta(
    id="poisson",
    chapter=Chapter.CH6_PDE,
    variables=["x", "y"],
    name="Poisson Equation",
    summary="Solve the non-homogeneous steady-state equation u_xx + u_yy = f on a grid.",
    theory=(
        "The Poisson equation u_xx + u_yy = f(x, y) adds a source term to Laplace's equation, "
        "for example heat generated inside a plate. Watch the sign: here f is the right-hand "
        "side of u_xx + u_yy = f. If your problem reads -(u_xx + u_yy) = f, enter -f.\n\n"
        "The rectangle 0 <= x <= a, 0 <= y <= b is divided into nx by ny intervals of size "
        "h = a/nx and k = b/ny. Replacing both second derivatives by central differences gives "
        "one equation per interior node, with beta = (h/k)^2:\n"
        "  u(i,j) = [u(i+1,j) + u(i-1,j) + beta (u(i,j+1) + u(i,j-1)) - h^2 f(i,j)] "
        "/ (2 (1 + beta)).\n"
        "On a square mesh (h = k) this is (sum of the four neighbours - h^2 f(i,j)) / 4.\n\n"
        "The equations are solved by sweeping over the nodes from the top row down, left to "
        "right, until no value changes by more than the tolerance (Jacobi, Gauss-Seidel or "
        "SOR), or directly as one linear system.\n\n"
        "The formula has a truncation error of order h^2 + k^2, so halving both steps divides "
        "the error by about 4. It is exact when u is a polynomial of degree 3 or less."
    ),
    formulas=[
        LabeledLatex(
            label="Poisson equation",
            latex=(
                r"\frac{\partial^2 u}{\partial x^2} + \frac{\partial^2 u}{\partial y^2} = f(x, y)"
            ),
        ),
        LabeledLatex(
            label="Square mesh (h = k)",
            latex=(
                r"u_{i,j} = \frac{u_{i+1,j} + u_{i-1,j} + u_{i,j+1} + u_{i,j-1} - h^2 f_{i,j}}{4}"
            ),
        ),
        LabeledLatex(
            label="General mesh",
            latex=(
                r"u_{i,j} = \frac{u_{i+1,j} + u_{i-1,j} + \beta(u_{i,j+1} + u_{i,j-1})"
                r" - h^2 f_{i,j}}{2(1+\beta)}, \quad \beta = \left(\frac{h}{k}\right)^2"
            ),
        ),
    ],
    pseudocode=(
        "Poisson(f, boundary, h, k, omega, tol, max_iter):    # omega = 1: Gauss-Seidel\n"
        "    beta <- (h/k)^2\n"
        "    set the interior to the starting value\n"
        "    repeat up to max_iter times:\n"
        "        for each row j from top to bottom, for each i from left to right:\n"
        "            s   <- u[i+1,j] + u[i-1,j] + beta*(u[i,j+1] + u[i,j-1])\n"
        "            new <- (s - h^2*f[i,j]) / (2*(1+beta))\n"
        "            u[i,j] <- (1 - omega)*u[i,j] + omega*new\n"
        "        stop when the largest change in the sweep < tol\n"
        "    # Jacobi: compute every new value from the previous sweep only"
    ),
    input_schema=[
        InputField(
            key="f",
            label="Source term f(x, y) in u_xx + u_yy = f",
            type="function",
            variable="x, y",
            default=_DEFAULT_SOURCE,
            help="Mind the sign: if your problem is written -(u_xx + u_yy) = f, enter -f.",
        ),
        *elliptic_fields(size=3.0, intervals=3, top="0"),
    ],
    examples=[
        MethodExample(
            name="Square plate with a source",
            description="Side 3, h = k = 1, zero boundary. Solution: 75, 82.5, 67.5, 75.",
            inputs={
                "f": _DEFAULT_SOURCE,
                "a": 3,
                "b": 3,
                "nx": 3,
                "ny": 3,
                "method": "gauss_seidel",
            },
        ),
        MethodExample(
            name="Sine source with exact solution",
            description="u = sin(pi x) sin(pi y): errors and the observed order (about 2), by SOR.",
            inputs={
                "f": "-2*pi^2*sin(pi*x)*sin(pi*y)",
                "a": 1,
                "b": 1,
                "nx": 4,
                "ny": 4,
                "method": "sor",
                "exact": "sin(pi*x)*sin(pi*y)",
                "step_study": True,
            },
        ),
    ],
)


@register(META)
def solve(inputs: dict[str, Any], limits: SolverLimits) -> SolveResponse:
    """Solve u_xx + u_yy = f with the shared five-point engine."""
    return solve_elliptic(
        META.id, "Poisson equation: u(x, y)", inputs, limits, source_text=inputs["f"]
    )
