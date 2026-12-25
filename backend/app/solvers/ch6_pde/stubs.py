"""Coming-soon stubs for Chapter 6 — Partial Differential Equations (ENSH 252 syllabus).

Stubs use ``register_coming_soon`` from ``app.solvers._common``; every method
imports it the same way until a real solver replaces the stub.
"""

from __future__ import annotations

from app.core.models import Chapter
from app.solvers._common import register_coming_soon

CHAPTER = Chapter.CH6_PDE

register_coming_soon(
    CHAPTER,
    "wave",
    "Wave Equation",
    "Solve the 1-D hyperbolic wave equation u_tt = c^2 u_xx with an explicit scheme.",
    theory=(
        "The wave equation models vibrating strings and wave propagation. A central "
        "difference in both space and time advances the solution from the two previous "
        "time levels, and the scheme is stable when the Courant number c*k/h <= 1."
    ),
    pseudocode=(
        "WaveExplicit(c, u0, u1, h, k, steps):\n"
        "    r <- (c*k/h)^2\n"
        "    for each time step and interior i:\n"
        "        u_new[i] <- 2*u[i] - u_prev[i] + r*(u[i-1] - 2*u[i] + u[i+1])"
    ),
)
