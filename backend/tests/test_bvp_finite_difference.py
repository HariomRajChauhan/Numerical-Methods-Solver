"""Tests for the Chapter 5 boundary-value finite-difference solver (D2)."""

from __future__ import annotations

from collections.abc import Callable
from functools import lru_cache
from time import perf_counter
from typing import Any, ClassVar

import numpy as np
import pytest
from fastapi.testclient import TestClient
from scipy.integrate import solve_bvp

from app.core.errors import ExpressionError, InvalidInputError
from app.core.models import Chapter, MethodStatus, SolverLimits, SolveStatus
from app.core.validation import validate_inputs
from app.solvers.ch5_ode._bvp import prepare_bvp
from app.solvers.ch5_ode._fdm import coefficient_rows, run_fd
from app.solvers.ch5_ode.bvp_finite_difference import META, solve

LIMITS = SolverLimits(timeout_seconds=10.0, max_iterations=10_000, max_matrix_size=50)

LINEAR_PAYLOAD: dict[str, Any] = {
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

NONLINEAR_PAYLOAD: dict[str, Any] = {
    **LINEAR_PAYLOAD,
    "function": "1.5*y^2",
    "alpha": 4.0,
    "n": 100,
    "y0": "4-3*x",
    "exact_solution": "4/(1+x)^2",
}

NONLINEAR_ROBIN_PAYLOAD: dict[str, Any] = {
    **NONLINEAR_PAYLOAD,
    "bc_right": "robin",
    "beta": None,
    "kappa": 1.0,
    "gamma": 0.0,
}

SECOND_BRANCH_PAYLOAD: dict[str, Any] = {
    **NONLINEAR_PAYLOAD,
    "y0": "4-20*x",
    "exact_solution": "",
}

ZERO_PIVOT_PAYLOAD: dict[str, Any] = {
    **LINEAR_PAYLOAD,
    "function": "-2000*x*y",
    "exact_solution": "",
}

SINGULAR_PAYLOAD: dict[str, Any] = {
    **LINEAR_PAYLOAD,
    "function": "-8*y",
    "beta": 0.0,
    "n": 2,
    "exact_solution": "",
    "targets": None,
}

DIVERGED_PAYLOAD: dict[str, Any] = {
    **NONLINEAR_PAYLOAD,
    "y0": "1e50",
    "exact_solution": "",
    "targets": None,
}

BAD_GUESS_PAYLOAD: dict[str, Any] = {
    **NONLINEAR_PAYLOAD,
    "y0": "1/x",
    "exact_solution": "",
    "targets": None,
}

RESONANCE_PAYLOAD: dict[str, Any] = {
    **LINEAR_PAYLOAD,
    "function": "-pi^2*y",
    "exact_solution": "",
    "targets": None,
}


def run(**overrides: Any) -> Any:
    """Validate a payload exactly as the API does, then solve it directly."""
    payload = {**LINEAR_PAYLOAD, **overrides}
    return solve(validate_inputs(META, payload, LIMITS), LIMITS)


def numpy_linear_grid(
    n: int,
    *,
    right: str = "dirichlet",
    kappa: float = 0.0,
    gamma: float = 0.0,
    beta: float = 1.0,
    q: Callable[[float], float] = lambda x: 1.0,
) -> tuple[np.ndarray, float]:
    """Independently assemble and solve the scaled tridiagonal linear system.

    This helper uses ``numpy.linalg.solve`` on a matrix written directly from
    ``a_i = 1``, ``b_i = -(2 + h^2 q_i)``, ``c_i = 1`` and the ghost row. It does
    not import or call the finite-difference engine.
    """
    h = 1.0 / n
    robin = right != "dirichlet"
    size = n if robin else n - 1
    matrix = np.zeros((size, size))
    rhs = np.zeros(size)
    for index in range(1, n):
        row = index - 1
        diagonal = -(2.0 + h * h * q(index * h))
        if row > 0:
            matrix[row, row - 1] = 1.0
        matrix[row, row] = diagonal
        if robin or index < n - 1:
            matrix[row, row + 1] = 1.0
        else:
            rhs[row] = -float(beta)
    if robin:
        row = n - 1
        matrix[row, row - 1] = 2.0
        matrix[row, row] = -(2.0 + h * h * q(1.0)) - 2.0 * h * kappa
        rhs[row] = -2.0 * h * gamma
    values = np.linalg.solve(matrix, rhs)
    ys = np.zeros(n + 1)
    ys[1 : size + 1] = values
    if not robin:
        ys[-1] = float(beta)
    return ys, float(np.linalg.cond(matrix))


def numpy_resonance_condition(n: int) -> float:
    """Condition number of the hand-written resonance matrix, independent of the solver."""
    h = 1.0 / n
    diagonal = [2.0 - (np.pi * h) ** 2] * (n - 1)
    matrix = np.diag(diagonal)
    if n > 2:
        matrix += np.diag([-1.0] * (n - 2), 1) + np.diag([-1.0] * (n - 2), -1)
    return float(np.linalg.cond(matrix))


def rhs_linear(x: float, y: float, z: float) -> float:
    """The independent reference right-hand side y'' = y."""
    del x, z
    return y


def rhs_nonlinear(x: float, y: float, z: float) -> float:
    """The independent reference right-hand side y'' = 1.5 y^2."""
    del x, z
    return 1.5 * y**2


@lru_cache(maxsize=32)
def scipy_midpoint(
    rhs: Callable[[float, float, float], float],
    alpha: float,
    right_value: float,
    slope_guess: float,
    *,
    robin: bool = False,
    kappa: float = 0.0,
) -> float:
    """Independent, cached SciPy ``solve_bvp`` value at x = 0.5."""

    def system(x: np.ndarray, state: np.ndarray) -> np.ndarray:
        values = [
            rhs(float(t), float(y), float(z))
            for t, y, z in zip(x, state[0], state[1], strict=True)
        ]
        return np.vstack([state[1], np.asarray(values, dtype=float)])

    def boundary(left: np.ndarray, right: np.ndarray) -> np.ndarray:
        if robin:
            return np.array(
                [left[0] - alpha, right[1] + kappa * right[0] - right_value]
            )
        return np.array([left[0] - alpha, right[0] - right_value])

    mesh = np.linspace(0.0, 1.0, 201)
    guess = np.vstack([alpha + slope_guess * mesh, np.full_like(mesh, slope_guess)])
    reference = solve_bvp(system, boundary, mesh, guess, tol=1e-10, max_nodes=20_000)
    assert reference.success
    return float(reference.sol(0.5)[0])


def observed_orders(response: Any) -> list[float]:
    """The two observed orders from a refinement-study response."""
    table = next(
        table for table in response.tables if table.title == "Observed order of accuracy"
    )
    return [float(row[1]) for row in table.rows]


class TestLinearValues:
    def test_dirichlet_matches_independent_numpy_and_exact(self) -> None:
        response = run()
        expected_ys, expected_cond = numpy_linear_grid(10)
        exact = np.sinh(0.5) / np.sinh(1.0)  # exact y = sinh(x)/sinh(1)
        expected_error = float(np.max(np.abs(expected_ys - np.sinh(np.linspace(0, 1, 11)) / np.sinh(1.0))))
        assert response.status == SolveStatus.CONVERGED
        assert response.result["method"] == "direct"
        assert response.result["problem_type"] == "linear"
        assert response.result["iterations"] == 1
        assert response.result["linear_solves"] == 1
        assert response.result["y_at_b"] == pytest.approx(1.0, abs=1e-12)
        assert response.result["boundary_residual"] == pytest.approx(0.0, abs=1e-12)
        # Exact midpoint is 0.443409442; independent N=10 centred differences give 0.443452078.
        assert exact == pytest.approx(0.4434094419850370, abs=1e-12)
        assert response.result["target_values"][0] == pytest.approx(
            float(expected_ys[5]), abs=1e-12
        )
        assert response.result["max_error_vs_exact"] == pytest.approx(
            expected_error, abs=1e-12
        )
        assert response.result["condition_number"] == pytest.approx(expected_cond)

    def test_dirichlet_refined_grid_matches_independent_numpy(self) -> None:
        response = run(n=200)
        expected_ys, expected_cond = numpy_linear_grid(200)
        assert response.status == SolveStatus.CONVERGED
        assert response.result["target_values"][0] == pytest.approx(
            float(expected_ys[100]), abs=1e-12
        )
        assert response.result["max_error_vs_exact"] < 1e-6
        assert response.result["condition_number"] == pytest.approx(expected_cond)

    def test_neumann_right_condition_is_second_order(self) -> None:
        gamma = float(np.cosh(1.0))
        response = run(
            bc_right="robin",
            beta=None,
            kappa=0.0,
            gamma=gamma,
            exact_solution="sinh(x)",
        )
        expected_ys, _ = numpy_linear_grid(10, right="robin", kappa=0.0, gamma=gamma)
        exact = np.sinh(np.linspace(0, 1, 11))  # exact y = sinh(x)
        expected_error = float(np.max(np.abs(expected_ys - exact)))
        assert response.status == SolveStatus.CONVERGED
        assert response.result["bc_right"] == "robin"
        # Hand calculation: y'(1) = cosh(1), so kappa = 0 gives this condition.
        assert response.result["y_at_b"] == pytest.approx(float(expected_ys[-1]), abs=1e-10)
        assert response.result["target_values"][0] == pytest.approx(
            float(expected_ys[5]), abs=1e-10
        )
        assert response.result["max_error_vs_exact"] == pytest.approx(
            expected_error, abs=1e-10
        )
        assert abs(response.result["boundary_residual"]) < 1e-2

    def test_robin_right_condition_is_second_order(self) -> None:
        gamma = float(np.e)
        response = run(
            bc_right="robin",
            beta=None,
            kappa=1.0,
            gamma=gamma,
            exact_solution="sinh(x)",
        )
        expected_ys, _ = numpy_linear_grid(10, right="robin", kappa=1.0, gamma=gamma)
        exact = np.sinh(np.linspace(0, 1, 11))  # exact y = sinh(x), y'(1) + y(1) = e
        expected_error = float(np.max(np.abs(expected_ys - exact)))
        assert response.status == SolveStatus.CONVERGED
        assert response.result["y_at_b"] == pytest.approx(float(expected_ys[-1]), abs=1e-10)
        assert response.result["target_values"][0] == pytest.approx(
            float(expected_ys[5]), abs=1e-10
        )
        assert response.result["max_error_vs_exact"] == pytest.approx(
            expected_error, abs=1e-10
        )
        assert abs(response.result["boundary_residual"]) < 1e-2

    @pytest.mark.parametrize(
        ("overrides", "expected_midpoint"),
        [
            (
                {
                    "bc_right": "dirichlet",
                    "exact_solution": "sinh(x)/sinh(1)",
                },
                0.443452077511191,
            ),
            (
                {
                    "bc_right": "robin",
                    "beta": None,
                    "kappa": 0.0,
                    "gamma": float(np.cosh(1.0)),
                    "exact_solution": "sinh(x)",
                },
                0.520375701726859,
            ),
            (
                {
                    "bc_right": "robin",
                    "beta": None,
                    "kappa": 1.0,
                    "gamma": float(np.e),
                    "exact_solution": "sinh(x)",
                },
                0.520708192692648,
            ),
        ],
        ids=["dirichlet", "neumann", "robin"],
    )
    def test_observed_order_is_second_order(
        self, overrides: dict[str, Any], expected_midpoint: float
    ) -> None:
        payload: dict[str, Any] = {**LINEAR_PAYLOAD, "step_study": True, **overrides}
        response = solve(validate_inputs(META, payload, LIMITS), LIMITS)
        assert response.status == SolveStatus.CONVERGED
        assert response.result["target_values"][0] == pytest.approx(
            expected_midpoint, abs=1e-10
        )
        orders = observed_orders(response)
        assert len(orders) == 2
        assert all(1.9 <= order <= 2.1 for order in orders)

    @pytest.mark.parametrize(
        ("kappa", "gamma"),
        [(0.0, float(np.cosh(1.0))), (1.0, float(np.e))],
        ids=["neumann", "robin"],
    )
    @pytest.mark.parametrize("n", [10, 100])
    def test_neumann_and_robin_condition_numbers_do_not_warn(
        self, n: int, kappa: float, gamma: float
    ) -> None:
        response = run(
            n=n,
            bc_right="robin",
            beta=None,
            kappa=kappa,
            gamma=gamma,
            exact_solution="sinh(x)",
        )
        _, expected_cond = numpy_linear_grid(
            n, right="robin", kappa=kappa, gamma=gamma
        )
        assert response.status == SolveStatus.CONVERGED
        assert response.result["condition_number"] == pytest.approx(expected_cond)
        assert not any("close to resonance" in warning for warning in response.warnings)

    def test_zero_pivot_retries_with_pivoted_banded_solve(self) -> None:
        response = solve(validate_inputs(META, ZERO_PIVOT_PAYLOAD, LIMITS), LIMITS)
        expected_ys, expected_cond = numpy_linear_grid(
            10, q=lambda x: -2000.0 * x
        )
        assert response.status == SolveStatus.CONVERGED
        assert response.result["linear_solver"] == "pivoted banded"
        assert response.result["condition_number"] == pytest.approx(expected_cond)
        assert response.result["target_values"][0] == pytest.approx(
            float(expected_ys[5]), abs=1e-9
        )
        assert any("pivoted banded" in warning for warning in response.warnings)
        assert not any("singular" in warning for warning in response.warnings)

    def test_singular_grid_reports_ill_conditioned_failure(self) -> None:
        response = solve(validate_inputs(META, SINGULAR_PAYLOAD, LIMITS), LIMITS)
        detail = response.result["status_detail"]
        assert response.status == SolveStatus.FAILED
        assert response.result["condition_number"] == float("inf")
        assert "ill-conditioned" in detail
        assert "singular" not in detail
        assert "Change N" in response.result["hint"]
        assert response.result["max_error_vs_exact"] is None

    @pytest.mark.parametrize(
        ("n", "expected_status"),
        [(10, SolveStatus.CONVERGED), (20, SolveStatus.CONVERGED), (100, SolveStatus.FAILED)],
    )
    def test_resonance_status_follows_condition_and_amplitude_policy(
        self, n: int, expected_status: SolveStatus
    ) -> None:
        response = solve(
            validate_inputs(META, {**RESONANCE_PAYLOAD, "n": n}, LIMITS), LIMITS
        )
        assert response.status == expected_status
        assert response.result["condition_number"] == pytest.approx(
            numpy_resonance_condition(n)
        )
        message = next(
            warning
            for warning in response.warnings
            if warning.startswith("The grid is close to resonance")
        )
        assert f"N = {n}" in message
        assert "normal second-difference matrix" in message
        if expected_status == SolveStatus.FAILED:
            assert response.result["status_detail"] == (
                "the BVP likely has no solution at this resonance"
            )
        else:
            assert not response.result["status_detail"]

    def test_resonance_with_huge_values_fails(self) -> None:
        # Detune the N=10 Dirichlet matrix by 1e-6 from its first eigenvalue.
        q = (2.0 * float(np.cos(np.pi / 10.0)) - 1e-6 - 2.0) / 0.1**2
        response = run(function=f"({q!r})*y", exact_solution="")
        expected_ys, expected_cond = numpy_linear_grid(10, q=lambda x: q)
        assert max(abs(float(value)) for value in expected_ys) > 1e3
        assert response.status == SolveStatus.FAILED
        assert response.result["condition_number"] == pytest.approx(expected_cond)
        assert response.result["status_detail"] == (
            "the BVP likely has no solution at this resonance"
        )

    def test_scipy_reference_is_not_computed_without_opt_in(self, monkeypatch: Any) -> None:
        def unexpected(*args: Any, **kwargs: Any) -> None:
            pytest.fail("SciPy reference was computed without an explicit opt-in.")

        monkeypatch.setattr(
            "app.solvers.ch5_ode.bvp_finite_difference.reference_solution", unexpected
        )
        response = run(compare=True)
        assert response.status == SolveStatus.CONVERGED

    def test_explicit_scipy_verification_skips_high_condition_grid(self) -> None:
        response = run(**{**RESONANCE_PAYLOAD, "verify_with_scipy": True})
        assert response.status == SolveStatus.CONVERGED
        assert any("SciPy reference skipped" in warning for warning in response.warnings)


class TestNonlinearValues:
    def test_nonlinear_dirichlet_matches_exact_solution(self) -> None:
        response = solve(validate_inputs(META, NONLINEAR_PAYLOAD, LIMITS), LIMITS)
        exact_midpoint = 4.0 / (1.5**2)  # exact y = 4/(1+x)^2
        assert response.status == SolveStatus.CONVERGED
        assert response.result["method"] == "newton"
        assert response.result["problem_type"] == "nonlinear"
        assert response.result["N"] == 100
        assert response.result["target_values"][0] == pytest.approx(
            exact_midpoint, abs=1e-4
        )
        assert response.result["y_at_b"] == pytest.approx(1.0, abs=1e-6)
        assert response.result["max_error_vs_exact"] < 1e-3

    def test_nonlinear_robin_matches_exact_solution(self) -> None:
        response = solve(
            validate_inputs(META, NONLINEAR_ROBIN_PAYLOAD, LIMITS), LIMITS
        )
        # Exact y = 4/(1+x)^2 gives y(0) = 4, y(1) = 1 and y'(1) = -1 = 0 - 1*y(1).
        assert response.status == SolveStatus.CONVERGED
        assert response.result["bc_right"] == "robin"
        assert response.result["target_values"][0] == pytest.approx(16.0 / 9.0, abs=1e-3)
        assert response.result["y_at_b"] == pytest.approx(1.0, abs=1e-3)
        assert response.result["boundary_residual"] == pytest.approx(0.0, abs=1e-3)
        assert response.result["max_error_vs_exact"] < 1e-3
        assert any("more than one solution" in warning for warning in response.warnings)

    def test_nonlinear_robin_refinement_is_second_order(self) -> None:
        payload = {**NONLINEAR_ROBIN_PAYLOAD, "n": 10, "step_study": True}
        response = solve(validate_inputs(META, payload, LIMITS), LIMITS)
        assert response.status == SolveStatus.CONVERGED
        orders = observed_orders(response)
        assert len(orders) == 2
        assert all(1.9 <= order <= 2.1 for order in orders)

    def test_newton_roundoff_keeps_the_full_step(self) -> None:
        bvp = prepare_bvp(validate_inputs(META, NONLINEAR_ROBIN_PAYLOAD, LIMITS))
        run_result = run_fd(bvp)
        assert run_result.status == SolveStatus.CONVERGED
        floor_steps = [
            step
            for step in run_result.steps
            if step.norm_residual is not None
            and step.norm_residual < 1e-10
        ]
        assert floor_steps
        assert all(step.lambd == 1.0 for step in floor_steps)
        assert all("damped" not in step.note for step in floor_steps)

    def test_second_branch_matches_scipy(self) -> None:
        expected = scipy_midpoint(rhs_nonlinear, 4.0, 1.0, -20.0)
        response = solve(validate_inputs(META, SECOND_BRANCH_PAYLOAD, LIMITS), LIMITS)
        assert response.status == SolveStatus.CONVERGED
        assert response.result["target_values"][0] == pytest.approx(expected, abs=5e-4)
        assert any("more than one solution" in warning for warning in response.warnings)


class TestSciPyAgreement:
    def test_linear_case_matches_solve_bvp(self) -> None:
        expected = scipy_midpoint(rhs_linear, 0.0, 1.0, 1.0)
        response = run(n=200)
        assert response.result["target_values"][0] == pytest.approx(expected, abs=1e-6)

    def test_nonlinear_case_matches_solve_bvp(self) -> None:
        expected = scipy_midpoint(rhs_nonlinear, 4.0, 1.0, -8.0)
        response = solve(validate_inputs(META, NONLINEAR_PAYLOAD, LIMITS), LIMITS)
        assert response.result["target_values"][0] == pytest.approx(expected, abs=1e-4)

    def test_nonlinear_robin_matches_solve_bvp(self) -> None:
        # SciPy reference: same BVP, initial slope guess near the exact -8 branch.
        # Exact solution y=4/(1+x)^2 is independent: y(0.5)=16/9, y'(1)+y(1)=0.
        expected = scipy_midpoint(
            rhs_nonlinear,
            4.0,
            0.0,
            -3.0,
            robin=True,
            kappa=1.0,
        )
        response = solve(
            validate_inputs(META, NONLINEAR_ROBIN_PAYLOAD, LIMITS), LIMITS
        )
        assert expected == pytest.approx(16.0 / 9.0, abs=1e-6)
        assert response.result["target_values"][0] == pytest.approx(expected, abs=1e-3)


class TestFDMStatuses:
    def test_huge_initial_guess_reports_diverged(self) -> None:
        response = solve(validate_inputs(META, DIVERGED_PAYLOAD, LIMITS), LIMITS)
        assert response.status == SolveStatus.DIVERGED
        assert "non-finite values" in response.result["status_detail"]
        assert "closer y0(x)" in response.result["hint"]
        assert response.tables[0].title == "Newton iterations and residuals"

    def test_one_iteration_budget_reports_max_iter(self) -> None:
        payload = {**NONLINEAR_PAYLOAD, "max_iterations": 1}
        response = solve(validate_inputs(META, payload, LIMITS), LIMITS)
        assert response.status == SolveStatus.MAX_ITER
        assert "1 Newton iteration" in response.result["status_detail"]
        assert "1 Newton iterations" not in response.result["status_detail"]
        assert "raise max_iterations" in response.result["hint"]
        assert response.result["iterations"] == 1

    def test_non_finite_initial_guess_reports_failed(self) -> None:
        response = solve(validate_inputs(META, BAD_GUESS_PAYLOAD, LIMITS), LIMITS)
        assert response.status == SolveStatus.FAILED
        assert "non-finite" in response.result["status_detail"]
        assert any("finite y0(x)" in warning for warning in response.warnings)

    def test_detail_and_hint_are_distinct(self) -> None:
        response = solve(validate_inputs(META, SINGULAR_PAYLOAD, LIMITS), LIMITS)
        assert response.result["status_detail"]
        assert response.result["hint"]
        assert response.result["status_detail"] != response.result["hint"]
        stopped = next(step for step in response.steps if step.title.startswith("Stopped:"))
        assert response.result["status_detail"] in stopped.latex
        assert "Hint:" in stopped.latex
        assert response.result["hint"] in stopped.note


class TestFDMStructure:
    def test_steps_show_scaled_equation_and_ghost_point(self) -> None:
        response = run()
        titles = [step.title for step in response.steps]
        assert "Assemble the first equations" in titles
        assert "Right boundary equation (second-order ghost point)" not in titles
        first = next(step for step in response.steps if step.title == "Assemble the first equations")
        # Exact coefficients from h = 0.1 and q = 1: b_1 = -(2 + 0.01), c_1 = 1.
        assert "-2.010000" in first.latex
        assert "1.000000" in first.latex
        assert "y_1" in first.latex
        assert "p(x)" in first.latex

        robin = run(bc_right="robin", beta=None, kappa=1.0, gamma=float(np.e))
        ghost = next(
            step
            for step in robin.steps
            if step.title == "Right boundary equation (second-order ghost point)"
        )
        assert "y_{11}" in ghost.latex
        assert "y_{11}" in ghost.latex
        assert "2h\\kappa c_N" in ghost.latex
        assert "b_N - 2h\\kappa c_N" in ghost.latex

    def test_thomas_sweep_table_row_counts(self) -> None:
        dirichlet = run()
        neumann = run(bc_right="robin", beta=None, kappa=0.0, gamma=float(np.cosh(1.0)))
        robin = run(bc_right="robin", beta=None, kappa=1.0, gamma=float(np.e))
        for response, expected_rows in ((dirichlet, 9), (neumann, 10), (robin, 10)):
            table = next(
                table for table in response.tables if table.title == "Thomas sweep table"
            )
            assert table.columns == ["row", "a_i", "pivot m", "c'", "d'"]
            assert len(table.rows) == expected_rows
            assert [row[0] for row in table.rows] == list(range(1, expected_rows + 1))

    def test_iteration_tables_have_required_columns(self) -> None:
        direct = run()
        direct_table = next(
            table for table in direct.tables if table.title == "Direct tridiagonal solve"
        )
        assert direct_table.columns == [
            "iteration",
            "||F||_2",
            "max|F|",
            "cond",
            "linear solver",
            "note",
        ]

        nonlinear = solve(
            validate_inputs(META, NONLINEAR_ROBIN_PAYLOAD, LIMITS), LIMITS
        )
        table = next(
            table for table in nonlinear.tables if table.title == "Newton iterations and residuals"
        )
        assert table.columns == [
            "iteration",
            "||F||_2",
            "||delta||_2",
            "lambda",
            "max|F|",
            "note",
        ]
        assert [row[0] for row in table.rows] == list(
            range(1, len(table.rows) + 1)
        )
        def as_float(value: Any) -> float:
            text = str(value).replace(r"\times 10^{", "e").replace("}", "")
            return float(text)

        for row in table.rows:
            assert np.isfinite(as_float(row[1]))
            assert np.isfinite(as_float(row[2]))
            assert 0.0 < as_float(row[3]) <= 1.0

    def test_nonlinear_steps_show_each_correction(self) -> None:
        response = solve(validate_inputs(META, NONLINEAR_PAYLOAD, LIMITS), LIMITS)
        titles = [step.title for step in response.steps]
        assert "Newton linearisation" in titles
        assert "Iteration 1: correction" in titles
        assert f"Iteration {response.result['iterations']}: correction" in titles
        correction = next(step for step in response.steps if step.title == "Iteration 1: correction")
        assert "\\|F^{(1)}\\|_2" in correction.latex
        assert "\\lambda_{1}" in correction.latex
        assert "max|F|" not in correction.latex  # rendered as max_i|F_i|

    def test_first_tridiagonal_equation_has_expected_coefficients(self) -> None:
        response = run()
        table = next(
            table
            for table in response.tables
            if table.title == "Tridiagonal equations (first rows)"
        )
        assert table.columns == ["row", "a_i", "b_i", "c_i", "right side"]
        assert table.rows[0][0] == 1
        assert float(table.rows[0][1]) == pytest.approx(0.0, abs=1e-12)
        assert float(table.rows[0][2]) == pytest.approx(-2.01, abs=1e-9)
        assert float(table.rows[0][3]) == pytest.approx(1.0, abs=1e-9)

    def test_iteration_and_solution_tables_are_present(self) -> None:
        response = run()
        titles = [table.title for table in response.tables]
        assert titles[0] == "Direct tridiagonal solve"
        assert "Thomas sweep table" in titles
        assert "Tridiagonal equations (first rows)" in titles
        assert "Finite-difference solution" in titles
        assert "Values at the target x" in titles
        assert "Result summary" in titles
        solution = next(table for table in response.tables if table.title == "Finite-difference solution")
        assert solution.columns == ["i", "x_i", "y_i", "y'_i", "Exact y(x)", "|error|"]
        assert len(solution.rows) == 11

    def test_plot_and_error_info_are_populated(self) -> None:
        response = run()
        assert response.plot is not None
        names = [str(trace.get("name", "")) for trace in response.plot.traces]
        assert "finite differences" in names
        assert any("max residual" in name for name in names)
        assert response.plot.layout["grid"]["columns"] == 2
        assert response.errors is not None
        assert response.errors.absolute is not None
        assert response.errors.absolute < 1e-4

    def test_grid_refinement_is_second_order(self) -> None:
        response = run(step_study=True)
        study = next(table for table in response.tables if table.title == "Grid refinement study")
        assert [row[1] for row in study.rows] == ["10", "20", "40"]
        assert all(1.9 <= order <= 2.1 for order in observed_orders(response))

    def test_comparison_table_includes_max_error_column(self) -> None:
        response = run(compare=True)
        table = next(table for table in response.tables if table.title == "Method comparison")
        assert table.columns == [
            "Method",
            "Status",
            "Max error (exact or SciPy reference)",
            "Cost",
        ]
        assert [row[0] for row in table.rows] == [
            "Boundary Value Problems (Shooting)",
            "Boundary Value Problems (Finite Difference)",
        ]
        assert [row[1] for row in table.rows] == ["converged", "converged"]
        assert all(row[2] != "n/a" for row in table.rows)
        assert "RK4" in table.rows[0][3]
        assert "tridiagonal" in table.rows[1][3]
        names = [str(trace.get("name", "")) for trace in response.plot.traces]
        assert any(name.startswith("Boundary Value Problems") for name in names)


class TestFDMValidation:
    @pytest.mark.parametrize(
        ("overrides", "message"),
        [
            ({"b": 0.0}, "greater than a"),
            ({"step_mode": "steps", "n": 1}, "at least"),
            ({"step_mode": "step", "h": 0.0}, "positive"),
            ({"tolerance": 0.0}, "at least"),
            ({"bc_right": "periodic"}, "one of"),
            ({"max_iterations": 0}, "at least"),
        ],
    )
    def test_invalid_inputs_raise_400_errors(
        self, overrides: dict[str, Any], message: str
    ) -> None:
        with pytest.raises(InvalidInputError, match=message):
            run(**overrides)

    @pytest.mark.parametrize(
        ("overrides", "missing", "message"),
        [
            ({}, "beta", "beta"),
            (
                {"bc_right": "robin", "kappa": 0.0, "gamma": 1.0},
                "gamma",
                "gamma",
            ),
        ],
    )
    def test_boundary_values_are_required_by_problem_model(
        self, overrides: dict[str, Any], missing: str, message: str
    ) -> None:
        values = validate_inputs(META, {**LINEAR_PAYLOAD, **overrides}, LIMITS)
        del values[missing]
        with pytest.raises(InvalidInputError, match=message):
            prepare_bvp(values)

    def test_unknown_symbol_raises_expression_error(self) -> None:
        with pytest.raises(ExpressionError):
            run(function="y + q")

    def test_nonlinear_coefficients_come_from_scaled_newton_jacobian(self) -> None:
        bvp = prepare_bvp(validate_inputs(META, NONLINEAR_PAYLOAD, LIMITS))
        n = 10
        xs = [index / n for index in range(n + 1)]
        ys = [4.0 - 3.0 * x for x in xs]  # straight-line y0(x), independent of solver
        rows = coefficient_rows(bvp, xs, ys, 1.0 / n)
        assert len(rows) == n - 1
        # f_y = 3y = 12 at x=0.1, y=3.7? no: use actual y from y0.
        y1 = ys[1]
        expected_b1 = -2.0 - (0.1**2) * (3.0 * y1)
        assert rows[0][2] == pytest.approx(expected_b1, abs=1e-12)
        assert rows[0][3] == pytest.approx(1.0, abs=1e-12)
        with pytest.raises(InvalidInputError, match="at least two subintervals"):
            run_fd(bvp, n=1)


class TestFDMMetadata:
    def test_id_and_name_are_unchanged(self) -> None:
        assert META.id == "bvp_finite_difference"
        assert META.name == "Boundary Value Problems (Finite Difference)"
        assert META.chapter == Chapter.CH5_ODE

    def test_theory_formulas_and_pseudocode_are_present(self) -> None:
        assert "ghost point" in META.theory
        assert "pivoted banded" in META.theory
        assert len(META.formulas) >= 5
        assert any("ghost" in formula.label.lower() for formula in META.formulas)
        assert "FiniteDifferenceBVP" in META.pseudocode
        assert "Thomas" in META.pseudocode
        assert "pivoted banded" in META.pseudocode

    def test_schema_exposes_initial_guess_and_shared_toggles(self) -> None:
        keys = {field.key for field in META.input_schema}
        assert {"function", "a", "b", "alpha", "bc_right", "y0"} <= keys
        assert {"compare", "step_study", "verify_with_scipy"} <= keys
        guess = next(field for field in META.input_schema if field.key == "y0")
        assert guess.required is False

    def test_examples_validate_and_converge(self) -> None:
        for example in META.examples:
            inputs = validate_inputs(META, example.inputs, LIMITS)
            response = solve(inputs, LIMITS)
            assert response.status == SolveStatus.CONVERGED, example.name
            assert response.steps and response.tables


class TestFDMApi:
    PAYLOAD: ClassVar[dict[str, Any]] = LINEAR_PAYLOAD

    def test_catalogue_lists_finite_difference_as_available(self, client: TestClient) -> None:
        body = client.get("/api/methods").json()
        method = next(method for method in body["methods"] if method["id"] == META.id)
        assert method["name"] == "Boundary Value Problems (Finite Difference)"
        assert method["status"] == MethodStatus.AVAILABLE
        assert method["input_schema"]

    def test_catalogue_counts_50_available_and_1_coming_soon(self, client: TestClient) -> None:
        statuses = [method["status"] for method in client.get("/api/methods").json()["methods"]]
        assert statuses.count("available") == 50
        assert statuses.count("coming_soon") == 1

    def test_detail_returns_theory_pseudocode_and_schema(self, client: TestClient) -> None:
        body = client.get("/api/methods/bvp_finite_difference").json()
        assert "ghost point" in body["theory"]
        assert "FiniteDifferenceBVP" in body["pseudocode"]
        assert body["input_schema"]

    def test_solve_contract(self, client: TestClient) -> None:
        response = client.post("/api/solve/bvp_finite_difference", json=self.PAYLOAD)
        assert response.status_code == 200
        body = response.json()
        expected_ys, _ = numpy_linear_grid(10)
        assert body["status"] == "converged"
        assert body["result"]["target_values"][0] == pytest.approx(
            float(expected_ys[5]), abs=1e-9
        )
        assert body["result"]["max_residual"] < 1e-10
        assert body["pseudocode"]
        assert "def solve" in body["python_source"]
        assert body["plot"]["traces"]
        sweep = next(table for table in body["tables"] if table["title"] == "Thomas sweep table")
        assert len(sweep["rows"]) == 9

    def test_api_returns_200_with_failed_status_and_fix_hint(self, client: TestClient) -> None:
        response = client.post("/api/solve/bvp_finite_difference", json=SINGULAR_PAYLOAD)
        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "failed"
        assert "ill-conditioned" in body["result"]["status_detail"]
        assert body["result"]["hint"]
        assert any("Change N" in warning for warning in body["warnings"])

    def test_api_returns_400_for_malformed_input(self, client: TestClient) -> None:
        response = client.post(
            "/api/solve/bvp_finite_difference", json={**self.PAYLOAD, "n": "banana"}
        )
        assert response.status_code == 400
        assert response.json()["code"] == "invalid_input"

    def test_api_comparison_includes_max_error_column(self, client: TestClient) -> None:
        response = client.post(
            "/api/solve/bvp_finite_difference", json={**self.PAYLOAD, "compare": True}
        )
        assert response.status_code == 200
        table = next(
            table for table in response.json()["tables"] if table["title"] == "Method comparison"
        )
        assert "Max error (exact or SciPy reference)" in table["columns"]
        assert [row[1] for row in table["rows"]] == ["converged", "converged"]
        assert all(row[2] != "n/a" for row in table["rows"])

    @pytest.mark.parametrize("n", [10, 20, 100])
    def test_resonance_api_returns_within_budget(self, client: TestClient, n: int) -> None:
        start = perf_counter()
        response = client.post(
            "/api/solve/bvp_finite_difference",
            json={**RESONANCE_PAYLOAD, "n": n},
        )
        elapsed = perf_counter() - start
        body = response.json()
        message = next(
            warning
            for warning in body["warnings"]
            if warning.startswith("The grid is close to resonance")
        )
        print(
            f"resonance API N={n}: {elapsed:.3f}s status={body['status']} "
            f"cond={body['result']['condition_number']!r} message={message!r}"
        )
        expected_status = "failed" if n == 100 else "converged"
        assert response.status_code == 200
        assert elapsed < 3.0
        assert body["status"] == expected_status
        assert body["result"]["condition_number"] == pytest.approx(
            numpy_resonance_condition(n)
        )
        assert f"N = {n}" in message
        if expected_status == "failed":
            assert body["result"]["status_detail"] == (
                "the BVP likely has no solution at this resonance"
            )
        else:
            assert not body["result"]["status_detail"]

    def test_export_pdf_and_csv(self, client: TestClient) -> None:
        for fmt in ("pdf", "csv"):
            response = client.post(
                f"/api/export/bvp_finite_difference?format={fmt}", json=self.PAYLOAD
            )
            assert response.status_code == 200
            if fmt == "pdf":
                assert response.content.startswith(b"%PDF")
            else:
                assert "tridiagonal" in response.text
                assert "converged" in response.text
