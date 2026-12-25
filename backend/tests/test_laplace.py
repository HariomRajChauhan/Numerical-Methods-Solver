"""Tests for the Laplace equation solver.

Expected values come from hand calculation, exact solutions or an independent
reference script, never from the solver itself.
"""

from __future__ import annotations

import json
import math
import time
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.core.parser import parse_expression
from app.core.rate_limit import limiter
from app.solvers.ch6_pde._elliptic import Problem, iterate, solve_direct

SQUARE: dict[str, Any] = {"a": 1, "b": 1, "nx": 4, "ny": 4, "top": "100"}
SINE: dict[str, Any] = {
    **SQUARE,
    "top": "sin(pi*x)",
    "exact": "sin(pi*x)*sinh(pi*y)/sinh(pi)",
    "method": "direct",
}
HARMONIC: dict[str, Any] = {
    "a": 2, "b": 1, "nx": 5, "ny": 4,
    "left": "-y^2", "right": "4-y^2", "bottom": "x^2", "top": "x^2-1",
    "exact": "x^2-y^2",
}
FIGURE = [[1000, 1000, 1000, 1000], [2000, 0, 0, 500], [2000, 0, 0, 0], [1000, 500, 0, 0]]


@pytest.fixture(autouse=True)
def _no_rate_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(limiter, "enabled", False)


def _solve(client: TestClient, **payload: Any) -> dict[str, Any]:
    response = client.post("/api/solve/laplace", json=payload)
    assert response.status_code == 200, response.text
    data: dict[str, Any] = response.json()
    return data


def _nodes(data: dict[str, Any]) -> list[float]:
    """u1, u2, ... in order."""
    result = data["result"]
    return [result[f"u{n}"] for n in range(1, 17) if f"u{n}" in result]


def _table(data: dict[str, Any], start: str) -> dict[str, Any]:
    return next(table for table in data["tables"] if table["title"].startswith(start))


class TestReferenceValues:
    DISCRETE = (
        42.857143, 52.678571, 42.857143,
        18.75, 25.0, 18.75,
        7.142857, 9.821429, 7.142857,
    )

    @pytest.mark.parametrize("method", ["direct", "gauss_seidel", "jacobi", "sor"])
    def test_heated_plate(self, client: TestClient, method: str) -> None:
        data = _solve(client, **SQUARE, method=method, tolerance=1e-10)
        assert data["status"] == "converged"
        assert _nodes(data) == pytest.approx(self.DISCRETE, abs=1e-6)

    def test_gauss_seidel_sweeps(self, client: TestClient) -> None:
        rows = _table(_solve(client, **SQUARE), "Iteration history")["rows"]
        assert rows[0][0] == 1
        assert [float(v) for v in rows[0][1:7]] == pytest.approx(
            [25, 31.25, 32.8125, 6.25, 9.375, 10.546875], abs=1e-6
        )
        assert float(rows[0][7]) == pytest.approx(32.8125)
        assert [float(v) for v in rows[1][1:7]] == pytest.approx(
            [34.375, 44.140625, 38.671875, 11.328125, 17.1875, 14.794922], abs=1e-6
        )

    def test_last_row_of_the_first_sweeps(self, client: TestClient) -> None:
        for sweeps, expected in (
            (1, [1.5625, 2.734375, 3.320312]),
            (2, [3.515625, 6.005859, 5.200195]),
        ):
            data = _solve(client, **SQUARE, max_iterations=sweeps)
            assert _nodes(data)[6:] == pytest.approx(expected, abs=1e-6)

    @pytest.mark.parametrize(
        ("method", "sweeps"), [("jacobi", 48), ("gauss_seidel", 25), ("sor", 13)]
    )
    def test_sweep_counts(self, client: TestClient, method: str, sweeps: int) -> None:
        assert _solve(client, **SQUARE, method=method)["result"]["iterations"] == sweeps

    def test_optimal_omega(self, client: TestClient) -> None:
        # rho = cos(pi/4), so omega = 2 / (1 + sin(pi/4)).
        omega = _solve(client, **SQUARE, method="sor")["result"]["omega"]
        assert omega == pytest.approx(2 / (1 + math.sin(math.pi / 4)), rel=1e-12)
        assert omega == pytest.approx(1.171573, abs=1e-6)

    @pytest.mark.parametrize("method", ["direct", "gauss_seidel", "jacobi", "sor"])
    def test_boundary_table(self, client: TestClient, method: str) -> None:
        # By hand: 4u1 = 3000+u2+u3, 4u2 = 1500+u1+u4, 4u3 = 2500+u1+u4, 4u4 = u2+u3.
        data = _solve(
            client, boundary_mode="grid", boundary_grid=FIGURE, method=method, tolerance=1e-9
        )
        assert _nodes(data) == pytest.approx([3625 / 3, 2375 / 3, 3125 / 3, 1375 / 3], abs=1e-6)


