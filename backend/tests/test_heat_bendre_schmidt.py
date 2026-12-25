"""Tests for the explicit Bender-Schmidt heat-equation solver.

Also covers the shared time-marching code (tables, conditions, step study).
Expected values come from hand calculation, the closed form of the scheme or
an independent reference script.
"""

from __future__ import annotations

import json
import math
import time
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.core.parser import parse_expression
from app.core.rate_limit import limiter

METHOD = "heat_bendre_schmidt"
ROD: dict[str, Any] = {
    "alpha": 0.5, "length": 4, "nx": 4, "step_mode": "k", "k": 1, "steps": 5,
    "initial": "x*(4-x)",
}
SINE: dict[str, Any] = {
    "alpha": 1, "length": 1, "nx": 10, "step_mode": "r", "r": 0.4, "steps": 10,
    "initial": "sin(pi*x)",
}
TRIANGLE: dict[str, Any] = {**SINE, "initial": "Min(x, 1-x)", "r": 0.6}
EXACT = "exp(-pi^2*t)*sin(pi*x)"


@pytest.fixture(autouse=True)
def _no_rate_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(limiter, "enabled", False)


def _solve(client: TestClient, **payload: Any) -> dict[str, Any]:
    response = client.post(f"/api/solve/{METHOD}", json=payload)
    assert response.status_code == 200, response.text
    data: dict[str, Any] = response.json()
    return data


def _table(data: dict[str, Any], start: str) -> dict[str, Any]:
    return next(table for table in data["tables"] if table["title"].startswith(start))


def _levels(data: dict[str, Any]) -> list[list[float]]:
    return [[float(v) for v in row[2:]] for row in _table(data, "Solution")["rows"]]


def _arithmetic(latex: str) -> float:
    """Evaluate the plain arithmetic the solver prints, using the app's own parser."""
    text = latex.replace(r"\left(", "(").replace(r"\right)", ")").replace(r"\times", "*")
    return float(parse_expression(text, ()))


class TestReferenceValues:
    def test_rod_by_hand(self, client: TestClient) -> None:
        data = _solve(client, **ROD)
        assert data["status"] == "converged"
        assert _levels(data) == [
            [0, 3, 4, 3, 0],
            [0, 2, 3, 2, 0],
            [0, 1.5, 2, 1.5, 0],
            [0, 1, 1.5, 1, 0],
            [0, 0.75, 1, 0.75, 0],
            [0, 0.5, 0.75, 0.5, 0],
        ]
        assert next(iter(data["result"])) == "u_mid_final"
        assert data["result"]["u_mid_final"] == 0.75
        assert data["result"]["stable"] is True

    @pytest.mark.parametrize("r", [0.1, 0.25, 0.4, 0.5])
    @pytest.mark.parametrize("nx", [4, 10])
    def test_closed_form_of_the_scheme(self, client: TestClient, r: float, nx: int) -> None:
        growth = 1 - 4 * r * math.sin(math.pi / (2 * nx)) ** 2
        data = _solve(client, **{**SINE, "r": r, "nx": nx})
        assert data["result"]["u_mid_final"] == pytest.approx(growth**10, abs=1e-12)

    def test_value_after_ten_steps(self, client: TestClient) -> None:
        data = _solve(client, **SINE, exact=EXACT)
        assert data["result"]["u_mid_final"] == pytest.approx(0.6707092689, abs=1e-10)
        middle = _table(_solve(client, **SINE, exact=EXACT, decimal_precision=10), "Comparison")
        assert float(middle["rows"][5][2]) == pytest.approx(0.6738254512, abs=1e-10)

    def test_measured_order(self, client: TestClient) -> None:
        # r = 0.4 and h = 0.1 give k = 0.004, so 25 steps reach t = 0.1.
        data = _solve(
            client, **{**SINE, "steps": 25}, exact=EXACT, step_study=True, decimal_precision=9
        )
        rows = _table(data, "Step-refinement")["rows"]
        assert [row[:2] for row in rows] == [[10, 25], [20, 100], [40, 400]]
        assert [float(row[5]) for row in rows] == pytest.approx(
            [0.00429414, 0.00106251, 0.000264950], abs=5e-9
        )
        assert [float(row[6]) for row in rows[1:]] == pytest.approx([2.015, 2.004], abs=1e-3)
        assert data["errors"]["order_of_convergence"] == pytest.approx(2.004, abs=1e-3)
        assert data["errors"]["absolute"] == pytest.approx(0.00429414, abs=5e-9)


