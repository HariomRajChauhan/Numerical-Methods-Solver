# Phase A — Ownership, Documentation, Licenses and References: Inventory and Audit

Repository: `/home/hrch/Documents/Coding_Part/Numerical-Methods-Solver`
Audit date (last verified): **2026-11-19**
Scope: no UI work. This document records raw evidence only. Unknown facts are listed as owner decisions in §10 and are **not** asserted as fact on any public page.

> Path note: this file is at the repository-root `docs/` path exactly as requested (`docs/ownership-audit.md`). The existing design system document referenced by the brief as "docs/design.md v2" actually lives at `frontend/docs/design.md`. Owner decision O-01 asks where the new docs should be consolidated.

---

## 0. Commit and reproduction evidence

### 0.1 HEAD commit (raw)

Reproduce: `git log -1 --format='%H%n%ad%n%s' --date=iso-strict`

```
d6974670960571941fd0999cbc8d62ff2a797d20
2026-11-06T21:17:07+05:45
small changes that can resolve the error
```

### 0.2 `git show --stat HEAD` (raw)

Reproduce: `git show --stat HEAD | head -60`

```
commit d6974670960571941fd0999cbc8d62ff2a797d20
Author: HariomRajChauhan <chauhanhariomraj7@gmail.com>
Date:   Fri Nov 6 21:17:07 2026 +0545

    small changes that can resolve the error

 .env.example                                       |   3 +-
 README.md                                          |  59 ++++-
 backend/app/core/config.py                         |   3 +-
 backend/tests/test_health.py                       |   6 +
 frontend/.env.example                              |   5 +
 frontend/src/api/client.ts                         |   9 +-
 frontend/src/components/ExportButtons.tsx          |  26 +++
 frontend/src/components/layout/AppLayout.tsx       |   2 +
 .../src/components/layout/ConnectionStatus.tsx     |  73 ++++++
 frontend/src/components/layout/Header.tsx          |   4 +
 frontend/src/components/layout/SidebarChapter.tsx  |   8 +-
 frontend/src/components/layout/SidebarOpenHandle.tsx |   2 +-
 frontend/src/components/layout/ThemeToggle.tsx     |   8 +-
 frontend/src/components/workspace/WorkspaceToolbar.tsx |  30 +++-
 frontend/src/hooks/useBackendConnection.ts         |  27 ++++
 frontend/src/hooks/useMethodMeta.ts                |  34 +-
 frontend/src/pages/MethodSolverPage.tsx            |  18 ++
 frontend/src/store/catalog.ts                      |  11 +
 frontend/src/store/connection.ts                   | 247 +++++++++++++++++++++++++
 frontend/src/store/solver.ts                       |  14 ++
 frontend/src/test/connection.test.ts               | 142 ++++++++++++
 frontend/src/test/export-buttons.test.tsx          |  35 +-
 frontend/src/test/solver.test.ts                   |  60 ++++++-
 23 files changed, 792 insertions(+), 34 deletions(-)
```

### 0.3 Tool versions (raw)

```
$ node --version && npm --version
v26.13.1
12.2.2

$ backend/.venv/bin/python --version
Python 3.14.10

$ /tmp/opencode/nms-audit-phaseA/node_modules/.bin/license-checker-rseidelsohn --version
4.4.2

$ backend/.venv/bin/pip-licenses --version
pip-licenses 5.5.5
```

Audit-only tools were installed **outside** the project runtime: `license-checker-rseidelsohn@5.0.1` into `/tmp/opencode/nms-audit-phaseA` (its CLI reports `4.4.2`); `pip-licenses`, `pipdeptree` and `fonttools[woff]` into `backend/.venv`. No application dependency, lockfile, source map setting, test or route was changed in Phase A.

### 0.4 Raw evidence files

| File | Contents |
|---|---|
| `docs/audit-evidence/frontend-npm-ls-runtime.json` | `npm ls --omit=dev --all --json` **after** moving axe to devDependencies (zero `axe-core` entries) |
| `docs/audit-evidence/frontend-licenses-runtime.json` | `license-checker-rseidelsohn --production --json` after the move (107,079 bytes) |
| `docs/audit-evidence/frontend-license-summary.txt` | derived counts, the two non-normalized identifiers named, verbatim `stack-trace` license |
| `docs/audit-evidence/backend-runtime-requirements.txt` | `uv export --frozen --no-dev --no-emit-project` from the committed `backend/uv.lock` (1,202 lines, hashes) |
| `docs/audit-evidence/backend-licenses-lockfile.json` | `pip-licenses --format=json --with-urls --with-license-file` from a frozen lockfile venv |
| `docs/audit-evidence/backend-license-summary.txt` | derived 33-package runtime license table, no copyleft/commercial hits |
| `docs/audit-evidence/compare-icons.mjs`, `icon-comparison*.txt` | dev-only Lucide path-data comparison script and raw matches |
| `docs/audit-evidence/network-audit-dev.txt`, `network-audit-production.txt` | dev-server and production-preview Playwright network audits |
| `frontend/licenses/*.txt` | verbatim upstream OFL 1.1 texts (Inter, JetBrains Mono, Source Serif 4) and Lucide ISC + Feather MIT text |
| `/tmp/opencode/nms-audit-phaseA/content-theory-extract.txt` | 84 extracted theory/summary prose blocks with `file:line` (Phase A only) |
| `/tmp/opencode/nms-audit-phaseA/probe_*.out` | raw bodies of `/docs`, `/redoc`, `/openapi.json`, `/api/health` probes (Phase A only) |

Phase A's original `/tmp` paths are kept above for historical traceability, but
all values used in later phases are reproducible from the committed files,
using the commands in `docs/audit-evidence/README.md`.

---

## A1. Frontend runtime dependencies and licenses

### Commands (reproducible)

```
cd frontend && npm ls --omit=dev --all --json
cd frontend && /tmp/opencode/nms-audit-phaseA/node_modules/.bin/license-checker-rseidelsohn --production --json --start .
```

Both exited `0` with empty stderr. The license tool found **254 packages** in the production graph.

### Raw measured output — license identifier distribution