class TestAccuracy:
    def test_harmonic_polynomial_is_exact_when_h_differs_from_k(self, client: TestClient) -> None:
        data = _solve(client, **HARMONIC, method="direct")
        assert data["result"]["h"] != data["result"]["k"]
        assert data["result"]["max_error"] < 1e-12

    @pytest.mark.parametrize("method", ["gauss_seidel", "jacobi", "sor"])
    def test_iterations_agree_with_exact_when_h_differs_from_k(
        self, client: TestClient, method: str
    ) -> None:
        data = _solve(client, **HARMONIC, method=method, tolerance=1e-12, max_iterations=2000)
        assert data["status"] == "converged"
        assert data["result"]["max_error"] < 1e-10
        assert data["result"]["max_difference_from_direct"] < 1e-10

    @pytest.mark.parametrize(("n", "error"), [(4, 0.0165654), (8, 0.00432250), (16, 0.00110884)])
    def test_sine_boundary_errors(self, client: TestClient, n: int, error: float) -> None:
        data = _solve(client, **{**SINE, "nx": n, "ny": n})
        assert data["result"]["max_error"] == pytest.approx(error, rel=1e-5)
        assert data["errors"]["absolute"] == data["result"]["max_error"]

    def test_sine_centre_value(self, client: TestClient) -> None:
        assert _solve(client, **SINE)["result"]["u5"] == pytest.approx(0.213388, abs=1e-6)

    def test_refinement_study_measures_second_order(self, client: TestClient) -> None:
        data = _solve(client, **SINE, step_study=True)
        rows = _table(data, "Grid-refinement")["rows"]
        assert [row[0] for row in rows] == ["4 x 4", "8 x 8", "16 x 16"]
        assert rows[0][4] == "-"
        assert [float(row[4]) for row in rows[1:]] == pytest.approx([1.938, 1.963], abs=1e-3)
        assert data["errors"]["order_of_convergence"] == pytest.approx(1.963, abs=1e-3)

    def test_refinement_study_reports_round_off(self, client: TestClient) -> None:
        data = _solve(client, **HARMONIC, method="direct", step_study=True)
        assert {row[4] for row in _table(data, "Grid-refinement")["rows"]} == {"round-off"}
        assert data["errors"]["order_of_convergence"] is None

    def test_refinement_study_skips_large_meshes(self, client: TestClient) -> None:
        data = _solve(client, **{**SINE, "nx": 30, "ny": 30}, step_study=True)
        table = _table(data, "Grid-refinement")
        assert [row[0] for row in table["rows"]] == ["30 x 30", "60 x 60"]
        assert "limited to 80 intervals" in table["title"]


class TestOrientation:
    """Each edge must act on its own side in every mode."""

    @pytest.mark.parametrize(
        ("edge", "largest"), [("top", "u2"), ("bottom", "u8"), ("left", "u4"), ("right", "u6")]
    )
    def test_edges_as_functions(self, client: TestClient, edge: str, largest: str) -> None:
        data = _solve(client, **{**SQUARE, "top": "0", edge: "100"}, method="direct")
        values = {key: value for key, value in data["result"].items() if key[1:].isdigit()}
        assert max(values, key=lambda key: values[key]) == largest

    def test_table_and_functions_agree(self, client: TestClient) -> None:
        # u = x^2 - y^2 tabulated on the mesh, first row at y = b.
        table = [[(2 * i / 5) ** 2 - (j / 4) ** 2 for i in range(6)] for j in range(4, -1, -1)]
        grid = _solve(
            client, boundary_mode="grid", boundary_grid=table, a=2, b=1, method="direct",
            exact="x^2-y^2",
        )
        assert grid["result"]["max_error"] < 1e-12
        assert _nodes(grid) == pytest.approx(
            _nodes(_solve(client, **HARMONIC, method="direct")), abs=1e-12
        )

    def test_interior_cells_of_the_table_are_ignored(self, client: TestClient) -> None:
        filled = [list(row) for row in FIGURE]
        filled[1][1] = filled[2][2] = 9999
        results = [
            _solve(client, boundary_mode="grid", boundary_grid=grid)["result"]
            for grid in (FIGURE, filled)
        ]
        assert results[0] == results[1]

    def test_grid_table_and_heatmap(self, client: TestClient) -> None:
        data = _solve(client, **SQUARE, method="direct")
        rows = _table(data, "Full grid")["rows"]
        assert [row[0] for row in rows] == ["1", "0.75", "0.5", "0.25", "0"]
        assert float(rows[0][2]) == 100
        # Corners show the mean of the two edges.
        assert float(rows[0][1]) == 50
        trace = data["plot"]["traces"][0]
        assert trace["y"] == [0, 0.25, 0.5, 0.75, 1]
        assert trace["z"][4][2] == 100
        assert trace["z"][0][2] == 0
        assert trace["colorbar"]["title"] == {"text": "u"}


