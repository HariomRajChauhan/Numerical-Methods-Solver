"""Tests for the Chapter 5 boundary-value shooting solver (D1)."""

from __future__ import annotations

import warnings
from functools import lru_cache
from typing import Any, ClassVar

import numpy as np
import pytest
from fastapi.testclient import TestClient
from scipy.integrate import solve_bvp

from app.core.errors import ExpressionError, InvalidInputError
from app.core.models import Chapter, MethodStatus, SolverLimits, SolveStatus
from app.core.validation import validate_inputs
from app.solvers.ch5_ode._bvp import prepare_bvp
from app.solvers.ch5_ode._shooting import run_shooting
from app.solvers.ch5_ode.bvp_shooting import META, solve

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
    "s1": 0.0,
    "s2": 1.0,
    "update_rule": "secant",
    "tolerance": 1e-6,
    "max_iterations": 20,
    "exact_solution": "sinh(x)/sinh(1)",
    "targets": [0.5],
    "decimal_precision": 6,
}

NONLINEAR_PAYLOAD: dict[str, Any] = {
    **LINEAR_PAYLOAD,
    "function": "1.5*y^2",
    "alpha": 4.0,
    "n": 100,
    "s1": -7.0,
    "s2": -9.0,
    "exact_solution": "4/(1+x)^2",
}

NONLINEAR_ROBIN_PAYLOAD: dict[str, Any] = {
    **NONLINEAR_PAYLOAD,
    "bc_right": "robin",
    "beta": None,
    "kappa": 1.0,
    "gamma": 0.0,
}

RESONANCE_PAYLOAD: dict[str, Any] = {
    **LINEAR_PAYLOAD,
    "function": "-pi^2*y",
    "beta": 0.0,
    "s1": 1.0,
    "s2": 2.0,
    "exact_solution": "",
    "targets": None,
}

BLOWUP_PAYLOAD: dict[str, Any] = {
    **LINEAR_PAYLOAD,
    "function": "y^2",
    "alpha": 1.0,
    "beta": 1.0,
    "n": 100,
    "s1": 100.0,
    "s2": 200.0,
    "exact_solution": "",
    "targets": None,
}


def run(**overrides: Any) -> Any:
    """Validate a payload exactly as the API does, then solve it directly."""
    payload = {**LINEAR_PAYLOAD, **overrides}
    return solve(validate_inputs(META, payload, LIMITS), LIMITS)


def rhs_linear(x: float, y: float, z: float) -> float:
    """The independent reference right-hand side y'' = y."""
    del x, z
    return y


def rhs_nonlinear(x: float, y: float, z: float) -> float:
    """The independent reference right-hand side y'' = 1.5 y^2."""
    del x, z
    return 1.5 * y**2


@lru_cache(maxsize=32)
def scipy_bvp(
    rhs: Any,
    alpha: float,
    right_value: float,
    slope_guess: float,
    *,
    robin: bool = False,
    kappa: float = 0.0,
) -> tuple[float, float]:
    """Independent, cached SciPy reference: (initial slope, y(0.5))."""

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
    guess = np.vstack(
        [alpha + slope_guess * mesh, np.full_like(mesh, slope_guess)]
    )
    reference = solve_bvp(system, boundary, mesh, guess, tol=1e-10, max_nodes=20_000)
    assert reference.success
    return float(reference.sol(0.0)[1]), float(reference.sol(0.5)[0])


