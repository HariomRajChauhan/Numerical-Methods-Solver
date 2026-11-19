# Raw audit evidence (reproducible)

Everything in this directory is committed so the audit does not depend on `/tmp`
or on a live network. Each file lists its regeneration command below.

| File | What it is |
|---|---|
| `frontend-licenses-runtime.json` | `license-checker-rseidelsohn --production --json --start .` after axe was moved to `devDependencies` (251 packages) |
| `frontend-npm-ls-runtime.json` | `npm ls --omit=dev --all --json` after the move (exit 0, zero `axe-core` entries) |
| `frontend-license-summary.txt` | Derived counts, the two non-normalized identifiers named, and the verbatim `stack-trace@0.0.9` license file |
| `backend-runtime-requirements.txt` | `uv export --frozen --no-dev --no-emit-project` from `backend/uv.lock` (1,202 lines, hashes) |
| `backend-licenses-lockfile.json` | `pip-licenses --format=json --with-urls --with-license-file` from a venv created by `uv sync --frozen --no-dev` |
| `backend-license-summary.txt` | Derived 33-package runtime table from the lockfile venv; no copyleft/commercial hits |
| `compare-icons.mjs` | Dev-only path-data comparison against `lucide-static@1.75.0` |
| `icon-comparison.txt` | Raw exact/normalized path matches (100 project path elements vs 2,403 icons / 8,235 path elements) |
| `icon-comparison-whole.txt` | Raw whole-icon path-set matches: `chevron-down`, `line-dot-bottom-vertical`, `line-dot-left-horizontal`, `minus`, `monitor-stop` |
| `source-serif-google-subset-css.txt` | The Google Fonts CSS that produced the *rejected* processed subset (kept only to document the decision) |
| `network-audit.mjs`, `network-audit-dev.txt` | Phase A dev-server network audit (804 same-origin requests) |
| `network-audit-production.txt` | Production-build (`npm run preview`) audit, added in pre-work |

## Regenerate frontend license evidence

```bash
cd frontend
npm ls --omit=dev --all --json > ../docs/audit-evidence/frontend-npm-ls-runtime.json
npx --yes license-checker-rseidelsohn@5.0.1 --production --json --start . \
  > ../docs/audit-evidence/frontend-licenses-runtime.json
```

Both commands exited `0` with empty stderr. The license tool reports **251**
packages, no MPL-2.0. `npm ls --omit=dev` contains zero occurrences of
`axe-core`. Regenerate `frontend-license-summary.txt` with the same
node script documented in `docs/ownership-audit.md` §A1.

## Regenerate backend license evidence

```bash
# From the repository root. Requires uv (installed in backend/.venv or on PATH).
bash backend/scripts/export-notices.sh
cp /tmp/opencode/nms-backend-notices.*/requirements.txt docs/audit-evidence/backend-runtime-requirements.txt 2>/dev/null || true
```

`backend/scripts/export-notices.sh` creates a **temporary** frozen runtime-only
venv, exports exact hashed requirements, audits licenses, writes
`frontend/src/content/notices-backend.json` (including the sha256 of
`backend/uv.lock`) and removes the temporary venv. The committed evidence files
above were produced in the same run.

## Regenerate icon comparison (dev-only, never part of the build)

```bash
mkdir -p /tmp/opencode/nms-iconcheck
cd /tmp/opencode/nms-iconcheck
npm init -y >/dev/null
npm install lucide-static@1.75.0 >/dev/null
cd /home/hrch/Documents/Coding_Part/Numerical-Methods-Solver
LUCIDE_ICONS_DIR=/tmp/opencode/nms-iconcheck/node_modules/lucide-static/icons \
  node docs/audit-evidence/compare-icons.mjs
```

Matches were found (including five whole icons), so Lucide's ISC notice is
shipped verbatim in `frontend/licenses/lucide-ISC-and-feather-MIT.txt` and
included in the generated third-party notices.

## Source Serif 4 decision (pre-work item 3)

The Google Fonts processed subset was **rejected**. The shipped files are the
**unmodified official WOFF2 releases** from `adobe-fonts/source-serif` (release
branch), so no subsetting or web-conversion was done by this project and the
internal names and Reserved Font Name are untouched.

| File | Upstream URL | SHA-256 | Internal family / version |
|---|---|---|---|
| `frontend/public/fonts/source-serif-4-Regular.woff2` | `https://raw.githubusercontent.com/adobe-fonts/source-serif/release/WOFF2/TTF/SourceSerif4-Regular.ttf.woff2` | `6b053e98f0838afe81f3e784727be4583a7c13bb42f198dc5202ecffee0aaee0` | `Source Serif 4`, `4.005;ADBO;SourceSerif4-Regular;ADOBE` |
| `frontend/public/fonts/source-serif-4-Semibold.woff2` | `https://raw.githubusercontent.com/adobe-fonts/source-serif/release/WOFF2/TTF/SourceSerif4-Semibold.ttf.woff2` | `457a13ac92e977d82e376038a2daac7fdb5433610910bf5787bdf6c1c3781865` | `Source Serif 4 Semibold`, `4.005;ADBO;SourceSerif4-Semibold;ADOBE` |
| `frontend/public/fonts/source-serif-4-Bold.woff2` | `https://raw.githubusercontent.com/adobe-fonts/source-serif/release/WOFF2/TTF/SourceSerif4-Bold.ttf.woff2` | `6d4fd4c0f08798a478fe34aafea9bf5cfa1cbc6ae4b834193febaee74254d10c` | `Source Serif 4`, `4.005;ADBO;SourceSerif4-Bold;ADOBE` |

Copyright in all three: `© 2014 - 2023 Adobe (http://www.adobe.com/), with
Reserved Font Name ‘Source’.` License: SIL OFL 1.1 (name ID 14 →
`http://scripts.sil.org/OFL`); full text in
`frontend/licenses/source-serif-OFL.txt`.

Inter (`frontend/licenses/inter-OFL.txt`, 4.001) and JetBrains Mono
(`frontend/licenses/jetbrains-OFL.txt`, 2.211) keep their shipped internal names
and copyright lines; their full upstream OFL 1.1 texts are committed in
`frontend/licenses/`.