```
package count: 254
--- license identifiers (count) ---
 187 MIT
  28 ISC
  21 BSD-3-Clause
   6 BSD-2-Clause
   3 Apache-2.0
   2 MPL-2.0
   1 (MIT OR Apache-2.0)
   1 Unlicense
   1 Zlib
   1 UNLICENSED
   1 BlueOak-1.0.0
   1 MIT*
   1 0BSD
```

### Raw measured output — direct runtime dependencies (from `package.json`)

```
| Package | Version | License | Publisher | License file present |
|---|---|---|---|---|
| katex@0.19.0 | MIT |  | yes |
| mathjs@15.2.0 | Apache-2.0 | Jos de Jong | yes |
| plotly.js@4.1.2 | MIT | Plotly, Inc. | yes |
| react@19.3.1 | MIT |  | yes |
| react-dom@19.3.1 | MIT |  | yes |
| react-plotly.js@4.1.0 | MIT | Plotly, Inc. | yes |
| react-router-dom@7.18.4 | MIT | Remix Software | yes |
| zustand@5.0.15 | MIT | Paul Henschel | yes |
| @axe-core/playwright@4.14.0 | MPL-2.0 |  | yes |
```

`@axe-core/playwright` is listed under `dependencies` in `frontend/package.json:17`, so the production tool counts it as runtime. Code inspection shows it is used **only** by an e2e test:

```
$ grep -rn "@axe-core/playwright\|axe-core" src --include='*.ts' --include='*.tsx'
src/test/e2e/style-audit.spec.ts:3:import AxeBuilder from '@axe-core/playwright';
```

`@axe-core/playwright@4.14.0` → `axe-core@4.14.0` + `playwright-core@1.64.1` (raw `npm ls` excerpt):

```
"@axe-core/playwright": {
  "version": "4.14.0",
  "resolved": "https://registry.npmjs.org/@axe-core/playwright/-/playwright-4.14.0.tgz",
  "overridden": false,
  "dependencies": {
    "axe-core": { "version": "4.14.0", ... },
    "playwright-core": { "version": "1.64.1", ... }
  }
}
```

`UNLICENSED` is the project's own private package `nms-frontend@0.1.0`, not a third party. `MIT*` for `stack-trace@0.0.9` is the license tool's guess label; its `License` file contains verbatim MIT text with `Copyright (c) 2011 Felix Geisendörfer (felix@debuggable.com)` — verified, permissive. Both are named explicitly in `docs/audit-evidence/frontend-license-summary.txt`; the project package is excluded from third-party notices by name and its own license is declared as `UNLICENSED` in `frontend/package.json` (which is already `"private": true`).

### Pre-work resolution (2026-11-19): MPL-2.0 removed from runtime tree

`npm install --save-dev @axe-core/playwright@^4.14.0` moved both
`@axe-core/playwright` and its `axe-core` dependency out of `dependencies`.
Raw re-run (exit `0`, empty stderr; full JSON in `docs/audit-evidence/`):

```
$ cd frontend && npm ls --omit=dev --all --json | grep -c axe-core
0

$ license-checker-rseidelsohn --production --json --start .
package count: 251
 187 MIT
  28 ISC
  21 BSD-3-Clause
   6 BSD-2-Clause
   2 Apache-2.0
   1 (MIT OR Apache-2.0)
   1 Unlicense
   1 Zlib
   1 UNLICENSED   (nms-frontend@0.1.0 — the project itself)
   1 BlueOak-1.0.0
   1 MIT*         (stack-trace@0.0.9 — verbatim MIT, copyright Felix Geisendörfer)
   1 0BSD
MPL-2.0: none
```

Note: a case-insensitive `GPL` regex also matches `comPLex.js@2.4.3`; that
package is MIT and is a documented false positive in the summary file.

---

## A2. Backend runtime dependencies and licenses

### Commands (reproducible)

```
cd backend && .venv/bin/pip install pip-licenses pipdeptree
cd backend && .venv/bin/pip-licenses --format=json --with-urls --with-license-file
cd backend && .venv/bin/pipdeptree --packages fastapi,'uvicorn[standard]',pydantic,pydantic-settings,numpy,scipy,sympy,slowapi,reportlab
```

`pip-licenses` listed **49 installed distributions** (including dev tools). Runtime roots were taken from `backend/pyproject.toml:6-16` (raw):

```
fastapi>=0.115
uvicorn[standard]>=0.30
pydantic>=2.7
pydantic-settings>=2.3
numpy>=1.26
scipy>=1.13
sympy>=1.12
slowapi>=0.1.9
reportlab>=4.2
```

The runtime closure is **33 packages**, computed from the raw `pipdeptree` output (abridged here; full output was captured in the shell log):

```
fastapi==0.162.0
├── annotated-doc [>=0.0.2] 0.0.5
├── opentelemetry-api [>=1.44.0] 1.45.1 → typing_extensions 4.16.0
├── pydantic [>=2.9.0] 2.14.1 → annotated-types 0.8.0, pydantic_core 2.50.1, typing-inspection 0.4.4, typing_extensions 4.16.0
├── starlette [>=0.46.0] 1.10.0 → anyio 4.15.1 → idna 3.20, typing_extensions 4.16.0
├── typing_extensions 4.16.0
└── typing-inspection 0.4.4
pydantic-settings==2.16.1 → pydantic, python-dotenv 1.2.4, typing_extensions, typing-inspection
reportlab==5.1.0 → charset-normalizer 3.5.2, pillow 13.0.0
scipy==1.18.1 → numpy [>=2.0.0,<2.8] 2.5.4
slowapi==0.1.10 → limits 5.8.0 → Deprecated 3.0.0 → wrapt 2.5.1; packaging 26.3; typing_extensions
sympy==1.14.0 → mpmath [>=1.1.0,<1.4] 1.3.0
uvicorn==0.54.0 → click 8.5.0, h11 0.16.0, httptools 0.9.0 (extra: standard),
                   python-dotenv 1.2.4, PyYAML 6.0.3, uvloop 0.23.0,
                   watchfiles 1.3.0 → anyio 4.15.1, websockets 17.3
```

### Measured runtime license table (from the raw pip-licenses JSON)

