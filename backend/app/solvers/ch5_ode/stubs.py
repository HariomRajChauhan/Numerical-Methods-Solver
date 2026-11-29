"""Coming-soon stubs for Chapter 5 — Ordinary Differential Equations (ENSH 252 syllabus).

Stubs use ``register_coming_soon`` from ``app.solvers._common``; every method
imports it the same way until a real solver replaces the stub.
"""

from __future__ import annotations

from app.core.models import Chapter
from app.solvers._common import register_coming_soon

CHAPTER = Chapter.CH5_ODE

register_coming_soon(
    CHAPTER,
    "bvp_finite_difference",
    "Boundary Value Problems (Finite Difference)",
    "Discretise the BVP on a grid and solve the resulting tridiagonal system.",
    theory=(
        "The finite-difference method replaces y' and y'' with central differences on a "
        "grid of points, giving a linear (usually tridiagonal) system for the interior "
        "values with the boundary values moved to the right-hand side. It is solved "
        "directly or iteratively."
    ),
    pseudocode=(
        "FiniteDifferenceBVP(p, q, r, a, b, ya, yb, n):\n"
        "    discretise y'' with central differences on the grid\n"
        "    assemble and solve the tridiagonal system for y_i"
    ),
)