class TestStability:
    def test_half_in_floating_point_is_stable(self, client: TestClient) -> None:
        # alpha k / h^2 with h = 0.1 is 0.5 only up to rounding.
        data = _solve(client, **{**SINE, "step_mode": "k", "k": 0.005})
        assert data["result"]["r"] != 0.5
        assert data["result"]["stable"] is True
        assert data["warnings"] == []

    @pytest.mark.parametrize(("steps", "largest"), [(10, 0.4210), (20, 3.763), (60, 4.59e5)])
    def test_growth(self, client: TestClient, steps: int, largest: float) -> None:
        data = _solve(client, **{**TRIANGLE, "steps": steps})
        assert data["result"]["max_abs_final"] == pytest.approx(largest, rel=1e-3)
        assert data["result"]["stable"] is False
        # The largest stable step is h^2 / (2 alpha) = 0.005.
        assert "= 0.005." in data["warnings"][0]
        assert data["status"] == ("converged" if steps == 10 else "diverged")

    def test_stops_at_the_blow_up_limit(self, client: TestClient) -> None:
        data = _solve(client, **{**TRIANGLE, "r": 5, "steps": 500})
        assert data["status"] == "diverged"
        assert data["result"]["steps"] < 500
        assert any("stopped at level" in warning for warning in data["warnings"])

    def test_study_is_skipped_when_unstable(self, client: TestClient) -> None:
        data = _solve(client, **TRIANGLE, exact=EXACT, step_study=True)
        assert any("study was skipped" in warning for warning in data["warnings"])
        assert data["errors"]["order_of_convergence"] is None


class TestConditions:
    def test_time_dependent_ends(self, client: TestClient) -> None:
        # u = x^2 + 2 alpha t satisfies the equation, and the scheme exactly.
        data = _solve(
            client, alpha=0.5, length=2, nx=5, step_mode="r", r=0.3, steps=20,
            initial="x^2", left="t", right="4+t", exact="x^2+t",
        )
        assert data["result"]["max_error_final"] < 1e-12
        assert data["warnings"] == []

    def test_round_off_is_not_an_order(self, client: TestClient) -> None:
        data = _solve(
            client, alpha=0.5, length=2, nx=5, step_mode="r", r=0.3, steps=20,
            initial="x^2", left="t", right="4+t", exact="x^2+t", step_study=True,
        )
        assert {row[6] for row in _table(data, "Step-refinement")["rows"]} == {"round-off"}

    def test_initial_values_win_at_time_zero(self, client: TestClient) -> None:
        data = _solve(client, **{**ROD, "left": "100", "steps": 2})
        assert _levels(data) == [[0, 3, 4, 3, 0], [100, 2, 3, 2, 0], [100, 51.5, 2, 1.5, 0]]
        assert len(data["warnings"]) == 1
        assert "At x = 0, t = 0" in data["warnings"][0]

    def test_boundary_undefined_at_time_zero_is_allowed(self, client: TestClient) -> None:
        # The boundary function is only needed for t > 0.
        data = _solve(client, **ROD, left="log(t)")
        assert [level[0] for level in _levels(data)] == pytest.approx(
            [0, *(math.log(t) for t in range(1, 6))], abs=1e-6
        )

    def test_study_needs_an_exact_solution(self, client: TestClient) -> None:
        data = _solve(client, **ROD, step_study=True)
        assert any("needs an exact solution" in warning for warning in data["warnings"])

    @pytest.mark.parametrize(
        "bad",
        [
            {"alpha": 0},
            {"alpha": -1},
            {"length": 0},
            {"k": 0},
            {"step_mode": "r", "r": 0},
            {"step_mode": "r", "r": 1e9},
            {"k": 1e40},
            {"nx": 1},
            {"nx": 51},
            {"steps": 0},
            {"steps": 501},
            {"initial": "log(x)"},
            {"initial": "t"},
            {"left": "x"},
            {"left": "1/(t-1)"},
            {"exact": "x*y"},
            {"initial": "10^10"},
            {"initial": "__import__('os')"},
        ],
        ids=str,
    )
    def test_invalid_input_is_rejected(self, client: TestClient, bad: dict[str, Any]) -> None:
        assert client.post(f"/api/solve/{METHOD}", json=bad).status_code == 400


