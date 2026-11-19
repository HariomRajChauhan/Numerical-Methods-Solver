# Phase B — Documentation, ownership, licensing, references and discoverability

Status: **implementation complete; paused for owner approval.** Report date: **2026-11-19**.
Repository: `/home/hrch/Documents/Coding_Part/Numerical-Methods-Solver`.

Scope respected: solver math, routing behaviour of existing pages, sidebar behaviour and all
pre-existing tests are unchanged. No analytics, trackers, cookies, third-party scripts or remote
fonts were added. Every public legal page shows an explicit **Last updated** date. Legal text is a
drafting aid, not legal advice, and unverified facts remain as owner placeholders.

---

## 0. Commit evidence

**Implementation commit (the code and evidence this report describes):**

```
aa875465f213e7d25a8c2784df902f87e83ec349
```

Reproduce the hash: `git rev-parse HEAD` (at the time of the implementation commit).
Reproduce the stat: `git show --stat aa875465f213e7d25a8c2784df902f87e83ec349`.

Raw `git show --stat` output (verbatim):

```
commit aa875465f213e7d25a8c2784df902f87e83ec349
Author:     HariomRajChauhan <chauhanhariomraj7@gmail.com>
AuthorDate: Thu Nov 19 12:45:45 2026 +0545
Commit:     HariomRajChauhan <chauhanhariomraj7@gmail.com>
CommitDate: Thu Nov 19 12:45:45 2026 +0545

    feat: add documentation, legal, notices and release-gate layer

    Single site config drives four legal routes, footer and page titles. Bundle-based third-party notices are generated from repo files only and cross-checked against the Vite build. Owner placeholders warn in dev and fail release builds; check:licenses fails on backend/uv.lock hash drift. Adds 25 tests, 24 legal-page screenshots and raw Phase B evidence.

 LICENSE                                            |  16 +
 NOTICE                                             |  53 ++
 docs/owner-review.md                               |  68 ++
 docs/phase-B/capture-legal-screenshots.mjs         |  49 ++
 docs/phase-B/evidence/build-release-fail.txt       |  16 +
 docs/phase-B/evidence/build.txt                    | 124 ++++
 docs/phase-B/evidence/check-licenses-mismatch.txt  |   3 +
 docs/phase-B/evidence/check-licenses.txt           |   3 +
 docs/phase-B/evidence/check-placeholders-dev.txt   |  16 +
 docs/phase-B/evidence/lint.txt                     |   2 +
 docs/phase-B/evidence/network-audit-production.txt | 142 ++++
 docs/phase-B/evidence/notices-sync.txt             |   3 +
 docs/phase-B/evidence/notices-write.txt            |   3 +
 docs/phase-B/evidence/placeholders-prod-fail.txt   |  16 +
 docs/phase-B/evidence/test.txt                     |  15 +
 docs/phase-B/evidence/typecheck.txt                |   2 +
 docs/phase-B/evidence/verify-legal-dom.txt         |  26 +
 docs/phase-B/network-audit-production.mjs          |  98 +++
 .../screenshots/phaseB-disclaimer-dark-1366.png    | Bin 0 -> 200990 bytes
 .../screenshots/phaseB-disclaimer-dark-390.png     | Bin 0 -> 148791 bytes
 .../screenshots/phaseB-disclaimer-light-1366.png   | Bin 0 -> 200218 bytes
 .../screenshots/phaseB-disclaimer-light-390.png    | Bin 0 -> 146990 bytes
 .../screenshots/phaseB-disclaimer-paper-1366.png   | Bin 0 -> 203117 bytes
 .../screenshots/phaseB-disclaimer-paper-390.png    | Bin 0 -> 148256 bytes
 .../screenshots/phaseB-licenses-dark-1366.png      | Bin 0 -> 525678 bytes
 .../screenshots/phaseB-licenses-dark-390.png       | Bin 0 -> 462102 bytes
 .../screenshots/phaseB-licenses-light-1366.png     | Bin 0 -> 523250 bytes
 .../screenshots/phaseB-licenses-light-390.png      | Bin 0 -> 457742 bytes
 .../screenshots/phaseB-licenses-paper-1366.png     | Bin 0 -> 515060 bytes
 .../screenshots/phaseB-licenses-paper-390.png      | Bin 0 -> 454019 bytes
 .../screenshots/phaseB-privacy-dark-1366.png       | Bin 0 -> 262376 bytes
 .../screenshots/phaseB-privacy-dark-390.png        | Bin 0 -> 209437 bytes
 .../screenshots/phaseB-privacy-light-1366.png      | Bin 0 -> 261407 bytes
 .../screenshots/phaseB-privacy-light-390.png       | Bin 0 -> 207646 bytes
 .../screenshots/phaseB-privacy-paper-1366.png      | Bin 0 -> 263018 bytes
 .../screenshots/phaseB-privacy-paper-390.png       | Bin 0 -> 205129 bytes
 .../phase-B/screenshots/phaseB-terms-dark-1366.png | Bin 0 -> 227068 bytes
 .../phase-B/screenshots/phaseB-terms-dark-390.png  | Bin 0 -> 171391 bytes
 .../screenshots/phaseB-terms-light-1366.png        | Bin 0 -> 226292 bytes
 .../phase-B/screenshots/phaseB-terms-light-390.png | Bin 0 -> 170041 bytes
 .../screenshots/phaseB-terms-paper-1366.png        | Bin 0 -> 229395 bytes
 .../phase-B/screenshots/phaseB-terms-paper-390.png | Bin 0 -> 171727 bytes
 docs/phase-B/verify-legal-dom.mjs                  |  66 ++
 frontend/licenses.allow.json                       |  92 +++
 frontend/package.json                             |   9 +
 frontend/public/THIRD_PARTY_NOTICES.txt            | 727 +++++++++++++++++++++
 frontend/public/third-party-notices.json           | 457 +++++++++++++
 frontend/scripts/check-placeholders.mjs            |  63 ++
 frontend/scripts/generate-notices.mjs              | 311 +++++++++
 frontend/src/App.tsx                               |  14 +
 frontend/src/components/layout/Footer.tsx          |  38 +-
 frontend/src/components/legal/LegalPage.tsx        |  84 +++
 frontend/src/content/bundle-inventory.json         |  24 +
 frontend/src/content/notices.ts                    |  57 ++
 frontend/src/content/site.ts                       | 200 ++++++
 frontend/src/hooks/usePageTitle.ts                 |   4 +-
 frontend/src/pages/DisclaimerPage.tsx              |  11 +
 frontend/src/pages/LicensesPage.tsx                | 206 ++++++
 frontend/src/pages/PrivacyPage.tsx                 |  67 ++
 frontend/src/pages/TermsPage.tsx                   |  11 +
 frontend/src/test/clear-local-data.test.tsx        |  64 ++
 frontend/src/test/legal-pages.test.tsx             |  89 +++
 frontend/src/test/notices-payload.test.ts          |  90 +++
 frontend/src/test/site-config.test.ts              |  64 ++
 frontend/vite.config.ts                            |  39 +-
 65 files changed, 3435 insertions(+), 7 deletions(-)
```