class TestShootingValues:
    def test_linear_dirichlet_initial_slope(self) -> None:
        response = run()
        assert response.status == SolveStatus.CONVERGED
        # Expected y'(0) = 1/sinh(1) = 0.8509181282; RK4 gives 0.8509190035.
        assert response.result["initial_slope"] == pytest.approx(0.8509190034732631, abs=1e-12)
        assert response.result["y_at_b"] == pytest.approx(1.0, abs=1e-10)
        assert response.result["boundary_miss"] == pytest.approx(0.0, abs=1e-10)
        assert response.result["shots"] == 3
        assert response.result["problem_type"] == "linear"

    def test_linear_dirichlet_target_matches_exact(self) -> None:
        response = run()
        expected = np.sinh(0.5) / np.sinh(1.0)
        # Actual API value 0.44340951225268693; exact 0.4434094419850370.
        assert response.result["target_values"][0] == pytest.approx(float(expected), abs=1e-6)
        assert response.result["target_x"] == [0.5]

    def test_linear_dirichlet_table_has_exact_column(self) -> None:
        response = run()
        table = next(table for table in response.tables if table.title == "Final solution")
        assert table.columns == ["i", "x_i", "y_i", "y'_i", "Exact y(x)", "|error|"]
        assert float(table.rows[-1][4]) == pytest.approx(1.0, abs=1e-6)
        assert float(table.rows[-1][1]) == pytest.approx(1.0, abs=1e-6)

    def test_neumann_condition_and_newton_update(self) -> None:
        response = run(
            bc_right="robin",
            kappa=0.0,
            gamma=float(np.cosh(1.0)),
            exact_solution="sinh(x)",
            update_rule="newton",
        )
        assert response.status == SolveStatus.CONVERGED
        assert response.result["initial_slope"] == pytest.approx(1.0, abs=1e-5)
        assert response.result["y_at_b"] == pytest.approx(float(np.sinh(1.0)), abs=1e-6)
        assert any("Sensitivity system for Newton" in step.title for step in response.steps)

    def test_robin_condition(self) -> None:
        # y(0)=0 and y''=y force y = B sinh(x); y'(1)+y(1)=B e = e gives B=1.
        response = run(
            bc_right="robin",
            kappa=1.0,
            gamma=float(np.e),
            exact_solution="sinh(x)",
            function="y",
            update_rule="newton",
        )
        assert response.status == SolveStatus.CONVERGED
        assert response.result["initial_slope"] == pytest.approx(1.0, abs=1e-5)
        assert response.result["y_at_b"] == pytest.approx(float(np.sinh(1.0)), abs=1e-5)

    def test_nonlinear_first_solution(self) -> None:
        payload = {**NONLINEAR_PAYLOAD}
        response = solve(validate_inputs(META, payload, LIMITS), LIMITS)
        assert response.status == SolveStatus.CONVERGED
        # Expected y'(0) = -8 exactly; secant with N=100 gives -8.0000000435.
        assert response.result["initial_slope"] == pytest.approx(-8.0, abs=1e-6)
        assert response.result["target_values"][0] == pytest.approx(
            4.0 / (1.5**2), abs=1e-6
        )
        assert response.result["boundary_miss"] == pytest.approx(0.0, abs=1e-7)
        assert response.result["problem_type"] == "nonlinear"
        assert response.result["shots"] <= 20

    def test_nonlinear_robin_matches_exact_solution(self) -> None:
        response = solve(
            validate_inputs(META, NONLINEAR_ROBIN_PAYLOAD, LIMITS), LIMITS
        )
        # Exact y = 4/(1+x)^2 has y'(x) = -8/(1+x)^3, so y'(1) = -1 and kappa*y(1) = 1.
        assert response.status == SolveStatus.CONVERGED
        assert response.result["bc_right"] == "robin"
        assert response.result["initial_slope"] == pytest.approx(-8.0, abs=1e-6)
        assert response.result["target_values"][0] == pytest.approx(16.0 / 9.0, abs=1e-6)
        assert response.result["y_at_b"] == pytest.approx(1.0, abs=1e-6)
        assert response.result["boundary_miss"] == pytest.approx(0.0, abs=1e-7)

    def test_nonlinear_newton_update(self) -> None:
        response = solve(
            validate_inputs(META, {**NONLINEAR_PAYLOAD, "update_rule": "newton"}, LIMITS),
            LIMITS,
        )
        assert response.status == SolveStatus.CONVERGED
        assert response.result["initial_slope"] == pytest.approx(-8.0, abs=1e-6)
        assert any("Sensitivity system for Newton" in step.title for step in response.steps)

    def test_nonlinear_second_solution(self) -> None:
        payload = {
            **NONLINEAR_PAYLOAD,
            "s1": -35.0,
            "s2": -37.0,
            "n": 200,
            "exact_solution": "",
        }
        response = solve(validate_inputs(META, payload, LIMITS), LIMITS)
        assert response.status == SolveStatus.CONVERGED
        # Expected y'(0) = -35.858548825; shooting gives -35.8585488386.
        assert response.result["initial_slope"] == pytest.approx(-35.858548825, abs=1e-5)
        assert response.result["target_values"][0] == pytest.approx(-10.536226209, abs=1e-5)
        assert any("more than one solution" in warning for warning in response.warnings)

    def test_h_step_mode_rounds_to_grid(self) -> None:
        response = run(step_mode="step", h=0.3)
        assert response.status == SolveStatus.CONVERGED
        assert response.result["N"] == 3
        assert response.result["h"] == pytest.approx(1.0 / 3.0)
        assert any("did not divide" in warning for warning in response.warnings)