| Package | Version | License (pip-licenses) | URL |
|---|---|---|---|
| annotated-doc | 0.0.5 | MIT | https://github.com/fastapi/annotated-doc |
| annotated-types | 0.8.0 | MIT | https://github.com/annotated-types/annotated-types |
| anyio | 4.15.1 | MIT | https://anyio.readthedocs.io/en/stable/versionhistory.html |
| charset-normalizer | 3.5.2 | MIT | https://github.com/jawah/charset_normalizer/blob/master/CHANGELOG.md |
| click | 8.5.0 | BSD-3-Clause | https://github.com/pallets/click/ |
| Deprecated | 3.0.0 | MIT | https://github.com/laurent-laporte-pro/deprecated |
| fastapi | 0.162.0 | MIT | https://github.com/fastapi/fastapi |
| h11 | 0.16.0 | MIT License | https://github.com/python-hyper/h11 |
| httptools | 0.9.0 | MIT | https://github.com/MagicStack/httptools |
| idna | 3.20 | BSD-3-Clause | https://github.com/kjd/idna |
| limits | 5.8.0 | MIT | https://limits.readthedocs.org |
| mpmath | 1.3.0 | BSD License | http://mpmath.org/ |
| numpy | 2.5.4 | BSD-3-Clause AND 0BSD AND MIT AND Zlib AND CC0-1.0 | https://numpy.org |
| opentelemetry-api | 1.45.1 | Apache-2.0 | https://github.com/open-telemetry/opentelemetry-python/tree/main/opentelemetry-api |
| packaging | 26.3 | Apache-2.0 OR BSD-2-Clause | https://github.com/pypa/packaging |
| pillow | 13.0.0 | MIT-CMU | https://python-pillow.org |
| pydantic | 2.14.1 | MIT | https://github.com/pydantic/pydantic |
| pydantic-settings | 2.16.1 | MIT | https://github.com/pydantic/pydantic-settings |
| pydantic_core | 2.50.1 | MIT | https://github.com/pydantic |
| python-dotenv | 1.2.4 | BSD-3-Clause | https://github.com/theskumar/python-dotenv |
| PyYAML | 6.0.3 | MIT License | https://pyyaml.org/ |
| reportlab | 5.1.0 | BSD License | https://www.reportlab.com/ |
| scipy | 1.18.1 | BSD License | https://scipy.org/ |
| slowapi | 0.1.10 | MIT License | https://github.com/laurents/slowapi |
| starlette | 1.10.0 | BSD-3-Clause | https://github.com/Kludex/starlette |
| sympy | 1.14.0 | BSD License | https://sympy.org |
| typing-inspection | 0.4.4 | MIT | https://github.com/pydantic/typing-inspection |
| typing_extensions | 4.16.0 | PSF-2.0 | https://github.com/python/typing_extensions |
| uvicorn | 0.54.0 | BSD-3-Clause | https://uvicorn.dev/ |
| uvloop | 0.23.0 | Apache Software License; MIT License | (tool reported UNKNOWN) |
| watchfiles | 1.3.0 | MIT License | https://github.com/samuelcolvin/watchfiles |
| websockets | 17.3 | BSD-3-Clause | https://github.com/python-websockets/websockets |
| wrapt | 2.5.1 | BSD-2-Clause | https://github.com/GrahamDumpleton/wrapt |

`nms-backend@0.1.0` reported `UNKNOWN` by pip-licenses: this is the project's own package (no `license` field in `pyproject.toml`), not a third party. `certifi` and `pathspec` (MPL-2.0) are installed in the venv but are **dev-only** (via `httpx`/`mypy`) and are **not** in the runtime closure above.

**Phase A state:** no backend lockfile existed. **Pre-work resolution:** `backend/uv.lock` is now committed (487,441 bytes, sha256 `3c7c428a9bc109f1666413e6319bf3edf4944e13b368673847f37417f3187c0f`, 53 resolved packages). `backend/scripts/export-notices.sh` creates a throwaway `uv sync --frozen --no-dev` venv, exports hashed runtime requirements and audits it with `pip-licenses`; the exact 33-package runtime table (fastapi 0.165.0, numpy 2.5.5, scipy 1.18.1, sympy 1.14.0, pydantic 2.14.3, …) is in `docs/audit-evidence/backend-license-summary.txt`. No copyleft/commercial hits. No dev tool (e.g. pytest) leaks into the frozen runtime venv. The generated `frontend/src/content/notices-backend.json` embeds the lockfile sha256 so `check:licenses` can detect a stale export.

---

## A3. Fonts, icons, palettes and images actually shipped

### Raw commands and output

```
$ cd frontend && find public -type f | sort
public/apple-touch-icon.png  8220 bytes
public/favicon-32.png        1183 bytes
public/favicon.svg            614 bytes
public/fonts/inter-latin.woff2     48256 bytes
public/fonts/jetbrains-mono-latin.woff2 31432 bytes
public/icon-192.png          9013 bytes
public/icon-512.png         30356 bytes
public/og-image.png        138675 bytes
public/robots.txt             117 bytes
public/site.webmanifest      1353 bytes
```

```
$ fc-scan --format '%{family}\n%{style}\n...' frontend/public/fonts/*.woff2
Inter / Regular, Thin, ExtraLight, Light, Medium, SemiBold, Bold, ExtraBold, Black
JetBrains Mono / Regular, Medium, Bold, ExtraBold
```

```
$ fontTools name-table dump (raw)
=== inter-latin.woff2 ===
  nameID  0: Copyright 2016 The Inter Project Authors (https://github.com/rsms/inter)
  nameID  1: Inter
  nameID  3: 4.001;RSMS;Inter-Regular
  nameID  5: Version 4.001;git-66647c0bb
  nameID 14: https://openfontlicense.org
=== jetbrains-mono-latin.woff2 ===
  nameID  0: Copyright 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono)
  nameID  1: JetBrains Mono
  nameID  3: 2.211;JB;JetBrainsMono-Regular
  nameID  5: Version 2.211
  nameID 14: https://scripts.sil.org/OFL
```

KaTeX ships its own fonts into `dist/assets/KaTeX_*` (woff2/woff/ttf). Raw first lines of `frontend/node_modules/katex/LICENSE`:

```
The MIT License (MIT)

Copyright (c) 2013-2020 Khan Academy and other contributors
```

### Verified asset table

