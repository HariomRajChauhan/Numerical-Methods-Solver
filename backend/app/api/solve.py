"""Solve endpoint: validate → execute the solver with a deadline → enrich response."""

from __future__ import annotations

import inspect
import logging
import math
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeoutError
from typing import Annotated, Any

import numpy as np
from fastapi import APIRouter, Body, Request

from app.core import registry
from app.core.config import get_settings
from app.core.errors import EvaluationError, MethodUnavailableError, SolverTimeoutError
from app.core.models import SolveResponse, SolverLimits, SolveStatus
from app.core.rate_limit import limiter, solve_rate_limit
from app.core.utils import plain_text, to_builtin
from app.core.validation import validate_inputs

logger = logging.getLogger("nms.solve")

router = APIRouter(tags=["solve"])

# Shared pool: a solver that overruns its deadline cannot be killed (Python),
# but the bounded pool stops runaway requests from spawning unbounded threads.
_EXECUTOR = ThreadPoolExecutor(max_workers=4, thread_name_prefix="solver")


def _limits() -> SolverLimits:
    settings = get_settings()
    return SolverLimits(
        timeout_seconds=settings.solver_timeout_seconds,
        max_iterations=settings.max_iterations_limit,
        max_matrix_size=settings.max_matrix_size,
    )


def _out_of_range() -> EvaluationError:
    return EvaluationError(
        "The numbers in this problem are too large or too small to compute with.",
        hint="Rescale the problem, for example by using different units.",
    )


def _headline_is_finite(response: SolveResponse) -> bool:
    """Whether the first result value, shown as the answer, is a usable number."""
    value = next(iter(response.result.values()), None)
    return not isinstance(value, (float, np.floating)) or math.isfinite(value)


def _as_plain_text(response: SolveResponse) -> None:
    """Remove LaTeX from the parts of the response that are shown as text."""
    response.warnings = [plain_text(warning) for warning in response.warnings]
    for table in response.tables:
        table.rows = [[plain_text(cell) for cell in row] for row in table.rows]


def _run_solver(
    entry: registry.MethodEntry,
    inputs: dict[str, Any],
    limits: SolverLimits,
) -> SolveResponse:
    assert entry.solver is not None
    try:
        response = entry.solver(inputs, limits)
    except (OverflowError, ZeroDivisionError, FloatingPointError, np.linalg.LinAlgError) as exc:
        # Logged because a solver bug can also end here, not only extreme input.
        logger.warning("Arithmetic failure in %s", entry.meta.id, exc_info=True)
        raise _out_of_range() from exc
    if not isinstance(response, SolveResponse):
        response = SolveResponse.model_validate(response)
    if response.status == SolveStatus.CONVERGED and not _headline_is_finite(response):
        raise _out_of_range()
    _as_plain_text(response)
    if not response.pseudocode:
        response.pseudocode = entry.meta.pseudocode
    if not response.python_source:
        response.python_source = _source_of(entry.solver)
    response.method = entry.meta.id
    return SolveResponse.model_validate(to_builtin(response.model_dump()))


def _source_of(fn: Any) -> str:
    """Best-effort Python source of a solver (used for the downloadable report)."""
    try:
        return inspect.getsource(fn)
    except (OSError, TypeError):
        return ""


PayloadBody = Annotated[dict[str, Any] | None, Body()]


def execute_solve(method_id: str, payload: dict[str, Any] | None) -> SolveResponse:
    """Validate inputs, run the solver under a deadline and enrich the response.

    Shared by the ``/solve`` and ``/export`` endpoints so both go through exactly
    the same validation, timeout and enrichment path.
    """
    entry = registry.get_entry(method_id)
    if entry.solver is None:
        raise MethodUnavailableError(
            f"'{entry.meta.name}' is on the roadmap but not implemented yet.",
            hint="Only methods marked 'available' can be solved for now.",
        )

    limits = _limits()
    inputs = validate_inputs(entry.meta, payload or {}, limits)

    future = _EXECUTOR.submit(_run_solver, entry, inputs, limits)
    try:
        return future.result(timeout=limits.timeout_seconds)
    except FutureTimeoutError as exc:
        raise SolverTimeoutError(
            f"The computation exceeded the {limits.timeout_seconds:g}s time limit.",
            hint="Reduce the number of iterations or simplify the problem.",
        ) from exc


@router.post("/solve/{method_id}", response_model=SolveResponse, summary="Solve a problem")
@limiter.limit(solve_rate_limit)
def solve(
    request: Request,
    method_id: str,
    payload: PayloadBody = None,
) -> SolveResponse:
    """Validate the payload against the method schema, solve it, return the contract."""
    return execute_solve(method_id, payload)