class TestSciPyAgreement:
    def test_linear_case_matches_solve_bvp(self) -> None:
        slope, midpoint = scipy_bvp(rhs_linear, 0.0, 1.0, 1.0)
        response = run(n=100)
        assert response.result["initial_slope"] == pytest.approx(slope, abs=1e-4)
        assert response.result["target_values"][0] == pytest.approx(midpoint, abs=1e-4)

    def test_nonlinear_case_matches_solve_bvp(self) -> None:
        slope, midpoint = scipy_bvp(rhs_nonlinear, 4.0, 1.0, -8.0)
        response = solve(validate_inputs(META, NONLINEAR_PAYLOAD, LIMITS), LIMITS)
        assert response.result["initial_slope"] == pytest.approx(slope, abs=1e-5)
        assert response.result["target_values"][0] == pytest.approx(midpoint, abs=1e-5)

    def test_second_nonlinear_solution_matches_solve_bvp(self) -> None:
        slope, midpoint = scipy_bvp(rhs_nonlinear, 4.0, 1.0, -20.0)
        payload = {
            **NONLINEAR_PAYLOAD,
            "s1": -35.0,
            "s2": -37.0,
            "n": 200,
            "exact_solution": "",
        }
        response = solve(validate_inputs(META, payload, LIMITS), LIMITS)
        assert response.result["initial_slope"] == pytest.approx(slope, abs=1e-5)
        assert response.result["target_values"][0] == pytest.approx(midpoint, abs=1e-5)


class TestShootingStatuses:
    def test_resonance_reports_failed(self) -> None:
        response = solve(validate_inputs(META, RESONANCE_PAYLOAD, LIMITS), LIMITS)
        assert response.status == SolveStatus.FAILED
        assert "no effect" in response.result["status_detail"]
        assert any("resonance" in warning for warning in response.warnings)

    def test_blow_up_reports_diverged(self) -> None:
        response = solve(validate_inputs(META, BLOWUP_PAYLOAD, LIMITS), LIMITS)
        assert response.status == SolveStatus.DIVERGED
        assert "diverged" in response.result["status_detail"]
        assert response.result["shots"] == 1

    def test_blow_up_emits_no_numpy_overflow_warning(self) -> None:
        with (
            np.errstate(all="warn"),
            warnings.catch_warnings(),
        ):
            warnings.simplefilter("error", RuntimeWarning)
            response = solve(validate_inputs(META, BLOWUP_PAYLOAD, LIMITS), LIMITS)
        assert response.status == SolveStatus.DIVERGED

    def test_one_shot_budget_reports_max_iter(self) -> None:
        response = solve(
            validate_inputs(META, {**NONLINEAR_PAYLOAD, "max_iterations": 1}, LIMITS),
            LIMITS,
        )
        assert response.status == SolveStatus.MAX_ITER
        assert "budget" in response.result["status_detail"]
        assert response.result["initial_slope"] == pytest.approx(-7.0)

    def test_two_shots_are_insufficient_for_linear_verification(self) -> None:
        response = run(max_iterations=2)
        assert response.status == SolveStatus.MAX_ITER
        assert "verification shot" in response.result["status_detail"]