| Asset | Name / source | Version (verified) | Author / copyright | License | License file found? |
|---|---|---|---|---|---|
| `public/fonts/inter-latin.woff2` | Inter (variable, latin subset) | 4.001 (`git-66647c0bb`) | Copyright 2016 The Inter Project Authors (`https://github.com/rsms/inter`) | SIL OFL 1.1 (name ID 14 → `https://openfontlicense.org`) | **No** full OFL text in repo or package directory |
| `public/fonts/jetbrains-mono-latin.woff2` | JetBrains Mono (variable, latin subset) | 2.211 | Copyright 2020 The JetBrains Mono Project Authors (`https://github.com/JetBrains/JetBrainsMono`) | SIL OFL 1.1 (name ID 14 → `https://scripts.sil.org/OFL`) | **No** full OFL text in repo or package directory |
| KaTeX fonts in `dist/assets/KaTeX_*` | KaTeX | 0.19.0 (from lockfile/npm ls) | Khan Academy and other contributors | MIT | Yes: `frontend/node_modules/katex/LICENSE` |
| Icons in `frontend/src/components/ui/Icon.tsx` | First-party dependency-free inline SVG set (all `<svg>` markup is in this one file plus `HomePage.tsx`) | n/a | Project-repo authored; no third-party attribution found | Project's own (covered by site license) — owner to confirm | n/a (first party) |
| Plot colours | Okabe–Ito colour-blind-safe palette in `frontend/src/design/plotTheme.ts:10-20` | n/a | Source cited in code comment: `https://jfly.uni-koeln.de/color/`; Phase C citation given as Okabe & Ito (2008) | Palette values are published factual colour choices; **no licence file exists** for a colour palette | n/a |
| `favicon.svg`, `favicon-32.png`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `og-image.png` | First-party brand assets in `public/` | n/a | Not attributed in repo | Project's own — owner to confirm | n/a (first party) |

### Discrepancies found (truthfulness checks)

1. **Lucide icons are NOT used as a dependency.** `grep -rni lucide src package.json index.html` returned no matches. Design system §5.5 said "One outline icon set (Lucide)"; the implementation is a hand-written inline SVG component. **Pre-work resolution:** `frontend/docs/design.md` §5.5 now describes the first-party inline SVG set; Lucide is no longer a planned reference. A dev-only comparison against `lucide-static@1.75.0` (2,403 icons, 8,235 path elements; 100 project path elements) nevertheless found exact matches including five whole icons (`chevron-down`, `line-dot-bottom-vertical`, `line-dot-left-horizontal`, `minus`, `monitor-stop`). Per owner instruction, Lucide's ISC notice (plus the Feather-derived MIT notice bundled in the same upstream LICENSE file) is shipped in `frontend/licenses/lucide-ISC-and-feather-MIT.txt` and in the generated notices. Raw output: `docs/audit-evidence/icon-comparison*.txt`.
2. **Source Serif 4 was NOT shipped.** `tokens.css:9-10` declares `"Source Serif 4", "Newsreader", ui-serif, Georgia, serif`; no Source Serif file existed in `public/` or `src/`. **Pre-work resolution:** three **unmodified official Adobe WOFF2** files (Regular 4.005, Semibold 4.005, Bold 4.005) are in `frontend/public/fonts/` with `@font-face` rules in `src/index.css`. The processed Google Fonts subset was rejected in favour of the upstream release; its internal names, copyright line with Reserved Font Name 'Source', and OFL name ID 14 are unchanged. Source URLs, SHA-256 hashes and metadata are in `docs/audit-evidence/README.md`. Not preloaded: only the Paper theme requests them (`font-display: swap`).
3. **Okabe–Ito claim is partly custom.** Verified hex values: blue `#0072B2`, orange `#E69F00`, green `#009E73`, yellow `#F0E442`, sky `#56B4E9`, vermillion `#D55E00`, purple `#CC79A7` are the canonical published hues. `grey: #64748B` and `ink: #111827` are project substitutions for the palette's black (documented in the code comment at lines 7-8). Phase C copy must not call those two values canonical.
4. **No license text files** for Inter or JetBrains Mono were found anywhere outside `node_modules` in Phase A. **Pre-work resolution:** verbatim upstream OFL 1.1 texts are committed at `frontend/licenses/inter-OFL.txt` (copyright 2016 The Inter Project Authors, version 4.001), `frontend/licenses/jetbrains-OFL.txt` (copyright 2020 The JetBrains Mono Project Authors, version 2.211) and `frontend/licenses/source-serif-OFL.txt` (copyright 2014–2023 Adobe, version 4.005). All three contain the full `SIL OPEN FONT LICENSE Version 1.1` body.

---

## A4. Copyleft or unknown licenses

### Raw scans

```
$ Frontend production graph, regex GPL|AGPL|LGPL|SSPL|Commons Clause|Elastic License|BUSL|commercial
hits: 0

$ Backend installed distributions, same regex
hits: 0
```

### Packages needing action

| Package | Version | License | Pulled in by | Assessment / action |
|---|---|---|---|---|
| `@axe-core/playwright` | 4.14.0 | MPL-2.0 | Was a direct entry in `frontend/package.json:17` | **Resolved in pre-work:** moved to `devDependencies`; no MPL-2.0 remains in the runtime tree. Test file unchanged. |
| `axe-core` | 4.14.0 | MPL-2.0 | `@axe-core/playwright` | **Resolved in pre-work:** follows its parent out of the runtime tree (`npm ls --omit=dev` count 0). |
| `nms-frontend` | 0.1.0 | UNLICENSED | Project itself (`"private": true`) | Not third party. Phase B sets the site license mode and adds root `LICENSE`/`NOTICE`. |
| `nms-backend` | 0.1.0 | UNKNOWN (pip-licenses) | Project itself | Add a `license` field or document "All rights reserved" in Phase B root `LICENSE`. |
| `stack-trace` | 0.0.9 | `MIT*` (tool guess) | Plotly.js transitive | Verified verbatim MIT text with copyright notice. No action; include full text in notices. |
| `numpy` | 2.5.4 | `BSD-3-Clause AND 0BSD AND MIT AND Zlib AND CC0-1.0` | Direct backend runtime dep | Multi-licensed bundled wheels. Not copyleft; notices must preserve all sub-licenses. |
| `uvloop` | 0.23.0 | `Apache Software License; MIT License` (URL reported UNKNOWN by tool) | `uvicorn[standard]` | Dual permissive; use the package's own license files in notices. |
| Inter / JetBrains Mono files | 4.001 / 2.211 | SIL OFL 1.1 | Manually placed in `public/fonts/` | Permissive with attribution + license-text requirement. **Resolved:** full OFL text committed in `frontend/licenses/`; Phase B notices copy it verbatim. Font name tables intact. |
| Source Serif 4 (3 official files) | 4.005 | SIL OFL 1.1 | `adobe-fonts/source-serif` release, unmodified | Permissive with attribution + license-text requirement; Reserved Font Name 'Source' unchanged because no modification was made. Full OFL text committed; source URLs and checksums recorded. |
| Lucide icon paths | 1.75.0 (comparison only) | ISC (+ MIT for Feather-derived icons) | Dev-only comparison found matching inline path data | **Resolved:** verbatim upstream LICENSE committed in `frontend/licenses/lucide-ISC-and-feather-MIT.txt` and included in notices. Lucide is not a runtime dependency. |

