/** The methods of each chapter in the order the course teaches them. The API sorts them by name. */
const ORDER = [
  // Non-linear equations
  "errors_accuracy",
  "bisection",
  "false_position",
  "secant",
  "newton_raphson",
  "fixed_point",
  "method_comparison",
  "nonlinear_system_direct",
  "nonlinear_system_newton",
  // Linear systems
  "gauss_elimination",
  "gauss_jordan",
  "matrix_inverse",
  "doolittle",
  "crout",
  "jacobi",
  "gauss_seidel",
  "power_method",
  // Interpolation
  "finite_differences",
  "newton_forward",
  "newton_backward",
  "stirling",
  "bessel",
  "newton_divided_difference",
  "lagrange",
  "least_squares",
  "cubic_spline",
  // Differentiation and integration
  "numerical_differentiation",
  "local_extrema",
  "newton_cotes",
  "trapezoidal",
  "simpson_13",
  "simpson_38",
  "boole",
  "weddle",
  "romberg",
  "gauss_legendre",
  // Ordinary differential equations
  "taylor_series",
  "euler",
  "runge_kutta_2",
  "runge_kutta_4",
  "ode_system_rk",
  "ode_second_order_rk",
  "bvp_shooting",
  "bvp_finite_difference",
  // Partial differential equations
  "pde_classification",
  "fd_approximations",
  "laplace",
  "poisson",
  "heat_bendre_schmidt",
  "heat_crank_nicolson",
  "wave",
];

const PLACE = new Map(ORDER.map((id, index) => [id, index]));

/** The place of a method in the course. A method that is not listed yet comes last. */
export function coursePlace(methodId: string): number {
  return PLACE.get(methodId) ?? ORDER.length;
}
