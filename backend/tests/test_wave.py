"""Tests for the explicit wave-equation solver.

The shared time-marching code is covered in ``test_heat_bendre_schmidt.py``.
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

STRING: dict[str, Any] = {
    "c": 2, "length": 4, "nx": 4, "step_mode": "k", "k": 0.5, "steps": 8, "initial": "x*(4-x)",
}
SINE: dict[str, Any] = {
    "c": 1, "length": 1, "nx": 10, "step_mode": "lambda", "courant": 0.8, "steps": 10,
    "initial": "sin(pi*x)",
}
STRUCK: dict[str, Any] = {
    **SINE, "courant": 0.5, "initial": "0", "velocity": "pi*sin(pi*x)",
    "exact": "sin(pi*x)*sin(pi*t)",
}
UNSTABLE: dict[str, Any] = {**SINE, "initial": "Min(x, 1-x)", "courant": 1.2}


@pytest.fixture(autouse=True)
def _no_rate_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(limiter, "enabled", False)


def _solve(client: TestClient, **payload: Any) -> dict[str, Any]:
    response = client.post("/api/solve/wave", json=payload)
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
    def test_string_by_hand(self, client: TestClient) -> None:
        data = _solve(client, **STRING)
        assert data["status"] == "converged"
        assert _levels(data) == [
            [0, 3, 4, 3, 0],
            [0, 2, 3, 2, 0],
            [0, 0, 0, 0, 0],
            [0, -2, -3, -2, 0],
            [0, -3, -4, -3, 0],
            [0, -2, -3, -2, 0],
            [0, 0, 0, 0, 0],
            [0, 2, 3, 2, 0],
            [0, 3, 4, 3, 0],
        ]
        assert next(iter(data["result"])) == "u_mid_final"
        assert data["result"]["lambda"] == 1
        assert data["result"]["stable"] is True

    @pytest.mark.parametrize("courant", [0.3, 0.5, 0.8, 1])
    @pytest.mark.parametrize("nx", [4, 10])
    def test_closed_form_of_the_scheme(
        self, client: TestClient, courant: float, nx: int
    ) -> None:
        theta = 2 * math.asin(courant * math.sin(math.pi / (2 * nx)))
        data = _solve(client, **{**SINE, "courant": courant, "nx": nx})
        assert data["result"]["u_mid_final"] == pytest.approx(math.cos(10 * theta), abs=1e-12)

    def test_value_after_ten_steps(self, client: TestClient) -> None:
        data = _solve(client, **SINE, exact="sin(pi*x)*cos(pi*t)", decimal_precision=10)
        assert data["result"]["u_mid_final"] == pytest.approx(-0.8068114299, abs=1e-10)
        middle = _table(data, "Comparison")["rows"][5]
        assert float(middle[2]) == pytest.approx(-0.8090169944, abs=1e-10)

    def test_measured_order_with_initial_velocity(self, client: TestClient) -> None:
        # lambda = 0.5 and h = 0.1 give k = 0.05, so 10 steps reach t = 0.5.
        data = _solve(client, **STRUCK, step_study=True, decimal_precision=9)
        rows = _table(data, "Step-refinement")["rows"]
        assert [row[:2] for row in rows] == [[10, 10], [20, 20], [40, 40]]
        assert [float(row[5]) for row in rows] == pytest.approx(
            [0.00719810, 0.00179925, 0.000449793], abs=5e-9
        )
        assert [float(row[6]) for row in rows[1:]] == pytest.approx([2, 2], abs=1e-3)
        assert data["errors"]["order_of_convergence"] == pytest.approx(2, abs=1e-3)

    def test_exact_at_the_nodes_for_unit_courant_number(self, client: TestClient) -> None:
        # t = 0.5: the true profile is zero, so only round-off remains.
        data = _solve(
            client, **{**SINE, "courant": 1, "steps": 5}, exact="sin(pi*x)*cos(pi*t)",
            step_study=True,
        )
        assert data["result"]["max_error_final"] < 1e-14
        assert {row[6] for row in _table(data, "Step-refinement")["rows"]} == {"round-off"}

    def test_quadratic_motion_with_moving_ends(self, client: TestClient) -> None:
        # u = x^2 + c^2 t^2 + 3t has no truncation error, so every term of the scheme is tested.
        data = _solve(
            client, c=2, length=3, nx=6, step_mode="lambda", courant=0.7, steps=20,
            initial="x^2", velocity="3", left="4*t^2+3*t", right="9+4*t^2+3*t",
            exact="x^2+4*t^2+3*t",
        )
        assert data["result"]["max_error_final"] < 1e-11
        assert data["warnings"] == []


class TestStability:
    def test_one_in_floating_point_is_stable(self, client: TestClient) -> None:
        # c k / h is 1 on paper but exceeds it by rounding.
        data = _solve(
            client, c=1, length=1.4, nx=5, step_mode="k", k=0.28, initial="0", velocity="1"
        )
        assert 1 < data["result"]["lambda"] < 1 + 1e-12
        assert data["result"]["stable"] is True
        assert data["warnings"] == []

    @pytest.mark.parametrize(
        ("steps", "largest", "status"), [(5, 2.415, "converged"), (10, 837.9, "diverged")]
    )
    def test_growth(self, client: TestClient, steps: int, largest: float, status: str) -> None:
        data = _solve(client, **{**UNSTABLE, "steps": steps})
        assert data["result"]["max_abs_final"] == pytest.approx(largest, rel=1e-3)
        assert data["status"] == status
        assert data["result"]["stable"] is False
        # The largest stable step is h / c = 0.1.
        assert "h/c = 0.1." in data["warnings"][0]

    def test_stops_at_the_blow_up_limit(self, client: TestClient) -> None:
        data = _solve(client, **{**UNSTABLE, "steps": 500})
        assert data["status"] == "diverged"
        assert data["result"]["steps"] < 500
        assert any("stopped at level" in warning for warning in data["warnings"])

    def test_string_at_rest_stays_at_rest(self, client: TestClient) -> None:
        data = _solve(client, **{**UNSTABLE, "initial": "0"})
        assert data["status"] == "converged"
        assert data["result"]["max_abs_final"] == 0

    @pytest.mark.parametrize(("courant", "noted"), [(1, True), (0.8, False)])
    def test_exactness_is_noted(self, client: TestClient, courant: float, noted: bool) -> None:
        notes = [step["note"] for step in _solve(client, **{**SINE, "courant": courant})["steps"]]
        assert any("exact at the nodes" in note for note in notes) is noted


class TestInvalidInput:
    @pytest.mark.parametrize(
        "bad",
        [
            {"c": 0},
            {"c": -2},
            {"length": 0},
            {"k": 0},
            {"step_mode": "lambda", "courant": 0},
            {"nx": 1},
            {"steps": 501},
            {"initial": "log(x)"},
            {"initial": "t"},
            {"velocity": "t"},
            {"velocity": "10^12"},
            {"left": "x"},
            {"exact": "x*y"},
            {"velocity": "__import__('os')"},
        ],
        ids=str,
    )
    def test_is_rejected(self, client: TestClient, bad: dict[str, Any]) -> None:
        assert client.post("/api/solve/wave", json=bad).status_code == 400


class TestOutput:
    def test_examples_solve_and_export(self, client: TestClient) -> None:
        examples = client.get("/api/methods/wave").json()["examples"]
        statuses = [_solve(client, **example["inputs"])["status"] for example in examples]
        assert statuses == ["converged", "converged", "converged", "diverged"]
        for example in examples:
            for kind in ("pdf", "csv"):
                url = f"/api/export/wave?format={kind}"
                assert client.post(url, json=example["inputs"]).status_code == 200

    def test_format(self, client: TestClient) -> None:
        data = _solve(client, **STRUCK, step_study=True)
        assert not any(isinstance(value, dict | list) for value in data["result"].values())
        assert "\\" not in json.dumps(data["tables"])

    def test_precision_changes_the_tables(self, client: TestClient) -> None:
        low, high = (_solve(client, **SINE, decimal_precision=d)["tables"] for d in (2, 8))
        assert low != high

    @pytest.mark.parametrize(
        "problem", [STRING, SINE, STRUCK, UNSTABLE], ids=["string", "sine", "struck", "unstable"]
    )
    def test_working_adds_up(self, client: TestClient, problem: dict[str, Any]) -> None:
        data = _solve(client, **problem, decimal_precision=10)
        for level in (1, 2):
            start = f"Level {level}: x"
            worked = [s["latex"] for s in data["steps"] if s["title"].startswith(start)]
            assert len(worked) == problem["nx"] - 1
            for latex in worked:
                _, expression, value = latex.split(" = ")
                assert _arithmetic(expression) == pytest.approx(float(value), abs=1e-8)

    def test_single_step(self, client: TestClient) -> None:
        data = _solve(client, **{**STRING, "steps": 1})
        assert _levels(data)[-1] == [0, 2, 3, 2, 0]
        assert not any("later levels" in step["title"] for step in data["steps"])

    def test_largest_input_is_fast_enough(self, client: TestClient) -> None:
        start = time.perf_counter()
        _solve(client, **{**STRUCK, "nx": 50, "steps": 500}, step_study=True)
        assert time.perf_counter() - start < 5