No GPL, AGPL, LGPL, SSPL, commercial, Commons Clause, Elastic License or BUSL license was found in either runtime set. This is a measured result from the two raw scans above, not an assumption.

---

## A5. Network audit (Playwright)

### Reproducible harness

Script: `/tmp/opencode/nms-audit-phaseA/network-audit.mjs`; full output: `/tmp/opencode/nms-audit-phaseA/network-audit.txt`.
Run from `frontend/`: `node /tmp/opencode/nms-audit-phaseA/network-audit.mjs`.
Loads `/` and `/methods/bisection` in Light, Paper and Dark at 1366×768 and 390×844, recording every `request`, `requestfailed` and `console` error. Docs pages are not yet implemented and were not probed (they are in scope for Phase D/G).

### Raw output (abridged only in the long URL list; counts and conclusions verbatim)

```
NAV theme=light size=1366 path=/ status=200
NAV theme=light size=1366 path=/methods/bisection status=200
NAV theme=paper size=1366 path=/ status=200
NAV theme=paper size=1366 path=/methods/bisection status=200
NAV theme=dark size=1366 path=/ status=200
NAV theme=dark size=1366 path=/methods/bisection status=200
NAV theme=light size=390 path=/ status=200
NAV theme=light size=390 path=/methods/bisection status=200
NAV theme=paper size=390 path=/ status=200
NAV theme=paper size=390 path=/methods/bisection status=200
NAV theme=dark size=390 path=/ status=200
NAV theme=dark size=390 path=/methods/bisection status=200

=== REQUEST ORIGINS (count) ===
  804 http://localhost:5173

=== NON-SAME-ORIGIN REQUESTS (excluding data:/blob:) ===
(none)

=== CONSOLE ERRORS ===
(none)

=== FAILED REQUESTS ===
(none)
```

Unique non-page request paths observed (all on the single origin): `/api/health`, `/api/methods`, `/api/methods/bisection`, `/fonts/inter-latin.woff2`, `/fonts/jetbrains-mono-latin.woff2`, Vite client/module URLs under `/@vite/*`, `/src/*` and `/node_modules/.vite/deps/*`. Full list is in the raw output file.

**Conclusion:** all 804 requests were same-origin (`http://localhost:5173`). No analytics, trackers, remote fonts, CDNs, cookies or third-party scripts were requested by the app's own pages. This is a dev-server run; production is expected to remain same-origin because `frontend/nginx.conf:13-19` proxies `/api/` to the backend. Exception to re-check in production: the FastAPI `/docs` and `/redoc` pages (A9) do reference `https://cdn.jsdelivr.net` if reached directly on the backend port.

### Pre-work resolution: production build (`npm run build && npm run preview`)

Reproduce (from repo root, backend on `:8000`):

```
cd frontend && npm run build
cd frontend && npm run preview -- --host 127.0.0.1 --port 4173
cd .. && BASE=http://127.0.0.1:4173 node docs/audit-evidence/network-audit-production.mjs
```

Raw output is in `docs/audit-evidence/network-audit-production.txt`; the harness is
`docs/audit-evidence/network-audit-production.mjs`. Measured counts:

```
NAV theme=light  size=1366 path=/                    status=200 requests=11
NAV theme=light  size=1366 path=/methods/bisection   status=200 requests=13
NAV theme=paper  size=1366 path=/                    status=200 requests=13
NAV theme=paper  size=1366 path=/methods/bisection   status=200 requests=15
NAV theme=dark   size=1366 path=/                    status=200 requests=11
NAV theme=dark   size=1366 path=/methods/bisection   status=200 requests=13
... same counts at 390x844 ...
TOTAL 152

=== REQUEST ORIGINS (count) ===
  152 http://127.0.0.1:4173

=== NON-SAME-ORIGIN REQUESTS (excluding data:/blob:) ===
(none)
=== CONSOLE ERRORS === (none)
=== FAILED REQUESTS === (none)
```

Home page: **11** requests (Light/Dark), **13** (Paper, self-hosted serif).
Solver page: **13** (Light/Dark), **15** (Paper). All **152** requests across
the 12 navs went to the single preview origin. Unique URLs are built assets,
`/fonts/*` and `/api/*` only. The docs pages required by pre-work item 3 do not
exist yet; `/docs` is reserved for the Phase D frontend hub and will be added to
this audit when implemented.

---

## A6. Browser storage audit

### Raw command and output

```
$ grep -rnE "localStorage|sessionStorage|indexedDB|document\.cookie|Cookies\." src --include='*.ts' --include='*.tsx'
src/components/fields/useKeypadInput.ts:10:/** Default localStorage key: shared show/hide preference for expression keypads. */
src/components/fields/useKeypadInput.ts:17:    return window.localStorage.getItem(storageKey) === "1";
src/components/fields/useKeypadInput.ts:25:    window.localStorage.setItem(storageKey, open ? "1" : "0");
src/pages/MethodSolverPage.tsx:84:      const stored = Number(window.localStorage.getItem(INPUT_WIDTH_KEY));
src/pages/MethodSolverPage.tsx:135:      window.localStorage.setItem(INPUT_WIDTH_KEY, String(Math.round(inputWidth)));
src/store/sidebar.ts:25:    const raw = localStorage.getItem(STORAGE_KEY);
src/store/sidebar.ts:40:    const raw = localStorage.getItem(STORAGE_KEY);
... (test-only matches in src/test/* omitted)

$ grep -rn "sessionStorage\|indexedDB\|document.cookie" src
(no output)

$ grep -rhoE 'nms[.-][A-Za-z0-9_.-]+' src --include='*.ts' --include='*.tsx' | sort -u
nms.keypad.numeric.open
nms.keypad.open
nms-plot
nms-sidebar
nms-theme
nms.workspace.input-width
```

