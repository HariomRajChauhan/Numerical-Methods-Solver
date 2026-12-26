"""Regression tests for the backend audit.

Every test reproduces a problem that was found by comparing the solvers with
theory, NumPy and SciPy. Expected values are exact results or textbook
formulas, never values copied from solver output.
"""

from __future__ import annotations

import json
import math
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.core.rate_limit import limiter

INTEGRATION_METHODS = [
    "trapezoidal", "simpson_13", "simpson_38", "boole", "weddle",
    "newton_cotes", "romberg", "gauss_legendre",
]  # fmt: skip


@pytest.fixture(autouse=True)
def _no_rate_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(limiter, "enabled", False)


def _solve(client: TestClient, method: str, **payload: Any) -> dict[str, Any]:
    response = client.post(f"/api/solve/{method}", json=payload)
    assert response.status_code == 200, response.text
    data: dict[str, Any] = response.json()
    return data


def _rejected(client: TestClient, method: str, **payload: Any) -> str:
    response = client.post(f"/api/solve/{method}", json=payload)
    assert response.status_code == 400, response.text
    detail: str = response.json()["detail"]
    return detail


def _text(data: dict[str, Any]) -> str:
    return " ".join(data["warnings"])


class TestErrorBounds:
    @pytest.mark.parametrize(
        ("method", "n", "coefficient", "order"),
        [
            ("trapezoidal", 12, 1 / 12, 2),
            ("simpson_13", 12, 1 / 180, 4),
            ("simpson_38", 12, 1 / 80, 4),
            ("boole", 12, 2 / 945, 6),
            ("weddle", 12, 1 / 840, 6),
        ],
    )
    def test_bound_matches_theory(
        self, client: TestClient, method: str, n: int, coefficient: float, order: int
    ) -> None:
        # Every derivative of exp(x) has the maximum e on [0, 1].
        result = _solve(client, method, function="exp(x)", a=0, b=1, n=n)["result"]
        assert result["error_bound"] == pytest.approx(coefficient * (1 / n) ** order * math.e)
        assert abs(result["value"] - (math.e - 1)) <= result["error_bound"]

    @pytest.mark.parametrize(("points", "divisor"), [("1", 24), ("2", 4320), ("3", 2016000)])
    def test_gauss_bound(self, client: TestClient, points: str, divisor: int) -> None:
        data = _solve(client, "gauss_legendre", function="exp(x)", a=0, b=1, points=points)
        assert data["result"]["error_bound"] == pytest.approx(math.e / divisor)

    @pytest.mark.parametrize("method", ["boole", "weddle"])
    def test_bound_is_zero_when_the_rule_is_exact(self, client: TestClient, method: str) -> None:
        data = _solve(client, method, function="x^4", a=0, b=1, n=12)
        assert data["result"]["error_bound"] == 0

    def test_no_bound_at_a_corner(self, client: TestClient) -> None:
        data = _solve(client, "simpson_13", function="Abs(x-0.3)", a=0, b=1, n=4)
        assert data["result"]["error_bound"] is None


class TestIntegrationLimits:
    @pytest.mark.parametrize("method", INTEGRATION_METHODS)
    def test_reversed_limits_are_negative(self, client: TestClient, method: str) -> None:
        data = _solve(client, method, function="exp(x)", a=1, b=0)
        assert data["result"]["value"] == pytest.approx(1 - math.e, rel=0.01)
        assert data["result"]["exact_value"] == pytest.approx(1 - math.e)
        assert "opposite sign" in _text(data)

    @pytest.mark.parametrize("method", INTEGRATION_METHODS)
    @pytest.mark.parametrize(("function", "a", "b"), [("1/(x-0.3)", 0, 1), ("1/x^2", -1, 2)])
    def test_divergent_integral_fails(
        self, client: TestClient, method: str, function: str, a: float, b: float
    ) -> None:
        data = _solve(client, method, function=function, a=a, b=b)
        assert data["status"] == "failed"
        assert "grows without limit" in _text(data) or "singular" in _text(data)
        assert "e-1" not in _text(data)  # the point is written as 0, not -9.8e-13

    def test_integrable_blow_up_is_a_warning(self, client: TestClient) -> None:
        data = _solve(client, "trapezoidal", function="Abs(x-0.3)^(-0.5)", a=0, b=1, n=4)
        assert data["status"] == "converged"
        assert "grows without limit near x = 0.3" in _text(data)

    @pytest.mark.parametrize(
        ("function", "a", "b"),
        [
            ("1/(0.0001 + (x-0.3)^2)", 0, 1),
            ("1/(1e-6 + x^2)", -1, 2),
            ("exp(20*x)", 0, 1),
            ("sin(50*x)", 0, 1),
            ("Abs(x-0.3)", 0, 1),
            ("x^9 - x", -3, 3),
        ],
    )
    def test_finite_integrands_are_accepted(
        self, client: TestClient, function: str, a: float, b: float
    ) -> None:
        data = _solve(client, "trapezoidal", function=function, a=a, b=b, n=7)
        assert data["status"] == "converged"
        assert "grows without limit" not in _text(data)

    def test_warnings_hold_no_latex(self, client: TestClient) -> None:
        data = _solve(client, "romberg", function="sqrt(x)", a=0, b=1, tolerance=1e-12)
        assert data["warnings"]
        assert "\\" not in _text(data)


