# Step 1 — Sidebar navigation scroll fix

## Symptom

The chapter/method tree inside the expanded sidebar could not be scrolled. The
last chapters were clipped by the sidebar and the mouse wheel scrolled the page
behind it instead. Keyboard PageDown/End did not move the tree.

## Root cause (measured, not guessed)

Before the fix, the sidebar's inner wrapper was:

```html
<div class="flex min-h-full w-full flex-col gap-2 px-3 py-2 box-border overflow-y-auto scroll-slim">
```

It had `min-height` equal to the sidebar height but no height ceiling, so it
grew to the height of its content. At 1366×768 the wrapper measured:

| Element | Height | `scrollHeight` | `clientHeight` | `overflow-y` |
|---|---:|---:|---:|---|
| Inner wrapper | 2657.88px | 2658px | 2658px | auto |
| `aside` (clipper) | 704px | 2658px | 704px | hidden |

Because `scrollHeight === clientHeight`, the wrapper had nothing to scroll.
Wheel input therefore bubbled to the document, which moved the page by 600px.
The same behaviour occurred at 1366×600 and 1024×600 with a 536px `aside`.

Raw snapshots: [`before-measure.json`](./before-measure.json) and
[`after-measure.json`](./after-measure.json).

## Fix

- `Sidebar.tsx` is now a fixed-height flex column: progress card, search field
  and footer are `shrink-0`; the `<nav>` is `flex: 1 1 auto`, `min-height: 0`,
  `overflow-y: auto`, `overscroll-behavior: contain`, `scroll-slim`.
- The `aside` keeps `overflow: hidden` as the width-transition wrapper; the
  inner height is constrained instead of the `aside` being forced to content
  height.
- `SidebarChapter` renders the active chapter's methods even when its manual
  accordion is closed, so direct method URLs always expose the active link.
- A one-shot route/visibility effect scrolls the active method into view. It is
  keyed by route + mode, so catalogue re-renders and live updates do not steal
  the user's scroll position.
- Arrow/Home/End/PageUp/PageDown keyboard handling was added to the nav.
- `AppLayout.tsx` mobile drawer is `100dvh` with safe-area padding and an
  internal scroll wrapper.
- `SearchBar.tsx` palette results use `overscroll-contain` so wheel input does
  not chain to the page.

## Measurements after the fix

| Viewport | Nav height | `scrollHeight` | `clientHeight` | Wheel | Page behind |
|---|---:|---:|---:|---|---|
| 1366×768 | 365.125px | 2323px | 365px | 0 → 120 → 600 | 0 → 0 |
| 1366×600 | 197.125px | 2323px | 197px | 0 → 120 → 600 | 0 → 0 |
| 1024×600 | 197.125px | 2323px | 197px | 0 → 120 → 600 | 0 → 0 |
| 390×844 drawer | 479.625px | 2323px | 480px | 0 → 120 → 600 | 422 → 422 |

Keyboard at the same sizes:

| Viewport | PageDown `scrollTop` | End `scrollTop` |
|---|---:|---:|
| 1366×768 | 292 | 1946 |
| 1366×600 | 158 | 2114 |
| 1024×600 | 158 | 2114 |
| 390×844 | 384 | 1831 |

Touch: `Input.synthesizeScrollGesture` does not drive this drawer in the current
Chromium build, so the regression test performs a manual CDP
`Input.dispatchTouchEvent` swipe. The nav scrolled and the drawer stayed open.

Palette results already scrolled before Step 1 (496px content / 352px viewport,
wheel to `scrollTop = 144`); `overscroll-contain` now prevents chaining there
too.

## Automated regression tests

`frontend/src/test/e2e/sidebar-scroll.spec.ts` uses a same-origin
`page.route` fixture for `/api/health`, `/api/methods` and
`/api/methods/:id`, so it does not need a running backend. It covers:

- desktop 1366×768, 1366×600 and 1024×600 with all six chapters expanded;
- `overflow-y: auto`, `scrollHeight > clientHeight`, `scroll-slim` and thin
  scrollbar metrics;
- wheel scrolling, no page chaining at the nav end, Chapter 5 methods present;
- PageDown/End keyboard scrolling and the final method staying inside the nav;
- Tab entering the nav without moving the page;
- one-shot active-route reveal without stealing later user scroll;
- 390×844 drawer wheel + touch scrolling with the body locked;
- axe scan scoped to the nav tree;
- Light/Dark screenshots.

Screenshots:

- `frontend/docs/screenshots/step-1/desktop-sidebar-bottom-light.png`
- `frontend/docs/screenshots/step-1/desktop-sidebar-bottom-dark.png`
- `frontend/docs/screenshots/step-1/palette-light.png`
- `frontend/docs/screenshots/step-1/palette-dark.png`
- `frontend/docs/screenshots/step-1/mobile-drawer-bottom-light.png`
- `frontend/docs/screenshots/step-1/mobile-drawer-bottom-dark.png`

Commands:

```bash
cd frontend
npm run typecheck
npm run lint
npx vitest run
npx playwright test src/test/e2e/sidebar-scroll.spec.ts --reporter=list
npx playwright test src/test/e2e/style-audit.spec.ts --reporter=list
```

## Rail / flyout note

This repository revision has only `expanded` and `hidden` sidebar modes.
`SidebarMode` is `"expanded" | "hidden"`, and commit `12c842c` removed rail mode
and `SidebarFlyout`. The existing sidebar test cycles `expanded → hidden →
expanded`. Step 1 therefore reports rail/flyout checks as **not present** rather
than restoring removed behaviour or breaking the existing state contract.

## Axe note

The nav tree itself has zero axe violations. A whole-page axe run against the
fixture still reports two pre-existing contrast nodes outside this step:
`Connected` (4.04:1) and the home subtitle "60 methods across 6 chapters"
(4.44:1). They are not caused by the sidebar change; the existing
`style-audit.spec.ts` passes unchanged.