The 7 deleted lines are local constants and the old footer year/title code; no existing test
line was deleted or weakened (`git diff --name-only -- frontend/src/test` showed no pre-existing
test file).

---

## 1. Single source of truth

`frontend/src/content/site.ts` is the only place that hardcodes product identity, owner facts,
URLs, year, license mode, storage keys and legal prose. Verified values:

| Field | Value |
|---|---|
| `site.name` / `SITE_NAME` | `Numerical Methods Solver` (page titles now derive from config) |
| `site.version` / `site.buildDate` | `0.1.0` / `2026-11-19` |
| `site.year` | dynamic `new Date().getFullYear()` (2026 at the time of this report) |
| `site.url` | `https://nms.hariomchauhan.com.np` (README / `.env.example`) |
| `site.repoUrl` | `https://github.com/HariomRajChauhan/Numerical-Methods-Solver` |
| `site.apiUrl` | `https://numerical-methods-solver-api.onrender.com` |
| `site.owner.name` / `bio` | `Hariom Raj Chauhan` / supplied bio text |
| `site.owner.email` | `[OWNER_EMAIL]` — unresolved |
| `site.license.mode` | `all-rights-reserved` |
| `site.links.docs` | `/docs` — **reserved**, not implemented |
| `site.storageKeys` | 5 keys: `nms.keypad.open`, `nms.keypad.numeric.open`, `nms.workspace.input-width`, `nms-sidebar`, `nms-theme` |