class TestBracketing:
    @pytest.mark.parametrize("method", ["bisection", "false_position"])
    @pytest.mark.parametrize(
        ("function", "a", "b", "where"),
        [
            ("tan(x)", 1, 2, math.pi / 2),
            ("floor(x)-1.5", 0.5, 3, 2),
        ],
    )
    def test_sign_change_without_a_root(
        self, client: TestClient, method: str, function: str, a: float, b: float, where: float
    ) -> None:
        data = _solve(client, method, function=function, a=a, b=b)
        assert data["status"] == "failed"
        assert "root" not in data["result"]
        assert data["result"]["discontinuity_at"] == pytest.approx(where, abs=1e-9)
        assert "not a root" in _text(data)

    def test_asymptote_at_zero_is_written_as_zero(self, client: TestClient) -> None:
        data = _solve(client, "bisection", function="1/x", a=-1, b=2)
        assert data["status"] == "failed"
        assert data["result"]["discontinuity_at"] == 0

    def test_iterate_on_the_asymptote(self, client: TestClient) -> None:
        # The first midpoint is x = 0, where 1/x has no value.
        assert "undefined at x=0.0" in _rejected(client, "bisection", function="1/x", a=-1, b=1)
        detail = _rejected(client, "false_position", function="1/(x-0.3)", a=0, b=1)
        assert detail == "The expression is undefined at x=0.3."

    @pytest.mark.parametrize(
        ("function", "a", "b", "root"),
        [
            ("x^3", -1, 2, 0),
            ("1e6*(x-0.3)", 0, 1, 0.3),
            ("1e-9*(x-0.3)", 0, 1, 0.3),
            ("exp(30*x)-1", -1, 1, 0),
        ],
    )
    def test_real_roots_are_kept(
        self, client: TestClient, function: str, a: float, b: float, root: float
    ) -> None:
        data = _solve(client, "bisection", function=function, a=a, b=b, tolerance=1e-6)
        assert data["status"] == "converged"
        assert data["result"]["root"] == pytest.approx(root, abs=1e-5)

    def test_midpoint_on_the_root(self, client: TestClient) -> None:
        data = _solve(client, "bisection", function="x-1", a=0, b=2)
        assert data["result"]["root"] == 1
        working = json.dumps(data["steps"])
        assert "f(c) > 0" not in working.replace("\\\\", "")

    def test_comparison_uses_an_independent_root(self, client: TestClient) -> None:
        data = _solve(client, "method_comparison", function="x^2-2", a=1, b=2, tolerance=1e-3)
        assert data["status"] == "converged"
        assert data["result"]["reference_root"] == pytest.approx(math.sqrt(2), rel=1e-15)
        for row in data["result"]["methods"]:
            true_error = abs(row["root"] - math.sqrt(2))
            assert row["error"] == pytest.approx(true_error, abs=1e-15)
            assert row["error"] > 0


class TestOdeTargets:
    @pytest.mark.parametrize(
        ("method", "inputs"),
        [
            *[(name, {"function": "x+y"}) for name in
              ("euler", "runge_kutta_2", "runge_kutta_4", "taylor_series")],
            ("ode_second_order_rk", {"function": "-y", "y0": 0, "yp0": 1}),
            ("ode_system_rk", {"equations": "y'=z\nz'=-y"}),
            ("bvp_shooting", {"function": "y", "a": 0, "b": 1}),
            ("bvp_finite_difference", {"function": "y", "a": 0, "b": 1}),
        ],
    )  # fmt: skip
    def test_target_outside_the_range(
        self, client: TestClient, method: str, inputs: dict[str, Any]
    ) -> None:
        assert "outside the solved interval" in _rejected(client, method, targets=[2], **inputs)
        inside = _solve(client, method, targets=[0.5, 1], **inputs)
        assert inside["status"] == "converged"

    def test_euler_growth_is_not_instability(self, client: TestClient) -> None:
        assert _solve(client, "euler", function="x+y", h=0.1)["warnings"] == []
        # |1 - 30 h| = 2 > 1: this one really does oscillate.
        assert "unstable" in _text(_solve(client, "euler", function="-30*y", h=0.1))

    def test_undefined_slope_is_explained(self, client: TestClient) -> None:
        data = _solve(client, "runge_kutta_4", function="1/x", x0=0, x_end=1)
        assert data["status"] == "failed"
        assert "not defined at x = 0" in _text(data)
        assert "smaller h" not in _text(data)


class TestPowerMethod:
    @pytest.mark.parametrize(
        "matrix",
        [
            [[2, -1], [-1, 2]],
            [[-8, 9], [9, -8]],
            [[3, -2], [0, 1]],
            [[3, -1], [0, 2]],
            [[1, -2], [0, 3]],
        ],
    )
    def test_dominant_eigenvalue_from_the_default_start(
        self, client: TestClient, matrix: list[list[float]]
    ) -> None:
        data = _solve(client, "power_method", matrix=matrix)
        dominant = max(np.linalg.eigvals(np.array(matrix, dtype=float)).real, key=abs)
        assert data["status"] == "converged"
        assert data["result"]["eigenvalue"] == pytest.approx(float(dominant), abs=1e-4)