`nms-plot` is a class/id label in the Plotly container, not a storage key.

### Every key written by app code

| Key | Where | Value / format | Purpose | Lifetime |
|---|---|---|---|---|
| `nms.keypad.open` | `useKeypadInput.ts:11,25`; `BasicField.tsx`, `FunctionField.tsx` | `"1"` / `"0"` | Remember whether the expression keypad is shown | Until cleared; no expiry |
| `nms.keypad.numeric.open` | `useKeypadInput.ts:13`; `MatrixInput.tsx`, `ListField.tsx` | `"1"` / `"0"` | Remember whether the numeric keypad is shown | Until cleared; no expiry |
| `nms.workspace.input-width` | `MethodSolverPage.tsx:84,135` | decimal string (px) | Remember the dragged input/result divider width | Until cleared; no expiry |
| `nms-sidebar` | `store/sidebar.ts:7,76-138` (zustand `persist`) | JSON `{state:{mode,width,autoCollapse,pinned,recent[],favorites[],focusMode},version}` | Sidebar mode/width, recent method ids, favourites, focus mode | Until cleared; no expiry |
| `nms-theme` | `store/theme.ts:48-77` (zustand `persist`) | JSON `{state:{mode},version}` | Light/Paper/Dark/System preference | Until cleared; no expiry |

**No `sessionStorage`, no IndexedDB, no cookies** are written by application code (empty grep above). Shared solver inputs are also carried in the **URL query string** (`src/utils/shareState.ts`), which is browser history rather than storage; the server may still see it in the request line (see A7/A9).

---

## A7. Server data audit

### Raw code evidence

```
$ cd backend && grep -rnE "logging|logger|log\(|print\(|Request|client\.host|X-Forwarded|slowapi|Limiter|allow_origins|CORS|docs_url|redoc_url|openapi_url|rate_limit" app --include='*.py'
... (selected lines)
app/core/errors.py:18:logger = logging.getLogger("nms.errors")
app/core/errors.py:129:    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
app/core/rate_limit.py:14:limiter = Limiter(key_func=get_remote_address)
app/core/rate_limit.py:19:    return f"{get_settings().rate_limit_per_minute}/minute"
app/main.py:43-49: CORSMiddleware(allow_origins=settings.cors_origin_list, allow_credentials=True,
                                allow_methods=["*"], allow_headers=["*"])

$ grep -rnE "open\(|\.write\(|sqlite|database|redis|s3|boto|mkdir|tempfile" backend/app --include='*.py'
(no output)

$ grep -nE ': (str|int|float|bool|list)' backend/app/core/config.py
13: app_name, 14: app_version, 15: api_prefix, 16: debug=False,
18-22: cors_origins (localhost:5173/3000 + https://nms.hariomchauhan.com.np),
24: rate_limit_per_minute=60, 27: solver_timeout_seconds=10.0,
28: max_iterations_limit=10_000, 29: max_matrix_size=50
```

Request handling (`backend/app/api/solve.py:91-...`, `export.py:32-57`): solver inputs arrive as JSON request bodies (`PayloadBody`), are validated, executed in a `ThreadPoolExecutor(max_workers=4)`, and returned in the response or embedded in a generated PDF/CSV byte string. No database or file write exists in the app code.

### What is known

- **Processed:** user expressions/matrices/tables (POST bodies) on `/api/solve` and `/api/export`; `method_id` in the path.
- **Rate limiting:** `slowapi` `Limiter(key_func=get_remote_address)` → the client IP is read per request to key an in-memory counter (60/minute by default in `.env.example:12`). No `storage_uri`/Redis/DB is configured, so counters live only in the backend process memory and disappear on restart. Request bodies are not part of the rate-limit key.
- **Application logging:** exactly one call, `logger.exception("Unhandled error on %s %s", request.method, request.url.path)` — method and path only, no body, no IP, no inputs. It fires only on unhandled exceptions.
- **Proxy:** `frontend/nginx.conf:15-18` sets `X-Real-IP`, `X-Forwarded-For`, `X-Forwarded-Proto`; uvicorn runs with `--proxy-headers --forwarded-allow-ips *` (`backend/Dockerfile:23`), so forwarded IP headers are trusted from any source.
- **CORS defaults:** include localhost origins and the production origin; `allow_credentials=True`, all methods and headers allowed (not yet restricted to production only — Phase F).

### What is not known (owner confirmation required)

- `[OWNER: confirm]` The repo `nginx.conf` does **not** set a custom `log_format` and does **not** disable `access_log`. nginx's default `combined` format logs `$remote_addr` and the full `$request` line, which includes the query string used by shareable-URL inputs. Whether the production host overrides this, and the retention period, are outside the repo.
- `[OWNER: confirm]` The hosting platform (Render/Cloudflare per `.env.example:8`) may keep its own access logs, WAF logs and rate-limit telemetry with unknown retention.
- `[OWNER: confirm]` Uvicorn's default access log is not disabled in the repo; its default format includes the request line with query string. Confirm the production launch flags/log settings.
- No account system, no user IDs, no email collection exist in code — this is a measured statement about the current code, not a platform-level guarantee.

---

## A8. Content audit (possible copied prose)

### Method

All `MethodMeta.theory`, `MethodMeta.summary`, `SolveResponse.description` and `note` string literals in `backend/app/solvers/**/*.py` were extracted with Python's `ast` (84 blocks, raw file `/tmp/opencode/nms-audit-phaseA/content-theory-extract.txt`). UI prose was checked in `index.html`, `frontend/src/pages/*`, `frontend/src/components/**`, `README.md` and `public/site.webmanifest`.

### Result