class TestStatusAndWarnings:
    def test_iteration_limit(self, client: TestClient) -> None:
        data = _solve(client, **SQUARE, max_iterations=3)
        assert data["status"] == "max_iter"
        assert data["result"]["iterations"] == 3
        assert "iteration limit" in data["warnings"][0]

    def test_time_budget_stops_the_iteration(self) -> None:
        boundary = np.zeros((5, 5))
        boundary[-1, 1:-1] = 100
        problem = Problem(1, 1, 4, 4, boundary, np.zeros((3, 3)))
        run = iterate(
            problem, "gauss_seidel", 1.0,
            average_start=False, tolerance=1e-15, max_iterations=1000,
            deadline=time.monotonic() - 1,
        )
        assert run.out_of_time
        assert not run.converged
        assert run.sweeps == 1

    def test_average_start(self, client: TestClient) -> None:
        # The mean of the 12 boundary values is 25, so u1 = (25 + 0 + 100 + 25)/4.
        data = _solve(client, **SQUARE, initial_guess="average", max_iterations=1)
        assert data["result"]["u1"] == 37.5

    @pytest.mark.parametrize(
        "extra", [{}, {"boundary_mode": "grid", "exact": "x"}], ids=["no exact", "grid mode"]
    )
    def test_study_is_skipped_with_a_warning(
        self, client: TestClient, extra: dict[str, str]
    ) -> None:
        data = _solve(client, step_study=True, **extra)
        assert any("study was skipped" in warning for warning in data["warnings"])
        assert data["errors"]["order_of_convergence"] is None

    def test_smallest_mesh(self, client: TestClient) -> None:
        data = _solve(client, nx=2, ny=2, top="100", method="direct")
        assert data["result"]["u1"] == pytest.approx(25)

    @pytest.mark.parametrize("method", ["gauss_seidel", "direct"])
    def test_large_mesh_reports_the_centre(self, client: TestClient, method: str) -> None:
        # By symmetry (four rotated copies sum to 100) the centre is exactly 25.
        data = _solve(
            client, **{**SQUARE, "nx": 20, "ny": 20}, method=method, max_iterations=5000,
            tolerance=1e-10,
        )
        assert next(iter(data["result"])) == "u_centre"
        assert data["result"]["u_centre"] == pytest.approx(25, abs=1e-6)

    def test_overflowing_boundary_fails_cleanly(self, client: TestClient) -> None:
        data = _solve(client, left="1.5*10^308", right="1.5*10^308", nx=2, ny=2)
        assert data["status"] == "failed"

    def test_user_omega(self, client: TestClient) -> None:
        data = _solve(client, **SQUARE, method="sor", optimal_omega=False, omega=1.0)
        # omega = 1 is Gauss-Seidel.
        assert data["result"]["iterations"] == 25


class TestInvalidInput:
    @pytest.mark.parametrize(
        "bad",
        [
            {"a": 0},
            {"b": -1},
            {"a": 1e12},
            {"nx": 1},
            {"ny": 41},
            {"method": "sor", "optimal_omega": False, "omega": 0},
            {"method": "sor", "optimal_omega": False, "omega": 2},
            {"boundary_mode": "grid", "boundary_grid": [[1, 2], [3, 4]]},
            {"boundary_mode": "grid", "boundary_grid": [[1, 2, 3]] * 42},
            {"left": "x"},
            {"top": "y"},
            {"bottom": "log(x)"},
            {"exact": "x*z"},
            {"top": "__import__('os')"},
            {"top": "factorial(99999999+1)"},
        ],
        ids=str,
    )
    def test_is_rejected(self, client: TestClient, bad: dict[str, Any]) -> None:
        assert client.post("/api/solve/laplace", json=bad).status_code == 400


