cd backend
git status --short; git log -6 --format='%h %an %ad %s' --date=short
.venv/bin/ruff check app tests; echo "ruff exit: $?"
.venv/bin/mypy app | tail -2
.venv/bin/pytest -q --durations=5 2>&1 | tail -12
.venv/bin/pytest --collect-only -q 2>&1 | tail -2        # the real total
.venv/bin/pytest --collect-only -q tests/test_ch6_pde.py | tail -30; wc -l tests/test_ch6_pde.py
sed -n 290,315p app/solvers/ch6_pde/fd_approximations.py   # the hard-coded templates
grep -n "theoretical" app/solvers/ch6_pde/*.py