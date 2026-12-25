"""Tests for the implicit Crank-Nicolson heat-equation solver.

The shared time-marching code is covered in ``test_heat_bendre_schmidt.py``.
Expected values come from hand calculation, the closed form of the scheme or
an independent reference script.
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
from app.solvers.ch3_interpolation._spline import thomas
from app.solvers.ch6_pde.heat_crank_nicolson import solve_compiled

METHOD = "heat_crank_nicolson"
ROD: dict[str, Any] = {
    "alpha": 0.5, "length": 4, "nx": 4, "step_mode": "k", "k": 1, "steps": 3,
    "initial": "x*(4-x)",
}
SINE: dict[str, Any] = {
    "alpha": 1, "length": 1, "nx": 10, "step_mode": "r", "r": 0.4, "steps": 10,
    "initial": "sin(pi*x)",
}
HEATED: dict[str, Any] = {**ROD, "left": "10*t", "right": "-5"}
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
    def test_rod(self, client: TestClient) -> None:
        data = _solve(client, **ROD)
        assert data["status"] == "converged"
        expected = [
            [0, 3, 4, 3, 0],
            [0, 2.176471, 3.058824, 2.176471, 0],
            [0, 1.615917, 2.283737, 1.615917, 0],
            [0, 1.202727, 1.700794, 1.202727, 0],
        ]
        for level, values in zip(_levels(data), expected, strict=True):
            assert level == pytest.approx(values, abs=1e-6)

    def test_first_step_by_hand(self, client: TestClient) -> None:
        # 1.5 u1 - u2/4 = 2.5 and 1.5 u2 - u1/2 = 3.5 give u1 = 37/17, u2 = 52/17.
        data = _solve(client, **{**ROD, "steps": 1})
        assert data["result"]["u_mid_final"] == pytest.approx(52 / 17, abs=1e-13)

    def test_rod_with_r_equal_to_one(self, client: TestClient) -> None:
        data = _solve(client, **{**ROD, "k": 2, "steps": 2})
        assert data["result"]["r"] == 1
        assert _levels(data)[1] == pytest.approx([0, 1.571429, 2.285714, 1.571429, 0], abs=1e-6)
        assert _levels(data)[2] == pytest.approx([0, 0.877551, 1.22449, 0.877551, 0], abs=1e-6)

    @pytest.mark.parametrize("r", [0.1, 0.4, 1, 5])
    @pytest.mark.parametrize("nx", [4, 10])
    def test_closed_form_of_the_scheme(self, client: TestClient, r: float, nx: int) -> None:
        s = math.sin(math.pi / (2 * nx)) ** 2
        growth = (1 - 2 * r * s) / (1 + 2 * r * s)
        data = _solve(client, **{**SINE, "r": r, "nx": nx})
        assert data["result"]["u_mid_final"] == pytest.approx(growth**10, abs=1e-12)

    def test_value_after_ten_steps(self, client: TestClient) -> None:
        value = _solve(client, **SINE)["result"]["u_mid_final"]
        assert value == pytest.approx(0.6759758661, abs=1e-10)

    def test_measured_order(self, client: TestClient) -> None:
        # r = 1 and h = 0.1 give k = 0.01, so 10 steps reach t = 0.1.
        data = _solve(
            client, **{**SINE, "r": 1}, exact=EXACT, step_study=True, decimal_precision=9
        )
        rows = _table(data, "Step-refinement")["rows"]
        assert [row[:2] for row in rows] == [[10, 10], [20, 20], [40, 40]]
        assert [float(row[4]) for row in rows] == [1, 2, 4]
        assert [float(row[5]) for row in rows] == pytest.approx(
            [0.00273374, 0.000682141, 0.000170454], abs=5e-9
        )
        assert [float(row[6]) for row in rows[1:]] == pytest.approx([2.003, 2.001], abs=1e-3)
        assert data["errors"]["order_of_convergence"] == pytest.approx(2.001, abs=1e-3)


class TestStability:
    @pytest.mark.parametrize(("steps", "largest"), [(1, 0.2396), (20, 0.000272)])
    def test_large_r_decays(self, client: TestClient, steps: int, largest: float) -> None:
        data = _solve(client, **{**SINE, "initial": "Min(x, 1-x)", "r": 5, "steps": steps})
        assert data["result"]["max_abs_final"] == pytest.approx(largest, rel=2e-3)
        assert data["status"] == "converged"
        assert data["result"]["stable"] is True
        assert "may oscillate" in data["warnings"][0]

    def test_extreme_r_stays_bounded(self, client: TestClient) -> None:
        data = _solve(client, **{**SINE, "r": 1e6, "steps": 500})
        assert data["status"] == "converged"
        assert data["result"]["max_abs_final"] <= 1

    def test_no_warning_up_to_one(self, client: TestClient) -> None:
        assert _solve(client, **{**SINE, "r": 1})["warnings"] == []


class TestConditions:
    def test_time_dependent_ends_are_used_at_the_new_level(self, client: TestClient) -> None:
        # The scheme is exact for u = x^2 + 2 alpha t.
        data = _solve(
            client, alpha=0.5, length=2, nx=5, step_mode="r", r=3, steps=20,
            initial="x^2", left="t", right="4+t", exact="x^2+t", step_study=True,
        )
        assert data["result"]["max_error_final"] < 1e-12
        assert {row[6] for row in _table(data, "Step-refinement")["rows"]} == {"round-off"}

    def test_single_unknown(self, client: TestClient) -> None:
        # (1 + r) u = (1 - r) u0 + r with both ends at 1, u0 = 4 and r = 1/8.
        data = _solve(
            client, **{**ROD, "nx": 2, "steps": 1, "left": "1", "right": "1"}
        )
        assert data["result"]["u_mid_final"] == pytest.approx((7 / 8 * 4 + 1 / 8) / (9 / 8))

    @pytest.mark.parametrize(
        "bad",
        [
            {"alpha": 0},
            {"length": 0},
            {"k": 0},
            {"step_mode": "r", "r": 0},
            {"nx": 51},
            {"steps": 501},
            {"initial": "log(x)"},
            {"initial": "t"},
            {"right": "x"},
            {"exact": "x*y"},
        ],
        ids=str,
    )
    def test_invalid_input_is_rejected(self, client: TestClient, bad: dict[str, Any]) -> None:
        assert client.post(f"/api/solve/{METHOD}", json=bad).status_code == 400


class TestOutput:
    def test_examples_solve_and_export(self, client: TestClient) -> None:
        examples = client.get(f"/api/methods/{METHOD}").json()["examples"]
        assert len(examples) == 2
        for example in examples:
            assert _solve(client, **example["inputs"])["status"] == "converged"
            for kind in ("pdf", "csv"):
                url = f"/api/export/{METHOD}?format={kind}"
                assert client.post(url, json=example["inputs"]).status_code == 200

    def test_format(self, client: TestClient) -> None:
        data = _solve(client, **SINE, exact=EXACT, step_study=True)
        assert not any(isinstance(value, dict | list) for value in data["result"].values())
        assert "\\" not in json.dumps(data["tables"])

    def test_precision_changes_the_tables(self, client: TestClient) -> None:
        low, high = (_solve(client, **SINE, decimal_precision=d)["tables"] for d in (2, 8))
        assert low != high

    @pytest.mark.parametrize("problem", [ROD, SINE, HEATED], ids=["rod", "sine", "heated ends"])
    def test_working_adds_up(self, client: TestClient, problem: dict[str, Any]) -> None:
        data = _solve(client, **problem, decimal_precision=10)
        worked = [s["latex"] for s in data["steps"] if s["title"].startswith("Right-hand side")]
        assert len(worked) == problem["nx"] - 1
        table = _table(data, "Thomas")["rows"]
        for latex, row in zip(worked, table, strict=True):
            _, expression, value = latex.split(" = ")
            assert _arithmetic(expression) == pytest.approx(float(value), abs=1e-8)
            assert float(row[4]) == pytest.approx(float(value), abs=1e-8)

    def test_thomas_table_satisfies_the_system(self, client: TestClient) -> None:
        data = _solve(client, **HEATED, decimal_precision=12)
        rows = [[float(v) for v in row[1:]] for row in _table(data, "Thomas")["rows"]]
        u = [0.0, *(row[6] for row in rows), 0.0]
        for i, (a, b, c, d, *_) in enumerate(rows, start=1):
            assert a * u[i - 1] + b * u[i] + c * u[i + 1] == pytest.approx(d, abs=1e-10)

    @pytest.mark.parametrize("size", [1, 2, 99])
    def test_compiled_solver_agrees_with_thomas(self, size: int) -> None:
        lower, upper = np.full(size, -0.7), np.full(size, -0.7)
        lower[0] = upper[-1] = 0
        rhs = np.random.default_rng(1).normal(size=size)
        system = (lower, np.full(size, 2.4), upper, rhs)
        assert solve_compiled(*system) == pytest.approx(thomas(*system)[0], abs=1e-13)

    def test_matrix_is_shown_for_small_systems_only(self, client: TestClient) -> None:
        for nx, shown in ((7, True), (8, False)):
            titles = [step["title"] for step in _solve(client, **{**ROD, "nx": nx})["steps"]]
            assert ("Tridiagonal system for level 1" in titles) is shown

    def test_largest_input_is_fast_enough(self, client: TestClient) -> None:
        start = time.perf_counter()
        data = _solve(client, **{**SINE, "nx": 50, "steps": 500}, exact=EXACT, step_study=True)
        assert time.perf_counter() - start < 5
        assert data["errors"]["order_of_convergence"] == pytest.approx(2, abs=0.05)