class TestShootingStructure:
    def test_steps_contain_substituted_numbers(self) -> None:
        response = run()
        first = next(step for step in response.steps if step.title == "Shot 1: first RK4 step")
        assert "K_1 = F(0, (0, 0))" in first.latex
        assert "K_2" in first.latex and "K_4" in first.latex
        update = next(step for step in response.steps if step.title == "Shot 3: slope update")
        assert "0.850919" in update.latex
        assert any("Convergence check" in step.title for step in response.steps)

    def test_no_degenerate_update_step_for_second_guess(self) -> None:
        response = run()
        titles = [step.title for step in response.steps]
        assert "Shot 2: slope update" not in titles
        assert "Shot 3: slope update" in titles

    def test_tables_and_plot_are_present(self) -> None:
        response = run()
        titles = [table.title for table in response.tables]
        assert titles[0] == "Shots: slope corrections and boundary misses"
        assert "Values at the target x" in titles
        assert "Result summary" in titles
        assert response.plot is not None
        assert response.plot.layout["grid"]["columns"] == 2
        names = [str(trace.get("name", "")) for trace in response.plot.traces]
        assert any(name.startswith("final:") for name in names)
        assert any("secant path" in name for name in names)

    def test_error_info_is_populated(self) -> None:
        response = run()
        assert response.errors is not None
        assert response.errors.absolute is not None
        assert response.errors.absolute < 1e-5

    def test_grid_refinement_is_fourth_order(self) -> None:
        response = run(step_study=True)
        study = next(table for table in response.tables if table.title == "Grid refinement study")
        orders = next(
            table for table in response.tables if table.title == "Observed order of accuracy"
        )
        assert [row[1] for row in study.rows] == ["10", "20", "40"]
        assert float(orders.rows[-1][1]) == pytest.approx(4.0, abs=0.3)

    def test_comparison_lists_both_bvp_methods(self) -> None:
        response = run(compare=True)
        table = next(table for table in response.tables if table.title == "Method comparison")
        assert [row[0] for row in table.rows] == [
            "Boundary Value Problems (Shooting)",
            "Boundary Value Problems (Finite Difference)",
        ]
        assert [row[1] for row in table.rows] == ["converged", "converged"]
        assert "shots" in table.rows[0][3]
        assert "tridiagonal" in table.rows[1][3]


class TestShootingValidation:
    @pytest.mark.parametrize(
        ("overrides", "message"),
        [
            ({"b": 0.0}, "greater than a"),
            ({"s1": 0.0, "s2": 0.0}, "different"),
            ({"update_rule": "bisection"}, "one of"),
            ({"step_mode": "steps", "n": 1}, "at least"),
            ({"step_mode": "step", "h": 0.0}, "positive"),
            ({"tolerance": 0.0}, "at least"),
        ],
    )
    def test_invalid_inputs_raise_400_errors(self, overrides: dict[str, Any], message: str) -> None:
        with pytest.raises(InvalidInputError, match=message):
            run(**overrides)

    @pytest.mark.parametrize(
        ("missing", "message"),
        [("beta", "beta"), ("gamma", "gamma")],
    )
    def test_boundary_values_are_required_by_problem_model(
        self, missing: str, message: str
    ) -> None:
        payload = dict(LINEAR_PAYLOAD)
        if missing == "gamma":
            payload.update(bc_right="robin", kappa=0.0, gamma=1.0)
        values = validate_inputs(META, payload, LIMITS)
        del values[missing]
        with pytest.raises(InvalidInputError, match=message):
            prepare_bvp(values)

    def test_unknown_symbol_raises_expression_error(self) -> None:
        with pytest.raises(ExpressionError):
            run(function="y + q")

    def test_equal_guesses_are_rejected_inside_engine(self) -> None:
        bvp = prepare_bvp(validate_inputs(META, LINEAR_PAYLOAD, LIMITS))
        with pytest.raises(InvalidInputError, match="different"):
            run_shooting(bvp, 1.0, 1.0)


