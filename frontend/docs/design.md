# Design guide: the numerical notebook

How the frontend looks and behaves, and where each part lives in the code. Read it before you change the interface. Paths are relative to `frontend/`.

## 1. The idea

The app is an open numerical notebook. The problem is on one sheet and the complete solution on the next, on squared paper with a red margin line, like a good answer sheet.

1. **The answer first, then every step.** The answer is visible at once, and all working is open below it.
2. **Nothing important is hidden.** Table, graph, flowchart, theory, pseudocode and code belong to the same solution, one click away in the index.
3. **Everything is linked.** Choosing iteration 4 shows it in the steps, the table and the graph.
4. **It fits every screen**, from a 320 px phone to a 4K TV.
5. **Paper, not decoration.** The paper look organises the page and never makes text harder to read.
6. **Nothing twice, nothing empty.** A control, a list or a fact has one place on a screen. A part with nothing to show is not on the page.

Every one of the 51 methods uses the same page and the same schema-driven form. Never build a page for one method.

## 2. The paper look

| Part | Class | Use |
|---|---|---|
| Desk | `--color-canvas` | Behind everything |
| Sheet | `.sheet` | Problem, solution, evidence and every other page (`.page-sheet`) |
| Squared paper | `.squared` | Behind headings and steps |
| Margin line | `.margin-line`, with `.margin-content` inside it | Once per page |
| Margin number | `.margin-number` | Step and method numbers, left of the line |
| Answer box | `.answer-box` | Around the final answer only |
| Plain ground | `.plain` | Behind tables, graphs, flowcharts, inputs and code, where the grid would disturb |

Separate parts with space and headings, not with cards. Do not use gradient text, glows, rows of statistics, icons in tinted squares, small all-caps labels, hover lift or handwriting fonts.

## 3. Tokens

- All colours, sizes, radii, shadows and times are in `src/design/tokens.css`, with one block per theme: light, paper and dark. "System" follows the device.
- Components never contain a hex value, a Tailwind palette colour or a size such as `text-[11px]`. `src/test/v2-style.test.ts` checks this.
- Shared class strings for buttons and inputs are in `src/utils/ui.ts`.
- Text has a contrast of at least 4.5:1, also where a letter crosses a line of the grid (`--sheet-grid`). Input borders and meaningful icons have at least 3:1.
- Colour always has a meaning and is never the only signal.

| Font | Use |
|---|---|
| Andada Pro | Headings, step titles and prose (`.reading`, at most 75 characters a line) |
| Atkinson Hyperlegible Next | Interface |
| Atkinson Hyperlegible Mono | Numbers and code, always with tabular figures |
| KaTeX | Every formula, and the figures of the final answer (`.figures`) |

Sizes are in `rem`. The root size grows with the window and with the student's choice of Normal, Large or TV (`src/store/display.ts`), so nothing may be sized in `px` except lines.

Icons are first-party outline paths in `src/components/ui/Icon.tsx`. Do not use emoji. An icon replaces a word or shows a state: menu, close, search, star, player, an open list, a warning. A button that has a word has no icon.

## 4. Layout of a method page

The layout depends on the width of the workspace, not of the window, through container queries in `src/design/notebook.css`. `sheetLayout()` in `src/components/workspace/sections.ts` holds the same steps for React: change both together.

| Workspace | Layout |
|---|---|
| Under 40 rem | One column. The problem folds after solving, and the toolbar is at the bottom |
| 40 to 56 rem | One column, with the toolbar at the top |
| 56 to 88 rem | Problem beside one solution sheet, with the index at the side |
| 88 to 118 rem | Problem, solution and evidence side by side |
| 118 rem and more | The evidence sheet shows two sections at once |

- The page itself never scrolls sideways. Wide formulas, matrices and tables scroll in their own box (`src/components/ui/ScrollBox.tsx`), with a shadow at the edge that has more.
- Turning a device or changing the text size keeps the reader's place (`src/hooks/useSheetLayout.ts`).
- Touch targets are at least 44 px with a coarse pointer. The copyable values inside dense tables are the one exception.

### The other pages

- **Home** is the contents page of the notebook: every chapter with its problem and its methods, then one problem to try. No slogan, no illustration and no second list of the same links.
- Methods stand in the order of the course, from `src/content/methodOrder.ts`. Add a new method there. Without a place it comes last.
- The header shows the state of the server only while the server is not ready.
- The footer is one line.