No passage was found that is demonstrably verbatim-copied from a specific textbook or website: no source text was supplied for comparison and none was fetched, so a positive claim cannot honestly be made. The prose is original explanatory writing in a conventional textbook register. The passages below are listed for **owner review** because their phrasing or content closely tracks standard course-book formulations; they are not asserted to be copied.

| File:line | Field | Reason for owner review |
|---|---|---|
| `backend/app/solvers/ch1_nonlinear/bisection.py:68` | theory | "By the Intermediate Value Theorem a root lies somewhere in between" — ubiquitous textbook phrasing. |
| `backend/app/solvers/ch1_nonlinear/errors_accuracy.py:77` | theory | The `0.5 × 10^(2-n) percent` significant-digit criterion and "Numerical answers are always approximate" are standard course formulations (cf. the listed course references). |
| `backend/app/solvers/ch1_nonlinear/fixed_point.py:64` | theory | Contraction-mapping explanation follows the common textbook sequence (MVT → `|g'| < 1`). |
| `backend/app/solvers/ch2_linear/gauss_elimination.py:62` | theory | "elementary row operation … leaves the solution set unchanged" and pivot-amplification wording are common textbook phrasing. |
| `backend/app/solvers/ch2_linear/jacobi.py:71`, `gauss_seidel.py:71` | theory | Spectral-radius convergence criteria and diagonal-dominance statements mirror standard course text. |
| `backend/app/solvers/ch3_interpolation/bessel.py:65`, `stirling.py` | theory | Central-difference formula descriptions follow classical interpolation texts. |
| `frontend/index.html:6-9, 26-29` and `frontend/public/site.webmanifest:4` | UI metadata | Text says "ENSH 252, IOE" — an institutional abbreviation. This is a topic-coverage description, but the owner must confirm the affiliation wording (O-08) before publication. |
| `frontend/src/pages/AboutPage.tsx` (whole page) | UI prose | Mission/coverage claims must be re-verified against the catalogue in Phase E; no testimonials, awards or "trusted by" claims are present today. |

No fabricated statistics, testimonials, awards, benchmarks or "trusted by" claims were found. No chapter/page/edition-specific citations were found in the Theory text; book-level citations will be added in Phase C.

---

## A9. Production exposure audit

### Source maps — raw

```
$ cd frontend && find dist -name '*.map' -print | wc -l
0
$ grep -rl "sourceMappingURL" dist --include='*.js' --include='*.css' --include='*.html' | wc -l
0
```

`vite.config.ts:28-43` sets no `build.sourcemap`, so Vite's default (disabled) applies. **Result: no source maps published in the existing `dist/`.**

### FastAPI docs endpoints — raw (`curl` against the running backend on 127.0.0.1:8000)

```
--- GET /docs ---
status=200 content_type=text/html; charset=utf-8 size=1023

    <!DOCTYPE html>
    <html>
    <head>
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <link type="text/css" rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swag
--- GET /redoc ---
status=200 content_type=text/html; charset=utf-8 size=905

    <!DOCTYPE html>
    <html>
    <head>
    <title>Numerical Methods Solver - ReDoc</title>
    <!-- needed for adaptive design -->
    <meta charset="utf-8"/>
    <meta name="viewport" content="wi
--- GET /openapi.json ---
status=200 content_type=application/json size=10185
{"openapi":"3.1.0","info":{"title":"Numerical Methods Solver","version":"0.1.0"},"paths":{"/api/health":{"get":{"tags":["health"],"summary":"Health","description":"Liveness/readiness probe used by doc
--- GET /api/health ---
status=200 content_type=application/json size=70
{"status":"ok","service":"Numerical Methods Solver","version":"0.1.0"}
```

Cause: `FastAPI(...)` is constructed with no `docs_url=None`, `redoc_url=None` or `openapi_url=None` (`backend/app/main.py:36-41`). The Swagger UI / ReDoc HTML loads styles/scripts from `https://cdn.jsdelivr.net` — a third-party CDN if those pages are reached. `docker-compose.yml:5-6` publishes the backend on host port `8000`. Phase F must disable or protect these in production.

### CORS — raw

```
$ curl -s -D - -o /dev/null -H 'Origin: https://evil.example' http://127.0.0.1:8000/api/methods | grep -iE '^HTTP|access-control|x-content|referrer|strict-transport|content-security'
HTTP/1.1 200 OK
access-control-allow-credentials: true

$ curl -s -D - -o /dev/null -H 'Origin: https://nms.hariomchauhan.com.np' http://127.0.0.1:8000/api/methods | grep -iE '^HTTP|access-control'
HTTP/1.1 200 OK
access-control-allow-credentials: true
access-control-allow-origin: https://nms.hariomchauhan.com.np
```

An unlisted origin does **not** get `access-control-allow-origin`, so browsers block it; however the default allow-list still contains localhost origins (`.env.example:9`, `config.py:18-22`, `docker-compose.yml:9`). No `Content-Security-Policy`, `X-Content-Type-Options`, `Referrer-Policy`, `frame-ancestors` or `Strict-Transport-Security` headers are set by the backend or `frontend/nginx.conf` (Phase F item).

### `.env` values and secrets in `dist/` — raw

```
$ node <scan of .env values vs all dist text files, length >= 8, non-numeric>
API_PREFIX: SKIP (len=4, numeric=false)
CORS_ORIGINS: len=87 NO MATCH
RATE_LIMIT_PER_MINUTE: SKIP (len=2, numeric=true)
SOLVER_TIMEOUT_SECONDS: SKIP (len=2, numeric=true)
MAX_ITERATIONS_LIMIT: SKIP (len=5, numeric=true)
MAX_MATRIX_SIZE: SKIP (len=2, numeric=true)
VITE_API_BASE_URL: SKIP (len=0, numeric=false)

$ for pat in 'AKIA[0-9A-Z]{16}' 'sk-[A-Za-z0-9]{20,}' 'ghp_[A-Za-z0-9]{20,}' '-----BEGIN [A-Z ]*PRIVATE KEY-----' 'password[[:space:]]*[:=]' 'api[_-]?key[[:space:]]*[:=]'; do ...; done
AKIA[0-9A-Z]{16}                              0
sk-[A-Za-z0-9]{20,}                           0
ghp_[A-Za-z0-9]{20,}                          0
-----BEGIN [A-Z ]*PRIVATE KEY-----            0
password[[:space:]]*[:=]                      1
api[_-]?key[[:space:]]*[:=]                   0

$ grep -rEio '.{80}password[[:space:]]*[:=].{80}' dist --include='*.js'
dist/assets/vendor-D3C-FtL9.js:r={color:!0,date:!0,datetime:!0,"datetime-local":!0,email:!0,month:!0,number:!0,password:!0,range:!0,search:!0,tel:!0,text:!0,time:!0,url:!0,week:!0};function I(e){var t
```