class TestNoCrashes:
    @pytest.mark.parametrize(
        ("method", "inputs", "key", "expected"),
        [
            ("newton_raphson", {"function": "Abs(x)-1", "x0": 3}, "root", 1),
            ("newton_raphson", {"function": "abs(x)-1", "x0": -3}, "root", -1),
            ("newton_raphson", {"function": "Max(x, 2*x)-4", "x0": 1}, "root", 2),
            ("newton_raphson", {"function": "x(x-1)-2", "x0": 3}, "root", 2),
            ("newton_raphson", {"function": "factorial(x)-2", "x0": 1.5}, "root", 2),
            ("fixed_point", {"function": "Abs(x)/2+1", "x0": 1}, "fixed_point", 2),
            ("taylor_series", {"function": "sign(x+1)", "y0": 0, "x_end": 1}, "y_end", 1),
        ],
    )
    def test_functions_with_corners(
        self, client: TestClient, method: str, inputs: dict[str, Any], key: str, expected: float
    ) -> None:
        data = _solve(client, method, **inputs)
        assert data["status"] == "converged"
        assert data["result"][key] == pytest.approx(expected, abs=1e-4)

    @pytest.mark.parametrize("function", ["-Abs(y)", "exp(1000*x)", "sqrt(-1)"])
    def test_finite_difference_bvp_answers(self, client: TestClient, function: str) -> None:
        response = client.post("/api/solve/bvp_finite_difference", json={"function": function})
        assert response.status_code in (200, 400)

    # The test setup turns NumPy's overflow warnings into errors; a server does not.
    @pytest.mark.filterwarnings("ignore::RuntimeWarning")
    @pytest.mark.parametrize(
        ("method", "inputs"),
        [
            ("matrix_inverse", {"matrix": [[1e-320, 0], [0, 1]]}),
            ("gauss_elimination", {"matrix": [[1e-308, 0], [0, 1e-308]], "vector": [1e308, 1]}),
            ("newton_forward", {"points": [[0, 1e308], [1, -1e308], [2, 1e308]], "targets": [1]}),
            ("euler", {"function": "x+y", "y0": 1e308}),
        ],
    )
    def test_extreme_numbers_are_not_a_server_error(
        self, client: TestClient, method: str, inputs: dict[str, Any]
    ) -> None:
        response = client.post(f"/api/solve/{method}", json=inputs)
        assert response.status_code in (200, 400), response.text
        if response.status_code == 200:
            assert response.json()["status"] != "converged"

    @pytest.mark.parametrize("function", ["sinx", "xsin(x)"])
    def test_misspelled_calls_name_the_problem(self, client: TestClient, function: str) -> None:
        response = client.post("/api/solve/newton_raphson", json={"function": function})
        assert response.status_code == 400
        assert f"Could not read '{function.split('(')[0]}'" in response.text


CUBES = [[x, x**3] for x in range(5)]


class TestTableEdges:
    @pytest.mark.parametrize(
        ("method", "near", "middle"), [("bessel", 0.5, 2.5), ("stirling", 1.1, 2.1)]
    )
    def test_central_formulas_near_the_end(
        self, client: TestClient, method: str, near: float, middle: float
    ) -> None:
        assert "near an end of the table" in _text(
            _solve(client, method, points=CUBES, targets=[near])
        )
        centred = _solve(client, method, points=CUBES, targets=[middle])
        assert centred["result"]["value"] == pytest.approx(middle**3)
        assert "near an end of the table" not in _text(centred)

    def test_central_differentiation_near_the_end(self, client: TestClient) -> None:
        points = [[1 + 0.2 * i, math.exp(1 + 0.2 * i)] for i in range(7)]
        inputs = {"points": points, "order": "2", "formula": "central"}
        edge = _solve(client, "numerical_differentiation", target=1.0, **inputs)
        assert "near an end of the table" in _text(edge)
        middle = _solve(client, "numerical_differentiation", target=1.6, **inputs)
        assert middle["result"]["value"] == pytest.approx(math.exp(1.6), rel=1e-4)
        assert "near an end of the table" not in _text(middle)

    def test_double_stationary_point_is_listed_once(self, client: TestClient) -> None:
        points = [[x, (x - 2) ** 3] for x in range(5)]
        result = _solve(client, "local_extrema", points=points)["result"]
        assert result["count"] == 1
        assert result["extrema"][0]["x"] == pytest.approx(2, abs=1e-6)
        assert result["extrema"][0]["type"] == "inconclusive"


@pytest.mark.parametrize("method", ["jacobi", "gauss_seidel"])
def test_singular_system_warning_does_not_contradict(client: TestClient, method: str) -> None:
    data = _solve(client, method, matrix=[[1, 2], [2, 4]], vector=[3, 6])
    assert "A is singular" in _text(data)
    assert "will not converge" not in _text(data)