class TestOutput:
    def test_examples_solve_and_export(self, client: TestClient) -> None:
        examples = client.get("/api/methods/laplace").json()["examples"]
        assert len(examples) == 3
        for example in examples:
            assert _solve(client, **example["inputs"])["status"] == "converged", example["name"]
            for kind in ("pdf", "csv"):
                url = f"/api/export/laplace?format={kind}"
                assert client.post(url, json=example["inputs"]).status_code == 200

    @pytest.mark.parametrize("method", ["direct", "gauss_seidel", "jacobi", "sor"])
    def test_format(self, client: TestClient, method: str) -> None:
        data = _solve(client, **HARMONIC, method=method, step_study=True)
        assert not any(isinstance(value, dict | list) for value in data["result"].values())
        assert "\\" not in json.dumps(data["tables"])
        assert all(step["latex"].count("{") == step["latex"].count("}") for step in data["steps"])

    def test_precision_changes_the_tables(self, client: TestClient) -> None:
        low, high = (_solve(client, **SQUARE, decimal_precision=d)["tables"] for d in (2, 8))
        assert low != high

    def test_working_shows_the_substituted_numbers(self, client: TestClient) -> None:
        steps = {
            step["title"]: step["latex"]
            for step in _solve(client, **SQUARE, decimal_precision=2)["steps"]
        }
        # Right neighbour still 0, left neighbour already 25, top edge 100.
        assert steps["Sweep 1: u2 at (0.5, 0.75)"] == (
            r"u_{2} = \frac{0 + 25.00 + 100.00 + 0}{4} = 31.25"
        )

    @pytest.mark.parametrize("method", ["jacobi", "gauss_seidel", "sor"])
    def test_working_adds_up(self, client: TestClient, method: str) -> None:
        """Evaluate the printed first-sweep arithmetic and compare it with its result."""
        data = _solve(client, **HARMONIC, method=method, decimal_precision=10)
        worked = [step["latex"] for step in data["steps"] if step["title"].startswith("Sweep 1")]
        assert len(worked) == 9
        for latex in worked:
            _, expression, value = latex.split(" = ")
            assert _arithmetic(expression) == pytest.approx(float(value), abs=1e-8)

    def test_direct_equations_hold(self, client: TestClient) -> None:
        data = _solve(client, **SQUARE, method="direct", decimal_precision=2)
        first = next(s for s in data["steps"] if s["title"].startswith("Equation for u1"))
        assert first["latex"] == r"4.00\,u_{1} - u_{2} - u_{4} = 100.00"

    def test_long_history_is_trimmed(self, client: TestClient) -> None:
        table = _table(_solve(client, **SQUARE, method="jacobi"), "Iteration history")
        assert [row[0] for row in table["rows"]] == [*range(1, 21), *range(44, 49)]
        assert "of 48 sweeps" in table["title"]


def _arithmetic(latex: str) -> float:
    """Evaluate the plain arithmetic the solver prints, using the app's own parser."""
    text = latex.replace(r"\left(", "(").replace(r"\right)", ")").replace(r"\times", "*")
    text = text.replace(r"\frac{", "((").replace("}{", ")/(").replace("}", "))")
    return float(parse_expression(text, ()))


class TestCost:
    @pytest.mark.parametrize("method", ["gauss_seidel", "jacobi", "sor"])
    def test_largest_input_is_fast_enough(self, client: TestClient, method: str) -> None:
        start = time.perf_counter()
        data = _solve(
            client, nx=40, ny=40, top="sin(pi*x)", exact="sin(pi*x)*sinh(pi*y)/sinh(pi)",
            method=method, tolerance=1e-15, max_iterations=10_000, step_study=True,
        )
        assert time.perf_counter() - start < 5
        assert data["status"] in {"converged", "max_iter"}

    def test_direct_solver_satisfies_the_equations(self) -> None:
        rng = np.random.default_rng(0)
        boundary = rng.normal(size=(7, 9))
        boundary[1:-1, 1:-1] = 0
        problem = Problem(2.0, 1.0, 8, 6, boundary, rng.normal(size=(5, 7)))
        u = solve_direct(problem)
        h, k = problem.h, problem.k
        laplacian = (u[1:-1, 2:] - 2 * u[1:-1, 1:-1] + u[1:-1, :-2]) / h**2 + (
            u[2:, 1:-1] - 2 * u[1:-1, 1:-1] + u[:-2, 1:-1]
        ) / k**2
        assert np.abs(laplacian - problem.source).max() < 1e-11
