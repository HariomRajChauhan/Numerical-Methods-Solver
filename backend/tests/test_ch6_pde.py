"""Tests for Chapter 6 PDE solvers (pde_classification and fd_approximations)."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient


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
        derivs = data["result"]["derivatives"]
        assert abs(derivs["u_xx_central"]["approximation"] - 6.0) < 1e-5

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
        assert data["result"]["template_summary"] is not None