## 5. Sections

The ids `answer`, `steps`, `table`, `graph`, `flowchart`, `theory`, `pseudocode` and `code` are used by shared links, the index and `Alt 1–8`. A link such as `/methods/bisection#section-theory` opens at that section.

| Section | File | Main rules |
|---|---|---|
| Answer | `ResultPanel.tsx` | Value, then status with error and tolerance, then warnings and other values |
| Steps | `StepsPanel.tsx` | Open by default. Long working is split into lines by `utils/workingLines.ts` |
| Table | `DataTable.tsx` | Decimals line up. Digits that match the final answer are strong. More than 25 rows fold |
| Graph | `PlotPanel.tsx` | Plotly loads only near the screen. The chosen iteration is marked |
| Flowchart | `Flowchart.tsx` | Drawn from data, see below |
| Theory, pseudocode, code | `TheoryPanel.tsx`, `CodePanel.tsx` | Line numbers are never copied |

Before a problem is solved, only Answer, Flowchart, Theory and Pseudocode are on the page and in the index.

Every state has a design: empty, loading, solved, stopped at the limit, diverged, failed, request error, server waking, server unreachable and device offline. An error says what went wrong and what to do next.

### Adding a flowchart

A new method needs an entry in `src/content/flowcharts.ts`, with the method's id. Write it from the method's pseudocode. Texts have at most 60 characters and a chart at most 16 symbols without Start and End. `src/utils/flowLayout.ts` places the symbols, and `src/test/flowcharts.test.tsx` fails if a method has no chart or if a chart breaks these rules.

## 6. Without internet

After one visit with internet, every page opens offline with its theory, formulas, pseudocode and flowchart. Solving, graphs and downloads need the server.

| What is kept | Where | Code |
|---|---|---|
| The page, scripts, styles and fonts | `nms-app-<version>` | `src/offline/worker.js`, written to `dist/sw.js` by `vite.config.ts` |
| Chapters and methods | `nms-data-v1` | `src/offline/offlineCopy.ts` |

- A page always comes from the network when there is one, so a new release shows at the next visit. The copy is for when the network fails, takes over 5 seconds or the host is down.
- The copy of the methods also shows while the solver wakes up. The server's answer then replaces it.
- If the shape of the method data changes, raise the number in `nms-data-v1`.
- The worker exists only in the built site. Test it with `npm run build` and `npm run preview`.
- To switch it off, do not just delete it: browsers that have it would keep it. Publish a `sw.js` that calls `self.registration.unregister()`.
- Never save problems, answers or addresses with a query. The privacy page promises this.

## 7. Keyboard

`Ctrl/⌘ K` or `/` search, `?` shortcuts, `Ctrl/⌘ Enter` solve, `Alt 1–8` sections, `F` focus mode, `Esc` close. A menu takes the focus when it opens, follows the arrow keys and gives the focus back.

## 8. Print

"Print" offers "Solution" and "Everything". The browser's own print command gives the solution.

`src/utils/print.ts` prepares the page: it opens what is folded, draws the graph at paper size, fits wide content and restores the page afterwards. The styles are under `data-printing` in `src/design/notebook.css`, and the black-on-white colours are in `src/index.css`. Mark a part that makes no sense on paper with `no-print`, or with `screen-only` if it repeats something printed elsewhere.

## 9. Motion

After a solve, the steps appear from top to bottom within 400 ms in total. Everything else answers an action and takes 200 ms or less. With `prefers-reduced-motion`, the final state shows at once.

## 10. Words

Use the words of the course: iteration, tolerance, error, root, interval, node, step size. Use sentence case and plain verbs. A button says what it does and keeps that name everywhere. Read names and counts of chapters and methods from the catalogue store, and never type them into a component. Do not praise the site: write what it does, not that it is good.

## 11. Before you commit

1. `npm run lint`, `npm run typecheck`, `npm run test` and `npm run build`.
2. `npm run test:style`, with the frontend on port 5173 and the backend running. It overwrites the pictures in `docs/screenshots/`.
3. Look at the changed page at 320, 390, 768, 1366, 1920 and 3840 px, in all three themes and in TV size.
4. Solve one problem with the keyboard only, one by touch, and print one to PDF.