class TestShootingMetadata:
    def test_id_and_name_are_unchanged(self) -> None:
        assert META.id == "bvp_shooting"
        assert META.name == "Boundary Value Problems (Shooting)"
        assert META.chapter == Chapter.CH5_ODE

    def test_theory_formulas_and_pseudocode_are_present(self) -> None:
        assert "miss function" in META.theory
        assert len(META.formulas) >= 5
        assert any("Secant" in formula.label for formula in META.formulas)
        assert "ShootingBVP" in META.pseudocode
        assert "backtrack" in META.pseudocode

    def test_schema_exposes_both_update_rules(self) -> None:
        keys = {field.key for field in META.input_schema}
        assert {"function", "a", "b", "alpha", "bc_right", "s1", "s2", "update_rule"} <= keys
        update = next(field for field in META.input_schema if field.key == "update_rule")
        assert [option.value for option in update.options] == ["secant", "newton"]
        assert any(field.key == "compare" for field in META.input_schema)
        assert any(field.key == "step_study" for field in META.input_schema)
        assert any(field.key == "verify_with_scipy" for field in META.input_schema)

    def test_examples_validate_and_converge(self) -> None:
        for example in META.examples:
            inputs = validate_inputs(META, example.inputs, LIMITS)
            response = solve(inputs, LIMITS)
            assert response.status == SolveStatus.CONVERGED, example.name
            assert response.steps and response.tables


class TestShootingApi:
    PAYLOAD: ClassVar[dict[str, Any]] = LINEAR_PAYLOAD

    def test_catalogue_lists_shooting_as_available(self, client: TestClient) -> None:
        body = client.get("/api/methods").json()
        method = next(method for method in body["methods"] if method["id"] == META.id)
        assert method["name"] == "Boundary Value Problems (Shooting)"
        assert method["status"] == MethodStatus.AVAILABLE
        assert method["input_schema"]

    def test_detail_returns_theory_pseudocode_and_schema(self, client: TestClient) -> None:
        body = client.get("/api/methods/bvp_shooting").json()
        assert body["theory"]
        assert "ShootingBVP" in body["pseudocode"]
        assert body["input_schema"]

    def test_solve_contract(self, client: TestClient) -> None:
        response = client.post("/api/solve/bvp_shooting", json=self.PAYLOAD)
        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "converged"
        assert body["result"]["initial_slope"] == pytest.approx(0.8509190034732631, abs=1e-9)
        assert body["result"]["y_at_b"] == pytest.approx(1.0, abs=1e-9)
        assert body["result"]["target_values"][0] == pytest.approx(0.44340951225268693, abs=1e-9)
        assert body["pseudocode"]
        assert "def solve" in body["python_source"]
        assert body["plot"]["traces"]

    def test_api_returns_200_with_failed_status_for_resonance(self, client: TestClient) -> None:
        response = client.post("/api/solve/bvp_shooting", json=RESONANCE_PAYLOAD)
        assert response.status_code == 200
        assert response.json()["status"] == "failed"

    def test_api_returns_400_for_malformed_input(self, client: TestClient) -> None:
        response = client.post(
            "/api/solve/bvp_shooting", json={**self.PAYLOAD, "s1": "banana"}
        )
        assert response.status_code == 400
        assert response.json()["code"] == "invalid_input"

    def test_export_pdf_and_csv(self, client: TestClient) -> None:
        for fmt in ("pdf", "csv"):
            response = client.post(
                f"/api/export/bvp_shooting?format={fmt}", json=self.PAYLOAD
            )
            assert response.status_code == 200
            if fmt == "pdf":
                assert response.content.startswith(b"%PDF")
            else:
                assert "Shots" in response.text
                assert "converged" in response.text
