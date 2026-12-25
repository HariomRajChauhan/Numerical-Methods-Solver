"""Tests for Chapter 6 PDE solvers (pde_classification and fd_approximations)."""

from __future__ import annotations

import ast
import builtins
import json
import math
import os
import re
import time
from fractions import Fraction
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.core.rate_limit import limiter
from app.reports.pdf_report import _latex_to_text
from app.solvers import ch6_pde
from app.solvers.ch6_pde._stencils import get_stencil_preset, stencil_formula_latex


@pytest.fixture(autouse=True)
def _no_rate_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    """Keep the per-minute request limit from depending on how many tests run."""
    monkeypatch.setattr(limiter, "enabled", False)


class TestPdeClassification:
    def test_laplace_classification(self, client: TestClient) -> None:
        payload = {"mode": "coefficients", "A": "1", "B": "0", "C": "1", "second_variable": "y"}
        response = client.post("/api/solve/pde_classification", json=payload)
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "converged"
        assert data["result"]["classification"] == "elliptic"

    def test_heat_classification(self, client: TestClient) -> None:
        payload = {"mode": "coefficients", "A": "1", "B": "0", "C": "0", "second_variable": "t"}
        response = client.post("/api/solve/pde_classification", json=payload)
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "converged"
        assert data["result"]["classification"] == "parabolic"

    def test_wave_classification(self, client: TestClient) -> None:
        payload = {"mode": "coefficients", "A": "-1", "B": "0", "C": "1", "second_variable": "t"}
        response = client.post("/api/solve/pde_classification", json=payload)
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "converged"
        assert data["result"]["classification"] == "hyperbolic"

    def test_equation_mode_elliptic(self, client: TestClient) -> None:
        payload = {"mode": "equation", "equation": "u_xx + 2*u_xy + 3*u_yy = 0", "second_variable": "y"}
        response = client.post("/api/solve/pde_classification", json=payload)
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "converged"
        assert data["result"]["classification"] == "elliptic"

    def test_tricomi_mixed_type(self, client: TestClient) -> None:
        payload = {"mode": "equation", "equation": "y*u_xx + u_yy = 0", "second_variable": "y", "xmin": -2, "xmax": 2, "ymin": -2, "ymax": 2}
        response = client.post("/api/solve/pde_classification", json=payload)
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "converged"
        assert "mixed" in data["result"]["classification"]

    def test_failure_not_second_order(self, client: TestClient) -> None:
        payload = {"mode": "coefficients", "A": "0", "B": "0", "C": "0", "second_variable": "y"}
        response = client.post("/api/solve/pde_classification", json=payload)
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "failed"


class TestFdApproximations:
    def test_fd_approximations_cubic(self, client: TestClient) -> None:
        payload = {
            "source": "function",
            "function": "x^3 * y",
            "x0": 1.0,
            "y0": 1.0,
            "h": 0.1,
            "k": 0.1,
            "second_variable": "y",
            "pde_template": "none",
            "step_study": True,
        }
        response = client.post("/api/solve/fd_approximations", json=payload)
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "converged"
        assert abs(data["result"]["u_xx_central"] - 6.0) < 1e-5

    def test_fd_heat_template(self, client: TestClient) -> None:
        payload = {
            "source": "function",
            "function": "exp(-x)*sin(y)",
            "x0": 0.5,
            "y0": 0.5,
            "h": 0.1,
            "k": 0.005,
            "second_variable": "t",
            "pde_template": "heat",
            "alpha": 0.5,
        }
        response = client.post("/api/solve/fd_approximations", json=payload)
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "converged"
        assert data["result"]["template"] == "Bender-Schmidt Explicit Heat Equation"


def _solve(client: TestClient, method: str, **payload: Any) -> dict[str, Any]:
    response = client.post(f"/api/solve/{method}", json=payload)
    assert response.status_code == 200, response.text
    data: dict[str, Any] = response.json()
    return data


def _classify(client: TestClient, equation: str, second: str = "y", **extra: Any) -> dict[str, Any]:
    return _solve(
        client, "pde_classification", mode="equation", equation=equation, second_variable=second, **extra
    )


