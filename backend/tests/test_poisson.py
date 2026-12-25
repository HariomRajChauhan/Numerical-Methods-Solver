"""Tests for the Poisson equation solver.

The shared five-point engine is covered in ``test_laplace.py``; these tests
concentrate on the source term. Expected values come from hand calculation,
exact solutions or an independent reference script.
"""

from __future__ import annotations

import json
import time
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.core.parser import parse_expression
from app.core.rate_limit import limiter

PLATE: dict[str, Any] = {"f": "-10*(x^2 + y^2 + 10)", "a": 3, "b": 3, "nx": 3, "ny": 3}
SINE: dict[str, Any] = {
    "f": "-2*pi^2*sin(pi*x)*sin(pi*y)", "a": 1, "b": 1, "nx": 4, "ny": 4,
    "exact": "sin(pi*x)*sin(pi*y)", "method": "direct",
}
QUADRATIC: dict[str, Any] = {
    "f": "4", "a": 2, "b": 1, "nx": 4, "ny": 5,
    "left": "y^2", "right": "4+y^2", "bottom": "x^2", "top": "x^2+1",
    "exact": "x^2+y^2",
}
METHODS = ["direct", "gauss_seidel", "jacobi", "sor"]


@pytest.fixture(autouse=True)
def _no_rate_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(limiter, "enabled", False)


def _solve(client: TestClient, **payload: Any) -> dict[str, Any]:
    response = client.post("/api/solve/poisson", json=payload)
    assert response.status_code == 200, response.text
    data: dict[str, Any] = response.json()
    return data


def _nodes(data: dict[str, Any]) -> list[float]:
    result = data["result"]
    return [result[f"u{n}"] for n in range(1, 17) if f"u{n}" in result]


def _table(data: dict[str, Any], start: str) -> dict[str, Any]:
    return next(table for table in data["tables"] if table["title"].startswith(start))


def _arithmetic(latex: str) -> float:
    """Evaluate the plain arithmetic the solver prints, using the app's own parser."""
    text = latex.replace(r"\left(", "(").replace(r"\right)", ")").replace(r"\times", "*")
    text = text.replace(r"\frac{", "((").replace("}{", ")/(").replace("}", "))")
    return float(parse_expression(text, ()))


class TestReferenceValues:
    @pytest.mark.parametrize("method", METHODS)
    def test_square_plate(self, client: TestClient, method: str) -> None:
        data = _solve(client, **PLATE, method=method, tolerance=1e-10)
        assert data["status"] == "converged"
        assert _nodes(data) == pytest.approx([75, 82.5, 67.5, 75], abs=1e-7)

    def test_first_gauss_seidel_sweep(self, client: TestClient) -> None:
        data = _solve(client, **PLATE, max_iterations=1)
        assert data["status"] == "max_iter"
        assert _nodes(data) == pytest.approx([37.5, 54.375, 39.375, 60.9375], abs=1e-10)

    def test_sweep_count(self, client: TestClient) -> None:
        assert _solve(client, **PLATE)["result"]["iterations"] == 15

    @pytest.mark.parametrize(("n", "error"), [(4, "0.0530293"), (8, "0.0129507"), (16, "0.00321896")])
    def test_sine_source_errors(self, client: TestClient, n: int, error: str) -> None:
        data = _solve(client, **{**SINE, "nx": n, "ny": n})
        assert f"{data['result']['max_error']:.6g}" == error

    def test_measured_order(self, client: TestClient) -> None:
        data = _solve(client, **SINE, step_study=True)
        rows = _table(data, "Grid-refinement")["rows"]
        assert [float(row[4]) for row in rows[1:]] == pytest.approx([2.034, 2.008], abs=1e-3)
        assert data["errors"]["order_of_convergence"] == pytest.approx(2.008, abs=1e-3)

    def test_quadratic_is_exact_when_h_differs_from_k(self, client: TestClient) -> None:
        data = _solve(client, **QUADRATIC, method="direct")
        assert data["result"]["h"] != data["result"]["k"]
        assert data["result"]["max_error"] < 1e-12

    @pytest.mark.parametrize("method", ["gauss_seidel", "jacobi", "sor"])
    def test_iterations_agree_when_h_differs_from_k(self, client: TestClient, method: str) -> None:
        data = _solve(client, **QUADRATIC, method=method, tolerance=1e-12, max_iterations=2000)
        assert data["status"] == "converged"
        assert data["result"]["max_error"] < 1e-10

    def test_grid_mode_uses_the_source(self, client: TestClient) -> None:
        # The quadratic again, tabulated with the first row at y = b.
        table = [[(i / 2) ** 2 + (j / 5) ** 2 for i in range(5)] for j in range(5, -1, -1)]
        data = _solve(
            client, f="4", a=2, b=1, boundary_mode="grid", boundary_grid=table, method="direct",
            exact="x^2+y^2",
        )
        assert data["result"]["max_error"] < 1e-12

    def test_zero_source_is_laplace(self, client: TestClient) -> None:
        shared = {"a": 1, "b": 1, "nx": 4, "ny": 4, "top": "100"}
        laplace = client.post("/api/solve/laplace", json=shared).json()
        assert _solve(client, **shared, f="0")["result"] == laplace["result"]