Root `LICENSE` and `NOTICE` were added; `frontend/package.json` now declares
`"license": "UNLICENSED"` and `"private": true`.

---

## 2. Legal pages and “Last updated”

Four new lazy-loaded routes were added in `frontend/src/App.tsx` and linked from the footer:

| Route | Component | Heading |
|---|---|---|
| `/legal/licenses` | `LicensesPage` | Licenses and third-party notices |
| `/legal/terms` | `TermsPage` | Terms of Use |
| `/legal/privacy` | `PrivacyPage` (with clear-local-data button) | Privacy Policy |
| `/legal/disclaimer` | `DisclaimerPage` | Disclaimer |

`LegalPage.tsx` renders `Last updated: <time dateTime={site.buildDate}>{site.buildDate}</time>` for
all four pages. Programmatic verification across 3 themes × 2 viewports × 4 routes produced
**0 failures** (`docs/phase-B/evidence/verify-legal-dom.txt`). Raw excerpt:

```
OK   1366 paper /legal/terms         status=200 updated="Last updated: 2026-11-19" theme=paper scroll=1366/1366 canvas=#faf7f0 headingFont="Source Serif 4"
OK   1366 dark  /legal/licenses      status=200 updated="Last updated: 2026-11-19" theme=dark scroll=1366/1366 canvas=#0a0c14 headingFont=Inter
OK   390  light /legal/privacy       status=200 updated="Last updated: 2026-11-19" theme=light scroll=390/390 canvas=#f6f7fb headingFont=Inter
OK   390  paper /legal/licenses      status=200 updated="Last updated: 2026-11-19" theme=paper scroll=390/390 canvas=#faf7f0 headingFont="Source Serif 4"
OK   390  dark  /legal/disclaimer     status=200 updated="Last updated: 2026-11-19" theme=dark scroll=390/390 canvas=#0a0c14 headingFont=Inter

RESULT: 0 failure(s)
```

A mobile overflow was found and fixed during verification: the 64-character SHA-256 `<code>`
blocks on `/legal/licenses` widened the document to 494 px at a 390 px viewport. Adding
`break-all` to those two elements brought every route back to `scrollWidth == clientWidth`.

---

## 3. Bundle-based third-party notices

Vite now emits `dist/.vite/manifest.json` and a custom JSON bundle inventory
(`dist/.vite/bundle-inventory.json`) listing the npm packages actually present in each emitted
chunk. `frontend/scripts/generate-notices.mjs` reads **only** repo files and installed
`node_modules` (no network, no `/tmp`) and cross-checks the committed inventory against a fresh
build.

Raw generator output (`docs/phase-B/evidence/notices-sync.txt`, `notices-write.txt`):

```
$ npm run notices:sync
synced 17 bundled npm packages from the build inventory
$ npm run notices:write
wrote public/third-party-notices.json and public/THIRD_PARTY_NOTICES.txt (17 browser packages, 5 fonts, 33 backend packages)
$ npm run check:licenses
check:licenses OK — 17 browser packages, 5 fonts, 33 backend packages, uv.lock hash verified
```

Measured inventory:

| Category | Count | Details |
|---|---|---|
| Browser npm packages in emitted chunks | **17** | `@babel/runtime`, `complex.js`, `decimal.js`, `escape-latex`, `fraction.js`, `javascript-natural-sort`, `katex`, `mathjs`, `plotly.js`, `react`, `react-dom`, `react-plotly.js`, `react-router`, `scheduler`, `seedrandom`, `typed-function`, `zustand` |
| Fonts shipped in `public/fonts/` | **5** | Inter 4.001, JetBrains Mono 2.211, three unmodified Source Serif 4 4.005 WOFF2 files (SHA-256 verified against `dist`) |
| Backend runtime packages | **33** | from `backend/uv.lock` via `uv sync --frozen --no-dev` + `pip-licenses`; lockfile sha256 `3c7c428a9bc109f1666413e6319bf3edf4944e13b368673847f37417f3187c0f` |
| Icon notices | **1** | Lucide ISC + Feather MIT (verbatim upstream LICENSE) |
| Data-source citations | **1** | Okabe–Ito palette, `https://jfly.uni-koeln.de/color/`, with the grey/ink substitution noted |

Excluded as **not shipped**: `stack-trace` (MIT*-labelled, installed but no module in the
bundle), `@axe-core/playwright`, `axe-core` (devDependencies), and the project package
`nms-frontend` itself. `javascript-natural-sort` and `seedrandom` are MIT per their installed
`package.json` but have no license file in the npm tarball; both are recorded explicitly in
`frontend/licenses.allow.json` rather than having a license text fabricated.

`check:licenses` hash-drift test — raw output (`docs/phase-B/evidence/check-licenses-mismatch.txt`):

```
check:licenses FAIL: backend lockfile hash mismatch: notices-backend.json records 3c7c428a9bc109f1666413e6319bf3edf4944e13b368673847f37417f3187c0f, backend/uv.lock is 5af1f75f7228caf35eb36bea132e16cf760c330d9868e415e6e5b927b0a815ab. Run bash backend/scripts/export-notices.sh
```

The lockfile was immediately restored; `sha256` returned to
`3c7c428a…` and `check:licenses` passed again.

---

## 4. Release gate: owner placeholders

`npm run check:placeholders` scans `frontend/src/content` and `frontend/dist` and warns in
development. `npm run check:placeholders:prod` fails. Raw failing output
(`docs/phase-B/evidence/placeholders-prod-fail.txt`, exit code **1**):

```
check:placeholders (production): scanned 2 root(s), 6 occurrence(s), 3 unique marker(s)
  src/content/site.ts:19  [OWNER_EMAIL]
  src/content/site.ts:22  [OWNER: confirm governing law with a lawyer]
  src/content/site.ts:23  [OWNER: confirm server log retention in days]
  dist/assets/index-CTJRADIq.js:2  [OWNER_EMAIL]
  dist/assets/index-CTJRADIq.js:2  [OWNER: confirm governing law with a lawyer]
  dist/assets/index-CTJRADIq.js:2  [OWNER: confirm server log retention in days]
check:placeholders FAIL: owner placeholders remain: [OWNER: confirm governing law with a lawyer], [OWNER: confirm server log retention in days], [OWNER_EMAIL] (see docs/owner-review.md)
```

`npm run build:release` fails at its **pre-build** gate for the same reason (exit **1**;
`docs/phase-B/evidence/build-release-fail.txt`). Normal `npm run build` succeeds and only warns
(`docs/phase-B/evidence/check-placeholders-dev.txt`). All three markers and the five confirmation
items are itemised in `docs/owner-review.md` with exact locations and the value needed.

---

## 5. Gates, measured values and raw output

| Command | Exit | Raw result |
|---|---|---|
| `npm run lint` | 0 | `npm notice run eslint .` (no findings) |
| `npm run typecheck` | 0 | `npm notice run tsc -b --noEmit` (no findings) |
| `npm test` | 0 | `22 passed (22)` test files, `119 passed (119)` tests |
| `npm run build` | 0 | `✓ built in 7.40s`; postbuild `check:licenses OK` and dev placeholder warning |
| `npm run check:licenses` | 0 | `17 browser packages, 5 fonts, 33 backend packages, uv.lock hash verified` |
| `npm run check:placeholders` | 0 | warns on 3 distinct markers (development) |
| `npm run check:placeholders:prod` | 1 | fails on 3 markers (expected; owner input pending) |
| `npm run build:release` | 1 | fails at pre-build gate (expected; owner input pending) |