class TestOutput:
    def test_examples_solve_and_export(self, client: TestClient) -> None:
        examples = client.get(f"/api/methods/{METHOD}").json()["examples"]
        statuses = [_solve(client, **example["inputs"])["status"] for example in examples]
        assert statuses == ["converged", "converged", "diverged"]
        for example in examples:
            for kind in ("pdf", "csv"):
                url = f"/api/export/{METHOD}?format={kind}"
                assert client.post(url, json=example["inputs"]).status_code == 200

    def test_format(self, client: TestClient) -> None:
        data = _solve(client, **SINE, exact=EXACT, step_study=True)
        assert not any(isinstance(value, dict | list) for value in data["result"].values())
        assert "\\" not in json.dumps(data["tables"])
        # sin(pi) = 1.2e-16 is shown as zero.
        assert "e-1" not in json.dumps(_table(data, "Solution"))

    def test_precision_changes_the_tables(self, client: TestClient) -> None:
        low, high = (_solve(client, **SINE, decimal_precision=d)["tables"] for d in (2, 8))
        assert low != high

    def test_long_tables_are_thinned(self, client: TestClient) -> None:
        table = _table(_solve(client, **{**SINE, "nx": 50, "steps": 100}), "Solution")
        assert len(table["rows"]) == 25
        assert [table["rows"][0][0], table["rows"][-1][0]] == [0, 100]
        assert len(table["columns"]) == 2 + 13
        assert [table["columns"][2], table["columns"][-1]] == ["x = 0", "x = 1"]
        assert "25 of 101 time levels, 13 of 51 nodes" in table["title"]

    def test_plot(self, client: TestClient) -> None:
        plot = _solve(client, **{**SINE, "steps": 100}, exact=EXACT)["plot"]
        names = [trace["name"] for trace in plot["traces"]]
        assert len(names) == 7
        assert names[0] == "t = 0"
        assert names[-1] == "Exact, t = 0.4"
        assert plot["traces"][-1]["line"] == {"dash": "dash"}

    @pytest.mark.parametrize("problem", [ROD, SINE, TRIANGLE], ids=["rod", "sine", "unstable"])
    def test_working_adds_up(self, client: TestClient, problem: dict[str, Any]) -> None:
        data = _solve(client, **problem, decimal_precision=10)
        worked = [s["latex"] for s in data["steps"] if s["title"].startswith("Level 1: x")]
        assert len(worked) == problem["nx"] - 1
        for latex in worked:
            _, expression, value = latex.split(" = ")
            assert _arithmetic(expression) == pytest.approx(float(value), abs=1e-8)

    def test_largest_input_is_fast_enough(self, client: TestClient) -> None:
        start = time.perf_counter()
        data = _solve(
            client, **{**SINE, "nx": 50, "steps": 500, "r": 0.5}, exact=EXACT, step_study=True
        )
        assert time.perf_counter() - start < 5
        assert data["errors"]["order_of_convergence"] == pytest.approx(2, abs=0.05)