class TestStatusAndInvalidInput:
    def test_iteration_limit(self, client: TestClient) -> None:
        data = _solve(client, **PLATE, max_iterations=2)
        assert data["status"] == "max_iter"
        assert data["warnings"]

    @pytest.mark.parametrize("method", METHODS)
    @pytest.mark.parametrize("size", ["10^305", "1.7*10^308"])
    def test_huge_source_fails_cleanly(self, client: TestClient, method: str, size: str) -> None:
        assert _solve(client, f=size, method=method)["status"] == "failed"

    @pytest.mark.parametrize(
        "bad",
        [
            {"f": "t"},
            {"f": "log(x-1)"},
            {"f": "__import__('os')"},
            {"a": 0},
            {"b": 0},
            {"method": "sor", "optimal_omega": False, "omega": 0},
            {"method": "sor", "optimal_omega": False, "omega": 2},
            {"boundary_mode": "grid", "boundary_grid": [[1, 2], [3, 4]]},
            {"left": "x"},
            {"bottom": "log(x)"},
        ],
        ids=str,
    )
    def test_is_rejected(self, client: TestClient, bad: dict[str, Any]) -> None:
        assert client.post("/api/solve/poisson", json=bad).status_code == 400

    def test_source_may_be_undefined_on_the_boundary(self, client: TestClient) -> None:
        # The scheme never evaluates f at x = 0.
        assert _solve(client, f="log(x)")["status"] == "converged"


class TestOutput:
    def test_examples_solve_and_export(self, client: TestClient) -> None:
        examples = client.get("/api/methods/poisson").json()["examples"]
        assert len(examples) == 2
        for example in examples:
            assert _solve(client, **example["inputs"])["status"] == "converged", example["name"]
            for kind in ("pdf", "csv"):
                url = f"/api/export/poisson?format={kind}"
                assert client.post(url, json=example["inputs"]).status_code == 200

    @pytest.mark.parametrize("method", METHODS)
    def test_format(self, client: TestClient, method: str) -> None:
        data = _solve(client, **QUADRATIC, method=method, step_study=True)
        assert not any(isinstance(value, dict | list) for value in data["result"].values())
        assert "\\" not in json.dumps(data["tables"])

    def test_precision_changes_the_tables(self, client: TestClient) -> None:
        low, high = (_solve(client, **PLATE, decimal_precision=d)["tables"] for d in (2, 8))
        assert low != high

    def test_sign_convention_is_stated(self, client: TestClient) -> None:
        schema = client.get("/api/methods/poisson").json()["input_schema"]
        assert "u_xx + u_yy = f" in schema[0]["label"]

    def test_working_shows_the_source(self, client: TestClient) -> None:
        # u1 is at (1, 2): h^2 f = -10 (1 + 4 + 10) = -150.
        steps = {s["title"]: s["latex"] for s in _solve(client, **PLATE, decimal_precision=2)["steps"]}
        assert steps["Sweep 1: u1 at (1, 2)"] == (
            r"u_{1} = \frac{0 + 0 + 0 + 0 - \left(-150.00\right)}{4} = 37.50"
        )

    @pytest.mark.parametrize("method", ["jacobi", "gauss_seidel", "sor"])
    @pytest.mark.parametrize("problem", [PLATE, QUADRATIC], ids=["h = k", "h != k"])
    def test_working_adds_up(
        self, client: TestClient, method: str, problem: dict[str, Any]
    ) -> None:
        data = _solve(client, **problem, method=method, decimal_precision=10)
        worked = [step["latex"] for step in data["steps"] if step["title"].startswith("Sweep 1")]
        assert worked
        for latex in worked:
            _, expression, value = latex.split(" = ")
            assert _arithmetic(expression) == pytest.approx(float(value), abs=1e-7)

    def test_direct_equation_includes_the_source(self, client: TestClient) -> None:
        data = _solve(client, **PLATE, method="direct", decimal_precision=2)
        first = next(s for s in data["steps"] if s["title"].startswith("Equation for u1"))
        assert first["latex"] == r"4.00\,u_{1} - u_{2} - u_{3} = 150.00"

    @pytest.mark.parametrize("method", ["gauss_seidel", "jacobi", "sor"])
    def test_largest_input_is_fast_enough(self, client: TestClient, method: str) -> None:
        start = time.perf_counter()
        _solve(
            client, **{**SINE, "nx": 40, "ny": 40, "method": method}, tolerance=1e-15,
            max_iterations=10_000, step_study=True,
        )
        assert time.perf_counter() - start < 5