Raw test tail (`docs/phase-B/evidence/test.txt`):

```
 Test Files  22 passed (22)
      Tests  119 passed (119)
   Start at  12:44:11
   Duration  58.26s
```

Baseline was 18 files / 94 tests; the four new files add exactly 25 tests. Full raw logs are
committed under `docs/phase-B/evidence/`.

---

## 6. Production network audit (including legal routes)

Reproduce: build, start `npm run preview -- --host 127.0.0.1 --port 4173`, then
`BASE=http://127.0.0.1:4173 node docs/phase-B/network-audit-production.mjs`.

Eight page/nav types × 3 themes × 2 viewports = 48 navigations. Raw summary
(`docs/phase-B/evidence/network-audit-production.txt`):

```
NAV page=home         theme=light size=1366 status=200 requests=11
NAV page=solver       theme=light size=1366 status=200 requests=13
NAV page=terms        theme=light size=1366 status=200 requests=12
NAV page=privacy      theme=light size=1366 status=200 requests=12
NAV page=licenses     theme=light size=1366 status=200 requests=13
NAV page=notices-json theme=light size=1366 status=200 requests=1
NAV page=notices-txt  theme=light size=1366 status=200 requests=1
... (identical per-theme/size counts at 390; Paper adds the three self-hosted serif fonts) ...
TOTAL 482

=== REQUEST ORIGINS ===
  482 http://127.0.0.1:4173

=== CROSS-ORIGIN REQUESTS ===
(none)
=== CONSOLE ERRORS ===
(none)
=== FAILED REQUESTS ===
(none)
```

Paper theme: 13 home / 15 solver / 15 text legal / 16 licenses requests because the three
self-hosted Source Serif 4 WOFF2 files are fetched. All 482 requests went to the preview origin;
unique paths contain only `/`, `/legal/*`, `/methods/bisection`, `/api/health`, `/api/methods*`,
built `/assets/*`, `/fonts/*` and the two notice files. No analytics, CDN, tracker or remote font
request was observed.

---

## 7. Screenshots

24 full-page PNGs are committed at `docs/phase-B/screenshots/`: 4 legal pages ×
{Light, Paper, Dark} × {1366×768, 390×844}.

```
phaseB-terms-{light,paper,dark}-{1366,390}.png
phaseB-privacy-{light,paper,dark}-{1366,390}.png
phaseB-disclaimer-{light,paper,dark}-{1366,390}.png
phaseB-licenses-{light,paper,dark}-{1366,390}.png
```

Reproduce: `BASE=http://127.0.0.1:4173 node docs/phase-B/capture-legal-screenshots.mjs`.
Every capture logged `status=200` and the expected `data-theme` value
(`docs/phase-B/evidence/screenshots.log`).

---

## 8. Reproducible command list

```bash
# From the repository root (backend on 127.0.0.1:8000 for /api requests)
cd frontend
npm run lint
npm run typecheck
npm test
npm run build
npm run preview -- --host 127.0.0.1 --port 4173
# in another shell, from the repository root:
BASE=http://127.0.0.1:4173 node docs/phase-B/verify-legal-dom.mjs
BASE=http://127.0.0.1:4173 node docs/phase-B/capture-legal-screenshots.mjs
BASE=http://127.0.0.1:4173 node docs/phase-B/network-audit-production.mjs
cd frontend
npm run notices:sync
npm run notices:write
npm run check:licenses
npm run check:placeholders          # development: warns
npm run check:placeholders:prod     # fails until owner-review.md items are resolved
npm run build:release               # fails until owner-review.md items are resolved
bash ../backend/scripts/export-notices.sh   # regenerate backend notices from uv.lock
```

---

## 9. Awaiting owner approval

Phase B is paused here. Before a production release, the owner must resolve P-01 (`[OWNER_EMAIL]`),
P-02 (governing-law confirmation) and P-03 (log retention in days), and confirm the five
confirmation items C-01…C-05 in `docs/owner-review.md`. No value was guessed and no legal advice
is asserted. No Phase C/G work has begun.
