"""Tests for the Chapter 5 boundary-value finite-difference solver (D2)."""

from __future__ import annotations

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

SECOND_BRANCH_PAYLOAD: dict[str, Any] = {
    **NONLINEAR_PAYLOAD,
    "y0": "4-20*x",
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


def run(**overrides: Any) -> Any:
    """Validate a payload exactly as the API does, then solve it directly."""
    payload = {**LINEAR_PAYLOAD, **overrides}
    return solve(validate_inputs(META, payload, LIMITS), LIMITS)


def scipy_midpoint(rhs: Any, alpha: float, right_value: float, slope: float) -> float:
    """Independent SciPy ``solve_bvp`` value at x = 0.5."""

    def system(x: np.ndarray, state: np.ndarray) -> np.ndarray:
        values = [
            rhs(float(t), float(y), float(z))
            for t, y, z in zip(x, state[0], state[1], strict=True)
        ]
        return np.vstack([state[1], np.asarray(values, dtype=float)])

    def boundary(left: np.ndarray, right: np.ndarray) -> np.ndarray:
        return np.array([left[0] - alpha, right[0] - right_value])

    mesh = np.linspace(0.0, 1.0, 201)
    guess = np.vstack(
        [alpha + slope * mesh, np.full_like(mesh, slope)]
    )
    reference = solve_bvp(system, boundary, mesh, guess, tol=1e-10, max_nodes=20_000)
    assert reference.success
    return float(reference.sol(0.5)[0])


class TestFDMValues:
    def test_linear_dirichlet_is_solved_in_one_solve(self) -> None:
        response = run()
        assert response.status == SolveStatus.CONVERGED
        assert response.result["method"] == "direct"
        assert response.result["problem_type"] == "linear"
        assert response.result["iterations"] == 1
        assert response.result["linear_solves"] == 1
        assert response.result["y_at_b"] == pytest.approx(1.0, abs=1e-12)
        assert response.result["boundary_residual"] == pytest.approx(0.0, abs=1e-12)
        # Exact midpoint is 0.443409442; N=10 centred differences give 0.443452078.
        assert response.result["target_values"][0] == pytest.approx(
            0.44345207751119037, abs=1e-12
        )
        assert response.result["max_error_vs_exact"] == pytest.approx(
            4.414591465085049e-05, abs=1e-12
        )

    def test_linear_dirichlet_refined_grid_matches_exact(self) -> None:
        response = run(n=200)
        assert response.status == SolveStatus.CONVERGED
        assert response.result["target_values"][0] == pytest.approx(
            0.4434095487071704, abs=1e-12
        )
        assert response.result["max_residual"] == pytest.approx(5.607847519684128e-12, rel=0.1)
        assert response.result["max_error_vs_exact"] < 1e-6

    def test_neumann_right_condition(self) -> None:
        response = run(
            bc_right="robin",
            beta=None,
            kappa=0.0,
            gamma=float(np.cosh(1.0)),
            exact_solution="sinh(x)",
        )
        assert response.status == SolveStatus.CONVERGED
        assert response.result["bc_right"] == "robin"
        assert response.result["y_at_b"] == pytest.approx(1.2198483339511739, abs=1e-10)
        assert response.result["target_values"][0] == pytest.approx(
            0.5409442779392124, abs=1e-10
        )
        assert response.result["boundary_residual"] == pytest.approx(0.0, abs=1e-10)
        refined = run(
            n=200,
            bc_right="robin",
            beta=None,
            kappa=0.0,
            gamma=float(np.cosh(1.0)),
            exact_solution="sinh(x)",
        )
        assert refined.result["y_at_b"] == pytest.approx(float(np.sinh(1.0)), abs=0.003)

    def test_robin_right_condition(self) -> None:
        response = run(
            bc_right="robin",
            beta=None,
            kappa=1.0,
            gamma=float(np.e),
            exact_solution="sinh(x)",
        )
        assert response.status == SolveStatus.CONVERGED
        assert response.result["y_at_b"] == pytest.approx(1.2001363759763914, abs=1e-10)
        assert response.result["target_values"][0] == pytest.approx(
            0.5322029692234819, abs=1e-10
        )
        assert response.result["boundary_residual"] == pytest.approx(0.0, abs=1e-10)

    def test_nonlinear_newton_first_solution(self) -> None:
        response = solve(validate_inputs(META, NONLINEAR_PAYLOAD, LIMITS), LIMITS)
        assert response.status == SolveStatus.CONVERGED
        # Expected y(0.5) = 4/1.5^2 = 1.77777778; N=100 gives 1.77781777.
        assert response.result["method"] == "newton"
        assert response.result["problem_type"] == "nonlinear"
        assert response.result["iterations"] == 4
        assert response.result["newton_iterations"] == 4
        assert response.result["target_values"][0] == pytest.approx(
            1.7778177722089215, abs=1e-10
        )
        assert response.result["max_residual"] == pytest.approx(4.595435143528448e-12, rel=0.1)
        assert response.result["y_at_b"] == pytest.approx(1.0, abs=1e-10)

    def test_nonlinear_second_solution_from_guess(self) -> None:
        response = solve(validate_inputs(META, SECOND_BRANCH_PAYLOAD, LIMITS), LIMITS)
        assert response.status == SolveStatus.CONVERGED
        # Expected y(0.5) = -10.53622621; N=100 gives -10.53576807.
        assert response.result["target_values"][0] == pytest.approx(
            -10.535768068082856, abs=1e-8
        )
        assert response.result["iterations"] == 7
        assert any("more than one solution" in warning for warning in response.warnings)

    def test_h_step_mode_rounds_to_grid(self) -> None:
        response = run(step_mode="step", h=0.3)
        assert response.status == SolveStatus.CONVERGED
        assert response.result["N"] == 3
        assert response.result["h"] == pytest.approx(1.0 / 3.0)
        assert any("did not divide" in warning for warning in response.warnings)


class TestSciPyAgreement:
    def test_linear_case_matches_solve_bvp(self) -> None:
        expected = scipy_midpoint(lambda x, y, z: y, 0.0, 1.0, 1.0)
        response = run(n=200)
        assert response.result["target_values"][0] == pytest.approx(expected, abs=1e-6)

    def test_nonlinear_case_matches_solve_bvp(self) -> None:
        expected = scipy_midpoint(lambda x, y, z: 1.5 * y**2, 4.0, 1.0, -8.0)
        response = solve(validate_inputs(META, NONLINEAR_PAYLOAD, LIMITS), LIMITS)
        assert response.result["target_values"][0] == pytest.approx(expected, abs=1e-4)

    def test_second_solution_matches_solve_bvp(self) -> None:
        expected = scipy_midpoint(lambda x, y, z: 1.5 * y**2, 4.0, 1.0, -20.0)
        response = solve(validate_inputs(META, SECOND_BRANCH_PAYLOAD, LIMITS), LIMITS)
        assert response.result["target_values"][0] == pytest.approx(expected, abs=1e-3)


class TestFDMStatuses:
    def test_singular_grid_reports_failed(self) -> None:
        response = solve(validate_inputs(META, SINGULAR_PAYLOAD, LIMITS), LIMITS)
        assert response.status == SolveStatus.FAILED
        assert response.result["status_detail"] == "The tridiagonal system is singular at its first pivot."
        assert any("Change N" in warning for warning in response.warnings)
        assert response.result["max_error_vs_exact"] is None

    def test_huge_initial_guess_reports_diverged(self) -> None:
        response = solve(validate_inputs(META, DIVERGED_PAYLOAD, LIMITS), LIMITS)
        assert response.status == SolveStatus.DIVERGED
        assert "blew up" in response.result["status_detail"]
        assert "better y0(x)" in response.result["status_detail"]
        assert response.tables[0].title == "Newton iterations and residuals"

    def test_one_iteration_budget_reports_max_iter(self) -> None:
        payload = {**NONLINEAR_PAYLOAD, "max_iterations": 1}
        response = solve(validate_inputs(META, payload, LIMITS), LIMITS)
        assert response.status == SolveStatus.MAX_ITER
        assert "budget" in response.result["status_detail"]
        assert "raise max_iterations" in response.result["status_detail"]
        assert response.result["iterations"] == 1

    def test_non_finite_initial_guess_reports_failed(self) -> None:
        response = solve(validate_inputs(META, BAD_GUESS_PAYLOAD, LIMITS), LIMITS)
        assert response.status == SolveStatus.FAILED
        assert "non-finite" in response.result["status_detail"]
        assert any("finite y0(x)" in warning for warning in response.warnings)


class TestFDMStructure:
    def test_steps_contain_substituted_numbers(self) -> None:
        response = run()
        titles = [step.title for step in response.steps]
        assert "Assemble the first equations" in titles
        assert any("Convergence check" in title for title in titles)
        first = next(step for step in response.steps if step.title == "Assemble the first equations")
        assert "-201.000000" in first.latex
        assert "y_1" in first.latex
        assert "p(x)" in first.latex

    def test_nonlinear_steps_show_each_correction(self) -> None:
        response = solve(validate_inputs(META, NONLINEAR_PAYLOAD, LIMITS), LIMITS)
        titles = [step.title for step in response.steps]
        assert "Newton linearisation" in titles
        assert "Iteration 1: correction" in titles
        assert "Iteration 4: correction" in titles
        correction = next(step for step in response.steps if step.title == "Iteration 1: correction")
        assert "tolerance" in correction.latex
        assert "max" in correction.latex

    def test_first_tridiagonal_equation_has_expected_coefficients(self) -> None:
        response = run()
        table = next(table for table in response.tables if table.title.startswith("Tridiagonal"))
        assert table.columns == ["row", "a_i", "b_i", "c_i", "right side"]
        assert table.rows[0][0] == 1
        assert float(table.rows[0][1]) == pytest.approx(0.0, abs=1e-12)
        assert float(table.rows[0][2]) == pytest.approx(-201.0, abs=1e-9)
        assert float(table.rows[0][3]) == pytest.approx(100.0, abs=1e-9)

    def test_iteration_and_solution_tables_are_present(self) -> None:
        response = run()
        titles = [table.title for table in response.tables]
        assert titles[0] == "Direct tridiagonal solve"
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
        orders = next(
            table for table in response.tables if table.title == "Observed order of accuracy"
        )
        assert [row[1] for row in study.rows] == ["10", "20", "40"]
        assert float(orders.rows[-1][1]) == pytest.approx(2.0, abs=0.1)

    def test_comparison_lists_both_bvp_methods(self) -> None:
        response = run(compare=True)
        table = next(table for table in response.tables if table.title == "Method comparison")
        assert [row[0] for row in table.rows] == [
            "Boundary Value Problems (Shooting)",
            "Boundary Value Problems (Finite Difference)",
        ]
        assert [row[1] for row in table.rows] == ["converged", "converged"]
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

    def test_nonlinear_coefficients_come_from_newton_jacobian(self) -> None:
        bvp = prepare_bvp(validate_inputs(META, NONLINEAR_PAYLOAD, LIMITS))
        rows = coefficient_rows(bvp, [index * 0.1 for index in range(11)], [4.0] * 11, 0.1)
        assert len(rows) == 9
        assert rows[0][2] < -200.0
        assert rows[0][3] > 0.0
        with pytest.raises(InvalidInputError, match="at least two subintervals"):
            run_fd(bvp, n=1)


class TestFDMMetadata:
    def test_id_and_name_are_unchanged(self) -> None:
        assert META.id == "bvp_finite_difference"
        assert META.name == "Boundary Value Problems (Finite Difference)"
        assert META.chapter == Chapter.CH5_ODE

    def test_theory_formulas_and_pseudocode_are_present(self) -> None:
        assert "tridiagonal" in META.theory
        assert len(META.formulas) >= 5
        assert any("Centred" in formula.label for formula in META.formulas)
        assert "FiniteDifferenceBVP" in META.pseudocode
        assert "Thomas" in META.pseudocode

    def test_schema_exposes_initial_guess_and_shared_toggles(self) -> None:
        keys = {field.key for field in META.input_schema}
        assert {"function", "a", "b", "alpha", "bc_right", "y0"} <= keys
        assert {"compare", "step_study"} <= keys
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

    def test_catalogue_has_44_available_and_7_coming_soon(self, client: TestClient) -> None:
        statuses = [method["status"] for method in client.get("/api/methods").json()["methods"]]
        assert statuses.count("available") == 44
        assert statuses.count("coming_soon") == 7

    def test_detail_returns_theory_pseudocode_and_schema(self, client: TestClient) -> None:
        body = client.get("/api/methods/bvp_finite_difference").json()
        assert body["theory"]
        assert "FiniteDifferenceBVP" in body["pseudocode"]
        assert body["input_schema"]

    def test_solve_contract(self, client: TestClient) -> None:
        response = client.post("/api/solve/bvp_finite_difference", json=self.PAYLOAD)
        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "converged"
        assert body["result"]["target_values"][0] == pytest.approx(
            0.44345207751119037, abs=1e-9
        )
        assert body["result"]["max_residual"] < 1e-10
        assert body["pseudocode"]
        assert "def solve" in body["python_source"]
        assert body["plot"]["traces"]

    def test_api_returns_200_with_failed_status_and_fix_hint(self, client: TestClient) -> None:
        response = client.post("/api/solve/bvp_finite_difference", json=SINGULAR_PAYLOAD)
        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "failed"
        assert "singular" in body["result"]["status_detail"]
        assert any("Change N" in warning for warning in body["warnings"])

    def test_api_returns_400_for_malformed_input(self, client: TestClient) -> None:
        response = client.post(
            "/api/solve/bvp_finite_difference", json={**self.PAYLOAD, "n": "banana"}
        )
        assert response.status_code == 400
        assert response.json()["code"] == "invalid_input"

    def test_api_comparison_lists_both_methods(self, client: TestClient) -> None:
        response = client.post(
            "/api/solve/bvp_finite_difference", json={**self.PAYLOAD, "compare": True}
        )
        assert response.status_code == 200
        table = next(
            table for table in response.json()["tables"] if table["title"] == "Method comparison"
        )
        assert [row[0] for row in table["rows"]] == [
            "Boundary Value Problems (Shooting)",
            "Boundary Value Problems (Finite Difference)",
        ]
        assert [row[1] for row in table["rows"]] == ["converged", "converged"]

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