class TestEquationSafety:
    """Equation text must never be evaluated as Python."""

    @pytest.mark.parametrize(
        "equation",
        [
            "eval(\"__import__('os').getpid()\")*u_xx + u_yy",
            "u_xx + u_yy*len('abc')",
            "u_xx + u_yy*len((1,2,3))",
            "__import__('os').getpid()*u_xx + u_yy = 0",
            "u_xx + u_yy = eval(chr(49))",
            "u_xx.__class__ + u_yy",
            "(lambda: 1)()*u_xx + u_yy",
            "ξ + η = 0",
        ],
    )
    def test_code_is_rejected(self, client: TestClient, equation: str) -> None:
        payload = {"mode": "equation", "equation": equation, "second_variable": "y"}
        response = client.post("/api/solve/pde_classification", json=payload)
        assert response.status_code == 400
        assert response.json()["code"] == "invalid_input"

    def test_code_is_not_executed(
        self, client: TestClient, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        calls: list[str] = []
        monkeypatch.setattr(builtins, "nms_probe", lambda: calls.append("ran") or 1, raising=False)
        monkeypatch.setattr(os, "getcwd", lambda: calls.append("ran") or "/")
        for text in ("nms_probe()*u_xx + u_yy", "eval(\"__import__('os').getcwd()\") + u_xx"):
            payload = {"mode": "equation", "equation": text, "second_variable": "y"}
            client.post("/api/solve/pde_classification", json=payload)
        assert calls == []

    def test_chapter_never_calls_raw_sympy_parsers(self) -> None:
        folder = Path(ch6_pde.__file__).parent
        for path in folder.glob("*.py"):
            for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
                if isinstance(node, ast.Call):
                    name = getattr(node.func, "attr", getattr(node.func, "id", ""))
                    assert name not in {"parse_expr", "sympify", "S", "eval", "exec"}, path.name


class TestEquationMode:
    @pytest.mark.parametrize(
        ("equation", "second", "expected", "delta"),
        [
            ("u_tt = 4*u_xx", "t", "hyperbolic", 16),
            ("u_tt - u_xx = 0", "t", "hyperbolic", 4),
            ("u_t = 3*u_xx", "t", "parabolic", 0),
            ("u_xx + u_xt = 0", "t", "hyperbolic", 1),
            ("u_xx + 2u_tx + u_tt = 0", "t", "parabolic", 0),
            ("u_xx + u_yy = 0", "y", "elliptic", -4),
            ("u_{xx} - u_{yy} = 0", "y", "hyperbolic", 4),
            ("uxx + 4uyx + uyy", "y", "hyperbolic", 12),
            ("1e-7*u_xx + 1e-7*u_yy = 0", "y", "elliptic", -4e-14),
        ],
    )
    def test_type(
        self, client: TestClient, equation: str, second: str, expected: str, delta: float
    ) -> None:
        result = _classify(client, equation, second)["result"]
        assert result["classification"] == expected
        assert result["discriminant_numeric"] == pytest.approx(delta)

    def test_wave_characteristics_have_slope_one_over_c(self, client: TestClient) -> None:
        text = _classify(client, "u_tt = 4*u_xx", "t")["result"]["characteristics"]
        assert "dt/dx = -0.5" in text
        assert "dt/dx = 0.5" in text

    @pytest.mark.parametrize(
        ("equation", "second"),
        [
            ("u_tt = 4*u_xx", "y"),
            ("u_xx + u_yy = 0", "t"),
            ("u_xxx + u_yy = 0", "y"),
            ("u_xx^2 + u_yy = 0", "y"),
            ("u_xx*u_yy = 1", "y"),
            ("u_xx = u_yy = 0", "y"),
            ("sqrt(-1)*u_xx + u_yy = 0", "y"),
            ("u_xx + q*u_yy = 0", "y"),
        ],
    )
    def test_invalid_equations_are_400(
        self, client: TestClient, equation: str, second: str
    ) -> None:
        payload = {"mode": "equation", "equation": equation, "second_variable": second}
        response = client.post("/api/solve/pde_classification", json=payload)
        assert response.status_code == 400
        # Internal placeholders must not leak into messages.
        assert not set("ξζηκθ") & set(response.text)

    @pytest.mark.parametrize(
        ("equation", "linearity", "homogeneous"),
        [
            ("u_xx + u_yy + x*u_x = 0", "linear", True),
            ("u_xx + u_yy = x*y", "linear", False),
            ("u_xx + u_yy + u_x^2 = 0", "semilinear", None),
        ],
    )
    def test_properties(
        self, client: TestClient, equation: str, linearity: str, homogeneous: bool | None
    ) -> None:
        properties = _classify(client, equation)["result"]
        assert properties["linearity"] == linearity
        assert properties["homogeneous"] is homogeneous

    def test_quasilinear_type_is_not_guessed(self, client: TestClient) -> None:
        data = _classify(client, "u*u_xx + u_yy = 0")
        assert data["status"] == "failed"
        assert "quasilinear" in data["warnings"][0]


class TestVariableCoefficients:
    def test_elliptic_everywhere_is_not_mixed(self, client: TestClient) -> None:
        data = _classify(client, "(1+x^2)*u_xx + u_yy = 0")
        assert data["result"]["classification"] == "elliptic"
        assert data["warnings"] == []

    def test_type_that_holds_only_on_the_domain_is_flagged(self, client: TestClient) -> None:
        data = _classify(client, "y*u_xx + u_yy = 0", ymin=1, ymax=2)
        assert data["result"]["classification"] == "elliptic"
        assert any("chosen domain only" in warning for warning in data["warnings"])

    def test_tricomi_regions(self, client: TestClient) -> None:
        rows = _classify(client, "y*u_xx + u_yy = 0")["tables"][1]["rows"]
        assert {row[1]: row[2] for row in rows} == {
            "elliptic": "48.8%",
            "parabolic": "2.4%",
            "hyperbolic": "48.8%",
        }

    def test_undefined_points(self, client: TestClient) -> None:
        data = _classify(client, "log(x)*u_xx + u_yy = 0")
        assert data["result"]["point_classification"] is None
        assert len(data["warnings"]) >= 2
        nowhere = _classify(client, "log(x)*u_xx + u_yy = 0", xmin=-2, xmax=-1)
        assert nowhere["status"] == "failed"


FD_BASE: dict[str, Any] = {"source": "function", "x0": 1.0, "y0": 1.0, "h": 0.1, "k": 0.1}


def _fd(client: TestClient, **payload: Any) -> dict[str, Any]:
    return _solve(client, "fd_approximations", **{**FD_BASE, **payload})


def _derivatives(data: dict[str, Any]) -> dict[str, dict[str, float | None]]:
    """Pair every approximation (``u_xx_central``) with its exact value (``exact_u_xx``)."""
    result = data["result"]
    return {
        name: {
            "approximation": value,
            "exact": result.get(f"exact_{re.sub('_(forward|backward|central)$', '', name)}"),
        }
        for name, value in result.items()
        if name.startswith("u_") or name == "laplacian"
    }


class TestFdRegressions:
    def test_every_scheme_against_exact(self, client: TestClient) -> None:
        derivs = _derivatives(_fd(client, function="sin(x)*exp(y)", h=1e-3, k=1e-3))
        assert set(derivs) >= {"u_x_backward", "u_y_central", "u_yy_central", "u_xy", "laplacian"}
        for name, value in derivs.items():
            tolerance = 5e-3 if "ward" in name else 1e-5
            assert value["approximation"] == pytest.approx(value["exact"], abs=tolerance), name
        assert derivs["u_xy"]["exact"] == pytest.approx(math.cos(1) * math.e)

    def test_time_variable_example_has_values(self, client: TestClient) -> None:
        derivs = _derivatives(_fd(client, function="exp(-t/2)*sin(x)", second_variable="t"))
        assert "laplacian" not in derivs
        assert all(value["approximation"] is not None for value in derivs.values())
        # u solves u_t = 0.5 * u_xx.
        assert derivs["u_t_central"]["exact"] == pytest.approx(0.5 * derivs["u_xx_central"]["exact"])

    def test_undefined_centre_is_an_error(self, client: TestClient) -> None:
        response = client.post(
            "/api/solve/fd_approximations", json={**FD_BASE, "function": "log(x)*y", "x0": 0}
        )
        assert response.status_code == 400
        assert response.json()["code"] == "evaluation_error"

    def test_undefined_neighbour_leaves_a_gap(self, client: TestClient) -> None:
        data = _fd(client, function="log(x)*y", x0=0.05)
        derivs = _derivatives(data)
        assert derivs["u_x_central"]["approximation"] is None
        assert derivs["u_x_forward"]["approximation"] is not None
        assert derivs["u_x_central"]["exact"] == pytest.approx(20)
        assert "u_x (central)" in data["warnings"][0]

    def test_missing_exact_derivative_is_not_zero(self, client: TestClient) -> None:
        data = _fd(client, function="Abs(x) + y", x0=0)
        assert data["result"]["exact_u_xx"] is None
        assert any("No exact derivative" in warning for warning in data["warnings"])

    @pytest.mark.parametrize(
        ("function", "x0"),
        [("floor(x)*y", 1.5), ("ceiling(x)*y", 0), ("cbrt(x)*y", 0), ("x^0.5*y", 0), ("x^x*y", 0)],
    )
    def test_singular_derivatives_do_not_crash(
        self, client: TestClient, function: str, x0: float
    ) -> None:
        data = _fd(client, function=function, x0=x0)
        assert data["result"]["exact_u_xx"] is None

    def test_observed_order_is_measured(self, client: TestClient) -> None:
        data = _fd(client, function="sin(x)*y")
        assert data["errors"]["order_of_convergence"] == pytest.approx(2, abs=0.01)
        rows = data["tables"][2]["rows"]
        assert [row[3] for row in rows] == ["-", rows[1][3], rows[2][3]]
        assert float(rows[2][3]) == pytest.approx(2, abs=0.01)

    def test_exact_stencil_reports_round_off(self, client: TestClient) -> None:
        data = _fd(client, function="x^2 * y")
        assert data["errors"]["order_of_convergence"] is None
        assert {row[3] for row in data["tables"][2]["rows"]} == {"round-off"}

    def test_grid_matches_function(self, client: TestClient) -> None:
        nodes = (0.9, 1.0, 1.1)
        grid = [[x**3 * y**2 for x in nodes] for y in nodes]
        table = _derivatives(_fd(client, source="grid", grid=grid))
        function = _derivatives(_fd(client, function="x^3 * y^2"))
        assert set(table) == set(function)
        for name, value in table.items():
            assert value["exact"] is None
            assert value["approximation"] == pytest.approx(function[name]["approximation"]), name

    def test_grid_edges(self, client: TestClient) -> None:
        grid = [[0, 1, 4], [0, 1, 4]]
        data = _fd(client, source="grid", grid=grid, grid_i=0, grid_j=0, h=1, k=1)
        derivs = _derivatives(data)
        assert derivs["u_x_forward"]["approximation"] == 1
        assert derivs["u_x_backward"]["approximation"] is None
        outside = {**FD_BASE, "source": "grid", "grid": grid, "grid_i": 3}
        assert client.post("/api/solve/fd_approximations", json=outside).status_code == 400

    @pytest.mark.parametrize("bad", [{"h": 0}, {"k": -1}, {"alpha": 0}, {"function": "x + y + t"}])
    def test_invalid_input_is_400(self, client: TestClient, bad: dict[str, Any]) -> None:
        payload = {**FD_BASE, "function": "x*y", **bad}
        assert client.post("/api/solve/fd_approximations", json=payload).status_code == 400

    def test_laplace_template_with_unequal_steps(self, client: TestClient) -> None:
        def formula(k: float) -> str:
            data = _fd(client, function="x*y", k=k, pde_template="laplace")
            return str(data["result"]["update_formula"])

        assert formula(0.1).endswith("/ 4")
        assert "beta = (h/k)^2 = 0.25" in formula(0.2)

    def test_unstable_template_warns(self, client: TestClient) -> None:
        data = _fd(client, function="x*t", second_variable="t", pde_template="heat")
        assert data["result"]["stable"] is False
        assert any("Unstable" in warning for warning in data["warnings"])

    @pytest.mark.parametrize("method", ["pde_classification", "fd_approximations"])
    def test_precision_setting_is_used(self, client: TestClient, method: str) -> None:
        payload = {"function": "sin(x)*y", "A": "x", "x0": 1.23456789}
        low = _solve(client, method, decimal_precision=2, **payload)
        high = _solve(client, method, decimal_precision=8, **payload)
        assert (low["tables"], low["steps"]) != (high["tables"], high["steps"])

    @pytest.mark.parametrize("method", ["pde_classification", "fd_approximations"])
    def test_examples_solve_and_export(self, client: TestClient, method: str) -> None:
        for example in client.get(f"/api/methods/{method}").json()["examples"]:
            data = _solve(client, method, **example["inputs"])
            assert data["status"] == "converged"
            for value in _derivatives(data).values():
                assert value["approximation"] is not None, example["name"]
            url = f"/api/export/{method}?format=pdf"
            assert client.post(url, json=example["inputs"]).status_code == 200


class TestHeavyInput:
    """Input that used to hang the server or keep a solver thread busy."""

    @pytest.mark.parametrize(
        "text",
        [
            "factorial(99999999+1)",
            "factorial(factorial(12))",
            "2x + factorial(9^9)",
            "2x + 9^(99999999+1)",
            "x + 2^(x+99999999)",
            "(2x)^(99999999+1)",
            "9^floor(99999999.5)",
        ],
    )
    def test_huge_constants_are_rejected_quickly(self, client: TestClient, text: str) -> None:
        start = time.perf_counter()
        for method, payload in (
            ("pde_classification", {"mode": "coefficients", "A": text}),
            ("pde_classification", {"mode": "equation", "equation": f"({text})*u_xx + u_yy = 0"}),
            ("fd_approximations", {"function": text}),
        ):
            assert client.post(f"/api/solve/{method}", json=payload).status_code == 400
        assert time.perf_counter() - start < 3

    @pytest.mark.parametrize(
        "payload",
        [
            {"mode": "equation", "equation": "(x+y+u+u_x+u_y+1)^60 + u_xx + u_yy = 0"},
            {"mode": "coefficients", "A": "(1+x)^999", "B": "(y+1)^999", "C": "x"},
            {
                "mode": "coefficients",
                "A": "sin(x)^9*cos(y)^7+tan(x*y)^5",
                "B": "exp(sin(x))^3+log(x^2+1)*sqrt(x+y)",
                "C": "sinh(x)^5/cosh(y)^4+x^y",
            },
        ],
    )
    def test_heavy_algebra_finishes(self, client: TestClient, payload: dict[str, str]) -> None:
        assert _solve(client, "pde_classification", **payload)["status"] == "converged"


class TestReadableOutput:
    @pytest.mark.parametrize("template", ["heat", "crank_nicolson", "wave", "laplace", "none"])
    def test_molecule_matches_the_template(self, client: TestClient, template: str) -> None:
        second = "t" if template != "laplace" else "y"
        data = _fd(client, function="x", k=0.002, second_variable=second, pde_template=template)
        trace = data["plot"]["traces"][0]
        nodes = zip(trace["x"], trace["y"], trace["text"], strict=True)
        weights = {(x, y): float(t.split(": ")[1]) for x, y, t in nodes if ": " in t}
        if template == "none":
            assert weights == {}
        elif template == "laplace":
            assert sum(weights.values()) == pytest.approx(0)
        elif template == "crank_nicolson":
            assert sum(w for (_, y), w in weights.items() if y == 1) == pytest.approx(1)
            assert sum(w for (_, y), w in weights.items() if y == 0) == pytest.approx(1)
        else:
            # A constant u must be reproduced exactly by the update formula.
            assert sum(w for node, w in weights.items() if node != (0, 1)) == pytest.approx(1, abs=2e-3)

    def test_results_are_flat(self, client: TestClient) -> None:
        for method in ("pde_classification", "fd_approximations"):
            result = _solve(client, method, function="x*y", pde_template="heat")["result"]
            assert not any(isinstance(value, dict) for value in result.values())

    def test_tables_contain_no_latex(self, client: TestClient) -> None:
        data = _fd(client, function="1e-7*sin(x)*y")
        assert "\\\\" not in json.dumps(data["tables"])
        assert "e-0" in json.dumps(data["tables"])

    def test_pdf_text_keeps_symbols_and_fractions(self) -> None:
        latex = stencil_formula_latex(get_stencil_preset("central_2"))
        assert _latex_to_text(latex) == (
            "(d^2 u)/(d x^2) ~= (1)/(h^2) [ u_(i-1,j) - 2u_(i,j) + u_(i+1,j) ]"
        )
        assert _latex_to_text(r"\Delta = 4 \sin{\left(x \right)}") == "Delta = 4 sin (x )"
        assert _latex_to_text(r"\frac{\sqrt{x^{2}}}{\frac{1}{2}}") == "(sqrt(x^2))/((1)/(2))"


class TestStencilEngine:
    @pytest.mark.parametrize(
        ("name", "weights", "accuracy"),
        [
            ("forward_1", "-1 1", 1),
            ("central_1", "-1/2 0 1/2", 2),
            ("central_2", "1 -2 1", 2),
            ("one_sided_forward_first", "-3/2 2 -1/2", 2),
            ("forward_second_4pt", "2 -5 4 -1", 2),
        ],
    )
    def test_presets(self, name: str, weights: str, accuracy: int) -> None:
        stencil = get_stencil_preset(name)
        assert stencil.weights == [Fraction(w) for w in weights.split()]
        assert stencil.accuracy == accuracy

    def test_index_moves_along_the_right_axis(self) -> None:
        latex = stencil_formula_latex(get_stencil_preset("central_2"), "y", "k")
        assert "u_{i,j+1}" in latex
        assert "u_{i+1,j}" not in latex