The single `password` match is React DOM's HTML input-type lookup table (`password:!0`), not a credential. No `.env` value with 8+ non-numeric characters appears in `dist/`. Shorter values (`/api`, numeric limits) are non-secret configuration; generic occurrences in minified libraries are not leaks. No build banner or third-party legal comment was found in current `dist/assets/*.js` (Phase F will add the banner and notices).

---

## Screenshots (required evidence: Light, Paper, Dark at 1366×768 and 390×844)

All captured by `/tmp/opencode/nms-audit-phaseA/network-audit.mjs` (DPR 1, non-fullPage), stored under `frontend/docs/screenshots/phase-A/`:

| File | Theme | Viewport | Page |
|---|---|---|---|
| `phaseA-home-light-1366.png` | Light | 1366×768 | Home |
| `phaseA-home-paper-1366.png` | Paper | 1366×768 | Home |
| `phaseA-home-dark-1366.png` | Dark | 1366×768 | Home |
| `phaseA-home-light-390.png` | Light | 390×844 | Home |
| `phaseA-home-paper-390.png` | Paper | 390×844 | Home |
| `phaseA-home-dark-390.png` | Dark | 390×844 | Home |
| `phaseA-solver-light-1366.png` | Light | 1366×768 | Bisection solver |
| `phaseA-solver-paper-1366.png` | Paper | 1366×768 | Bisection solver |
| `phaseA-solver-dark-1366.png` | Dark | 1366×768 | Bisection solver |
| `phaseA-solver-light-390.png` | Light | 390×844 | Bisection solver |
| `phaseA-solver-paper-390.png` | Paper | 390×844 | Bisection solver |
| `phaseA-solver-dark-390.png` | Dark | 390×844 | Bisection solver |

---

## 10. Owner decisions and placeholders to confirm before Phase B

Every item below must be resolved; none is guessed. Placeholders will live in `frontend/src/content/site.ts` and be checklist items in `docs/owner-review.md`.

| ID | Decision / placeholder | Status after pre-work | Exact place to edit |
|---|---|---|---|
| O-01 | Where project docs live | **Resolved:** repo-root `docs/`; `frontend/docs/design.md` stays as the design-system source | — |
| O-02 | `[OWNER_EMAIL]` | **STILL OPEN** — owner supplied a blank line; remains a placeholder | `frontend/src/content/site.ts`, `docs/owner-review.md` |
| O-02b | `[OWNER_BIO]` | **Supplied:** "Hariom Raj Chauhan is a Computer Engineering student from Nepal who builds developer tools and teaches programming in Nepali on YouTube." | `frontend/src/content/site.ts` |
| O-02c | `[GOVERNING_LAW]` | **Supplied:** "Laws of Nepal", but owner asked to keep the lawyer-confirmation marker | `frontend/src/content/site.ts`, `docs/owner-review.md` |
| O-02d | `LICENSE_MODE` | **Supplied:** `all-rights-reserved` | `frontend/src/content/site.ts`, root `LICENSE`/`NOTICE` |
| O-02e | `AFFILIATION` | **Supplied:** "independent student project, not affiliated with any university, campus or organization" — owner must still confirm existing "ENSH 252, IOE" topic strings | `frontend/src/content/site.ts`, `docs/owner-review.md` |
| O-03 | Lucide vs first-party inline SVG icons | **Resolved:** design.md corrected; first-party inline set documented; Lucide notice kept because paths match | `frontend/docs/design.md` §5.5 |
| O-04 | Source Serif 4 | **Resolved:** three unmodified official Adobe WOFF2 files shipped; processed subset rejected | `frontend/public/fonts/`, `src/index.css` |
| O-05 | axe test-only dependency | **Resolved:** `@axe-core/playwright` and `axe-core` in `devDependencies`; zero MPL-2.0 in runtime tree | `frontend/package.json` |
| O-06 | Backend lockfile | **Resolved:** `backend/uv.lock` committed and documented in README; audits run from frozen lockfile venv | `backend/uv.lock`, `backend/scripts/export-notices.sh` |
| O-07 | First-party authorship of inline SVG icons and `public/*` brand images | **STILL OPEN** — no evidence supplied; do not claim third-party-derived or traced | `docs/owner-review.md` |
| O-08 | Production access-log configuration and retention (query strings, IP addresses) | **STILL OPEN** — owner supplied `____ days`; remains `[OWNER: confirm]` | Privacy Policy, `docs/owner-review.md` |
| O-09 | Upstream OFL text in notices | **Resolved:** verbatim OFL 1.1 texts committed for all three fonts; Lucide ISC + Feather MIT committed | `frontend/licenses/`, generated notices |
| O-10 | Build date/version source | **Resolved for Phase B:** `frontend/src/content/site.ts` is the single config; values default to package.json version + a recorded build date | `frontend/src/content/site.ts` |

---

## Phase A completion statement

Phase A changed no solver math, routes, sidebar behaviour or tests; it added this audit and 12 evidence screenshots. All nine audit items (A1–A9) are complete with raw commands, measured values and reproducible steps.

**Pre-work update (2026-11-19):** the owner-approved pre-work is complete and evidenced above: axe moved to devDependencies (no MPL-2.0 in the runtime tree), `backend/uv.lock` added with a frozen lockfile audit, production network audit recorded (see §A5 update), Source Serif 4 shipped as unmodified official WOFF2 files, OFL/ISC texts committed, Lucide design reference removed, `/docs` reserved and the Phase F FastAPI-docs plan documented, and all evidence copied into `docs/audit-evidence/`. Remaining open owner items are O-02 (email), O-07 (first-party authorship confirmation) and O-08 (log retention/config), all carried into `docs/owner-review.md`.

