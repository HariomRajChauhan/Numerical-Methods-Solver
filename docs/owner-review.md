# Owner review — unresolved facts and placeholders

Status: **Phase B complete, awaiting owner approval.** This file is the single
checklist of facts that could not be verified from the repository. Nothing on a
public page asserts an unverified fact: each item below is either rendered as a
literal placeholder or is deliberately not claimed.

The release gate `npm run check:placeholders:prod` **fails** while any
`[OWNER...]` marker remains in `frontend/src/content` or `frontend/dist`.
Development builds only warn. Raw failing output is preserved at
`docs/phase-B/evidence/placeholders-prod-fail.txt` and
`docs/phase-B/evidence/build-release-fail.txt`.

---

## 1. Automated markers (block a production release)

| ID | Marker (verbatim) | Exact location | What is needed | Where it appears publicly |
|---|---|---|---|---|
| P-01 | `[OWNER_EMAIL]` | `frontend/src/content/site.ts:19` (`const OWNER_EMAIL = "[OWNER_EMAIL]";`), consumed at lines 43, 122, 161 and copied into `dist/assets/index-*.js` | A contact email address. The owner's answer in Phase A was blank, so no address was invented. | Terms of Use (“Questions about these terms…”), Privacy Policy (“Privacy questions…”). The configured value is `site.owner.email`; no obfuscation widget is used. |
| P-02 | `[OWNER: confirm governing law with a lawyer]` | `frontend/src/content/site.ts:22` (`const GOVERNING_LAW = "Laws of Nepal [OWNER: confirm governing law with a lawyer]";`) | The owner supplied “Laws of Nepal” but explicitly asked to keep a lawyer-confirmation marker. Supply the reviewed wording (jurisdiction and, if needed, venue) or confirm the current text is approved. | Terms of Use → “Governing law and contact”. |
| P-03 | `[OWNER: confirm server log retention in days]` | `frontend/src/content/site.ts:23` (`const LOG_RETENTION = "[OWNER: confirm server log retention in days]";`) | Number of days production access/platform logs are retained. The owner supplied a blank (`____ days`), so no number was guessed. | Privacy Policy → “Logging and hosting”. |

To resolve: edit only `frontend/src/content/site.ts`, then run
`cd frontend && npm run build:release`. The gate must print
`check:placeholders OK` both before and after the build.

---

## 2. Confirmations needed without a code marker

These items are **not** detectable by string scanning. They require an explicit
answer from the owner before the corresponding claim is published or finalised.

| ID | Item | Current repository state | Why confirmation is needed | What to answer |
|---|---|---|---|---|
| C-01 | First-party authorship of inline SVG icons and brand assets | `frontend/src/components/ui/Icon.tsx` contains hand-written inline SVG paths; `frontend/public/favicon.svg`, `frontend/public/icon.svg`, `frontend/public/apple-touch-icon.png` and `frontend/public/site.webmanifest` contain brand assets. A dev-only comparison found path-data matches with `lucide-static@1.75.0` (see `docs/audit-evidence/icon-comparison*.txt`). | The LICENSE claims original authorship. Lucide's ISC notice is shipped because of the matches, but the repo cannot prove whether the remaining paths and brand images were traced from another set. | Confirm that the icons and brand assets are original work, or list any other source so a notice can be added. |
| C-02 | “ENSH 252 / IOE” wording | Existing strings in the app and catalogue describe the syllabus as ENSH 252 / IOE (Tribhuvan University). The disclaimer now says this describes topic coverage and does not imply affiliation (`site.legal.disclaimer.sections`, “Independence and course naming”). | Claiming or denying affiliation is a factual statement about a real institution. | Confirm the exact wording to publish, and whether the course code / university name should be kept, generalised or removed. |
| C-03 | Affiliation statement | `site.owner.affiliation` = “independent student project, not affiliated with any university, campus or organization”. | Supplied by the owner; needs a final yes/no before publication because it is asserted as fact. | Confirm or replace the sentence. |
| C-04 | Production hosting / log configuration | README describes a Cloudflare Workers frontend and a Render backend. The repository does not set a custom access-log format or disable access logging; host-side configuration is outside the repo. | The Privacy Policy says query strings and IP addresses *may* be in access logs and that host retention is outside the repository's control (P-03 still blocks the retention number). | Confirm the actual host log settings (format, IP/query capture, retention) or provide the relevant config snippets. |
| C-05 | Legal text review | All four legal pages and the root LICENSE/NOTICE state they are a drafting aid and not legal advice. | Owner asked for lawyer confirmation of governing law (P-02); the other texts also warrant review before publication. | Confirm the pages have been reviewed, or supply edits. |

---

## 3. Values already supplied (recorded, not blocking)

| ID | Value | Stored at |
|---|---|---|
| O-02b | “Hariom Raj Chauhan is a Computer Engineering student from Nepal who builds developer tools and teaches programming in Nepali on YouTube.” | `site.owner.bio` (`frontend/src/content/site.ts`) |
| O-02c | “Laws of Nepal” (pending C/lawyer review — still carries P-02) | `site.owner.governingLaw` |
| O-02d | License mode `all-rights-reserved` | `site.license.mode`, root `LICENSE`, `NOTICE` |
| O-10 | Version `0.1.0`, build/review date `2026-11-19` | `site.version`, `site.buildDate` |

---

## 4. How this file relates to the gates

* `npm run check:placeholders` scans `frontend/src/content` and `frontend/dist`
  for the marker token and warns in development.
* `npm run check:placeholders:prod` fails on any marker (exit 1).
* `npm run build:release` runs the production gate before and after the build,
  then `npm run check:licenses`.
* `npm run check:licenses` independently fails when the sha256 recorded in
  `frontend/src/content/notices-backend.json` no longer matches
  `backend/uv.lock` (raw failure:
  `docs/phase-B/evidence/check-licenses-mismatch.txt`).

No legal or factual claim in Phase B was inferred from an unresolved item above.
