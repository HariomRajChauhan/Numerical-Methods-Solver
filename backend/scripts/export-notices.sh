#!/usr/bin/env bash
# Regenerate frontend/src/content/notices-backend.json from the committed
# backend/uv.lock. No network calls are made by the frontend build; this script
# is run manually by a maintainer when the lockfile changes.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BACKEND="$ROOT/backend"
OUT="$ROOT/frontend/src/content/notices-backend.json"
LOCK="$BACKEND/uv.lock"

UV="$BACKEND/.venv/bin/uv"
if [ ! -x "$UV" ]; then
  UV="$(command -v uv || true)"
fi
if [ -z "$UV" ]; then
  echo "error: uv not found. Install it in backend/.venv (pip install uv) or on PATH." >&2
  exit 1
fi

WORK="$(mktemp -d /tmp/opencode/nms-backend-notices.XXXXXX)"
trap 'rm -rf "$WORK"' EXIT

echo "== Creating frozen runtime-only venv from backend/uv.lock =="
UV_PROJECT_ENVIRONMENT="$WORK/venv" "$UV" sync --frozen --no-dev --project "$BACKEND" >/dev/null

echo "== Installing audit-only tools into that venv =="
"$UV" pip install --python "$WORK/venv/bin/python" pip pip-licenses >/dev/null

echo "== Exporting exact runtime requirements (frozen, hashed) =="
"$UV" export --frozen --no-dev --no-emit-project --project "$BACKEND" \
  --format requirements.txt > "$WORK/requirements.txt"

echo "== Auditing licenses from the lockfile venv =="
"$WORK/venv/bin/pip-licenses" --format=json --with-urls --with-license-file \
  > "$WORK/licenses.json"

echo "== Writing $OUT =="
"$WORK/venv/bin/python" - "$WORK/requirements.txt" "$WORK/licenses.json" "$LOCK" "$OUT" <<'PY'
import hashlib
import json
import re
import sys

requirements_path, licenses_path, lock_path, out_path = sys.argv[1:]

raw = open(requirements_path, encoding="utf-8").read()
norm = lambda s: re.sub(r"[-_.]+", "-", s).lower()
names = set()
for line in raw.splitlines():
    m = re.match(r"^([A-Za-z0-9][A-Za-z0-9_.-]*)==", line)
    if m:
        names.add(norm(m.group(1)))

licenses = json.load(open(licenses_path, encoding="utf-8"))
by_name = {norm(item["Name"]): item for item in licenses}
missing = sorted(n for n in names if n not in by_name)
if missing:
    raise SystemExit(f"error: missing license metadata for {missing}")

packages = []
for key in sorted(names):
    item = by_name[key]
    packages.append({
        "name": item["Name"],
        "version": item["Version"],
        "license": item["License"],
        "url": item.get("URL") or None,
    })

lock_bytes = open(lock_path, "rb").read()
payload = {
    "source": "backend/uv.lock",
    "lockfileSha256": hashlib.sha256(lock_bytes).hexdigest(),
    "lockfileBytes": len(lock_bytes),
    "runtimePackageCount": len(packages),
    "packages": packages,
    "reproduce": {
        "sync": "UV_PROJECT_ENVIRONMENT=<tmp>/venv uv sync --frozen --no-dev --project backend",
        "export": "uv export --frozen --no-dev --no-emit-project --project backend --format requirements.txt",
        "audit": "<tmp>/venv/bin/pip-licenses --format=json --with-urls --with-license-file",
    },
}
with open(out_path, "w", encoding="utf-8") as handle:
    json.dump(payload, handle, indent=2, ensure_ascii=False)
    handle.write("\n")
print(f"  {len(packages)} runtime packages; sha256(backend/uv.lock)={payload['lockfileSha256']}")
PY
