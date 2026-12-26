# Main design: the Numerical Notebook

This is the one design for the whole web app. It is written as a prompt for an AI coding agent, and it joins the best parts of five earlier ideas: the notebook look, the digits that lock into place, the linked graph, the fast maths input and the full solution on one page.

## How to use this file

Give the agent this message:

> Read `design.md` in the project root from start to end and implement it. Follow the phases in section 15. Stop after Phase 1, show me screenshots of the Home page and one solved method page on a phone, a laptop and a TV-sized screen, and wait for my approval before you continue.

## Contents

| Section | What it covers |
|---|---|
| 1–3 | The project, what the solver produces, and the design in brief |
| 4–6 | Paper look, colour, type |
| 7–8 | Page structure, and every screen size from phone to TV |
| 9 | Each part of a solution: problem, answer, steps, table, graph, flowchart, theory, pseudocode, code |
| 10–11 | The kinds of problem, and the other pages |
| 12–14 | The code, what must keep working, and the quality rules |
| 15 | Order of work, checks and report |

---

# 1. The project

**What it is:** a solver for the ENSH 252 Numerical Methods course (IOE, Tribhuvan University, Nepal). A student enters a problem and gets the answer with complete working.

**Who uses it:** engineering students doing homework, revising for exams and writing lab reports, mostly on phones and small laptops. Teachers use it to check answers and to show a solution to a class on a monitor, projector or TV.

**Size:** 6 chapters and 51 methods. Read names and counts from the catalogue store, and never type them into a component.

| Chapter | Title | Methods |
|---|---|---|
| 1 | Non-linear Equations | 9 |
| 2 | Linear Systems | 8 |
| 3 | Interpolation | 9 |
| 4 | Differentiation & Integration | 10 |
| 5 | Ordinary Differential Equations | 8 |
| 6 | Partial Differential Equations | 7 |

**The test for every solved page.** A student must be able to answer these questions without help:

| Question | Where the page answers it |
|---|---|
| What problem am I solving? | Problem |
| What is the answer? | Answer |
| Can I trust it? | Status, error, tolerance and iterations, beside the answer |
| How was it found, step by step? | Steps |
| How did the values change? | Table |
| What does it look like? | Graph |
| In what order does the method work? | Flowchart |
| Why does it work? | Theory |
| How would I program it? | Pseudocode and Code |
| How do I use it in my report? | Copy, PDF, CSV, Print, Share |

---

# 2. What the solver produces

Design for this real data. It was read from the running API.

| Kind | Methods | Main answer | Tables | Graph |
|---|---|---|---|---|
| **Iteration** | Bisection, False Position, Newton-Raphson, Secant, Fixed-Point, non-linear systems | One root, or one value per variable | One row per iteration, ending in an error column | Curve with the root; some have tangents or iterates |
| **Direct matrix** | Gauss, Gauss-Jordan, Crout, Doolittle, Inverse | A vector, or whole matrices | Row operations, factors, a check of A x = b | Bars or a heat map |
| **Iterative matrix** | Jacobi, Gauss-Seidel, Power Method | A vector, or an eigenvalue with its vector | One row per iteration, one column per unknown | Error against iteration |
| **Interpolation** | Lagrange, Newton, Stirling, Bessel, spline, least squares | The value at x, or a fitted equation | Data points, a difference table | Points with the curve |
| **Integration and derivatives** | Trapezoidal, Simpson, Boole, Weddle, Gauss-Legendre, Romberg, differentiation | One value | Nodes with weights, a Romberg triangle | Curve with nodes and pieces |
| **ODE** | Euler, Runge-Kutta, Taylor, boundary value problems | The value at the end | One row per step, often with the exact value and error | Solution curves |
| **PDE** | Laplace, Poisson, heat, wave, classification, difference formulas | Values at grid nodes, or a word such as "elliptic" | The full grid, or one row per time level | Heat map or time curves |

Facts that affect the layout:
- Answers come in seven forms: a number, a named list, a vector, a matrix, a table, an equation and a word.
- In the first example of each method, a solution has 2 to 37 steps and a table has up to 64 rows. Other inputs can give more, so set no upper limit.
- Table cells may be numbers or text. The first error cell is often a dash.
- Steps and rows do not have the same count. Bisection has 20 rows and 22 steps, because of the setup and the conclusion.
- Every method already has theory, formulas and pseudocode. **No method has a flowchart yet.** Section 9.6 says how to add them.

---

# 3. The design in brief

**The idea:** the app is an open numerical notebook. The problem is written on one sheet and the complete solution on the next, on squared paper with a red margin line, as in a good answer sheet.

**The memorable element:** the solution sheet, with step numbers standing in the margin and the working lined up beside them.

Five principles:
1. **The answer first, then every step.** The answer is visible at once. All working is open below it, with nothing cut off.
2. **Nothing important is hidden.** Table, graph, flowchart, theory, pseudocode and code are parts of the same solution, always one click away in the index.
3. **Everything is linked.** Choosing iteration 4 shows it in the steps, the table and the graph.
4. **It fits every screen.** Phones get one clean column. Large screens show the steps beside the table and graph. TVs get large text.
5. **Paper, not decoration.** The paper look organises the page. It never makes text harder to read.

---

# 4. The paper look

Build it only from these six parts:

| Part | How to draw it | Where |
|---|---|---|
| **Desk** | Plain `--color-canvas` | Behind everything |
| **Sheet** | `--color-surface`, 4 px corners, one soft shadow, and one more sheet edge showing 3 px below it | Problem sheet, solution sheet, evidence sheet, Home, chapter page |
| **Squared paper** | Two CSS line gradients in `--sheet-grid`, with 1.5 rem squares | The sheet ground, behind steps and headings |
| **Margin line** | One 2 px vertical line in `--margin-line` | Left side of the solution sheet, for its full height |
| **Answer box** | A double line in `--color-text` | Around the final answer only |
| **Index tabs** | Small paper tabs that stick out from the sheet edge | The section index |

Rules that keep it clear:
- **The grid is always faint.** Use the values in section 5. They keep all text above 4.5:1 even where a letter crosses a line.
- **No grid behind dense content.** Tables, graphs, flowcharts, inputs, matrices and code sit on a plain `--color-surface` ground.
- **Do not try to sit text on the lines.** Formulas have different heights, so it cannot work. Squared paper looks right without it.
- **One margin line per page.** Step numbers sit to its left. All text starts at one edge to its right.
- **No costume.** No handwriting fonts, spiral binding, punched holes, tape, stains, torn edges, page curls or paper photos.
- **Few boxes.** On the sheet, separate parts with space and headings. Do not put cards inside cards.
- With `prefers-contrast: more`, and in print, remove the grid.

---

# 5. Colour

Three themes, all paper: **light** is a white answer sheet, **paper** is a cream notebook, and **dark** is for studying at night. "System" follows the device. Put these values in the theme blocks of `tokens.css`. The text and button colours have been checked for contrast, so do not change them by eye.

| Token | light | paper | dark |
|---|---|---|---|
| `--color-canvas` | `#E7ECEA` | `#D9D5C8` | `#111722` |
| `--color-surface` | `#FFFFFF` | `#F5F2E7` | `#19212F` |
| `--color-surface-2` | `#F2F7F4` | `#ECE8D9` | `#202A3A` |
| `--color-surface-3` | `#E2EBE6` | `#E0DBC8` | `#2A3547` |
| `--color-border` | `#C6DACF` | `#CFC8B0` | `#2E3D50` |
| `--color-border-strong` | `#6B8B7E` | `#7D755B` | `#647A93` |
| `--color-text` | `#1A2342` | `#1C2340` | `#E9EDF7` |
| `--color-text-muted` | `#465069` | `#4A4C5A` | `#AFB9CD` |
| `--color-text-subtle` | `#5B647B` | `#595A65` | `#939FB6` |
| `--color-accent` | `#1F3FA8` | `#223F94` | `#9FB6FF` |
| `--color-accent-soft` | `#E4EAFB` | `#DFE3EE` | `#24304F` |
| `--color-accent-solid` | `#1F3FA8` | `#223F94` | `#3F5FCB` |
| `--color-accent-solid-hover` | `#18328A` | `#1A3278` | `#3553B8` |
| `--color-on-accent` | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` |
| `--color-success` | `#176739` | `#1A5733` | `#6FD29A` |
| `--color-warning` | `#814C00` | `#6D4000` | `#F0BC5E` |
| `--color-error` | `#A72034` | `#8E1F2B` | `#FF9099` |
| `--color-info` | `#1F5A9E` | `#1F4D80` | `#82BDF5` |
| `--ch1` | `#1F3FA8` | `#223F94` | `#9FB6FF` |
| `--ch2` | `#0B6E86` | `#0B6078` | `#6CCBE0` |
| `--ch3` | `#1B7340` | `#1F6138` | `#79D69B` |
| `--ch4` | `#8F5A00` | `#7F4B00` | `#EDBB63` |
| `--ch5` | `#B3243F` | `#9E1F33` | `#FF96A2` |
| `--ch6` | `#6B3FA0` | `#5E3790` | `#C7A6F5` |

Extra tokens:

| Token | light | paper | dark | Use |
|---|---|---|---|---|
| `--sheet-grid` | `#E6EFEA` | `#EAE5D3` | `#212C3D` | Squared paper |
| `--margin-line` | `#C8324A` | `#A82A3E` | `#E0687A` | The margin line only, never errors |
| `--error-bar` | `#B8650A` | `#9A5208` | `#E8A04A` | Error bars in tables |
| `--digit-set` | `--color-accent` | `--color-accent` | `--color-accent` | Digits that match the final answer |
| `--digit-open` | `--color-text-subtle` | `--color-text-subtle` | `--color-text-subtle` | Digits still changing |

What each ink means:
- **Blue-black** is the text.
- **Pen blue** is the accent: main buttons, links, selected items and matched digits.
- **Red** is the margin line. Errors use `--color-error` with an icon and a message.
- **Amber** is the size of the error.
- **Chapter colours** mark a chapter's name and place, and nothing else.

Setup notes:
- Components use tokens only. No hex values and no Tailwind palette classes such as `slate-500` in `.tsx` files.
- `--color-on-accent` is **new**. Add it to `@theme inline`, and use it instead of `text-white` on accent fills.
- `tokens.css` has a "Legacy mappings" block that sets `--color-accent-solid` and `--color-accent-solid-hover`. Delete those two lines, because the table now gives both values.
- Rewrite `chapters.ts` to use `--ch1` to `--ch6`, with tints from `color-mix()` at 12% over the surface.
- Derive the graph tokens: font from `--color-text`, axis and toolbar from `--color-text-muted`, grid from `--color-border`, zero line from `--color-border-strong`, hover from `--color-surface`. Plotly cannot read `var()`, so pass it the final computed colours.
- Graph lines keep the colour-blind-safe Okabe–Ito palette already in `plotTheme.ts`.
- Update the browser `theme-color` values in `theme.ts` and `index.html`.

---

# 6. Type

| Font | Used for |
|---|---|
| **Andada Pro** | Reading: step titles, notes, theory and page titles. A sturdy serif that sits well beside formulas |
| **Atkinson Hyperlegible Next** | Interface: buttons, labels, index and menus. It keeps `1`, `l`, `0` and `O` clearly apart |
| **Atkinson Hyperlegible Mono** | Numbers: inputs, tables, answers, pseudocode and code |

Sizes in `rem`, so that they grow on large screens:

| Role | Size | Line height |
|---|---|---|
| Page title | 1.75 on phones, 2.25 from laptop up | 1.2 |
| Main answer | 2.25 on phones, 3 from laptop up | 1.1 |
| Section heading | 1.375 | 1.3 |
| Step title | 1.125 | 1.4 |
| Reading text and formulas | 1.0625 | 1.65 |
| Tables and interface | 0.9375 | 1.5 |
| Small notes | 0.8125, the smallest size allowed | 1.5 |

- Headings use weight 700, sentence case and normal letter spacing.
- Keep reading text to 75 characters per line, on every screen.
- The project has 57 fixed sizes such as `text-[11px]`. Replace them with the sizes above.
- All three fonts use the SIL Open Font License 1.1. Confirm that in each font's repository. Host Latin WOFF2 files in `public/fonts/`, and never load fonts from another site.
- For each font, add an entry to `licenses.allow.json` and its full licence text to `licenses/`. The build fails without them. Remove the old fonts and their entries once nothing uses them.
- Preload at most two font files, and keep the new files near 250 KB in total.

---

# 7. The method page

This is the main page of the app. It has three sheets.

| Sheet | Contents |
|---|---|
| **Problem** | The input form, examples, keypad and Solve |
| **Solution** | Answer, then Steps |
| **Evidence** | Table, Graph, Flowchart, Theory, Pseudocode, Code |

On small and medium screens, the solution and the evidence are **one continuous sheet**. On large screens they stand side by side. Section 8 gives the exact layouts.

**The order is always:** Problem, Answer, Steps, Table, Graph, Flowchart, Theory, Pseudocode, Code.

**The index** replaces the old tabs. It lists the eight result sections by name:
- It is a navigation list of links, and the section being read has `aria-current="true"`.
- Selecting a name goes to that section. On large screens, a name from the evidence sheet opens it there.
- Each name shows a count where one exists, such as "Steps 22".
- Before the first solve, Answer, Steps, Table, Graph and Code show a short empty message. Flowchart, Theory and Pseudocode work at once, because they need no result.

**Links and shortcuts:**
- Keep the seven existing ids: `answer`, `steps`, `table`, `graph`, `theory`, `pseudocode`, `code`. Add `flowchart`.
- `Alt 1–7` keep their meaning, and `Alt 8` opens the flowchart. Update the shortcut sheet.
- A shared link that names a section opens at that section. Add `flowchart` to `TAB_IDS` in `MethodSolverPage.tsx`.

**The toolbar** stays in view under the header: Solve, Example, Clear, Share, Copy, PDF, CSV and Print. On phones, Solve and Example stay visible and the rest go into a "More" menu.

**After pressing Solve:** scroll to the answer on phones and tablets. On larger screens the answer is already in view, so do not move the page.

---

# 8. Every screen size

## 8.1 How sizes are chosen

Lay out the workspace with **container queries in `rem`**, not with the window width. The sidebar can be open or closed, so the window width does not say how much room there is. The widths below are the width of the workspace itself.

| Layout | Workspace width | Typical devices |
|---|---|---|
| **Phone** | under 40 rem | Phones, small tablets with a menu open |
| **Tablet** | 40 to 56 rem | Tablets, small windows |
| **Laptop** | 56 to 88 rem | Laptops, tablets on their side, TVs with large text |
| **Desktop** | 88 to 118 rem | Full HD monitors |
| **Wide** | over 118 rem | Large and 4K monitors |

## 8.2 Text grows on large screens

Set this on `html`:

```css
html {
  font-size: calc(clamp(100%, 62.5% + 0.3125vw, 150%) * var(--display-scale, 1));
}
```

Up to 1920 px wide, the text keeps its normal 16 px base. At 2560 px it becomes 18 px, and at 3840 px it becomes 22 px. Because spacing and layout also use `rem`, everything grows together.

**Add a "Display size" choice** beside the theme choice in the header menu:

| Choice | `--display-scale` | For |
|---|---|---|
| Normal | 1 | Phones, laptops, monitors |
| Large | 1.25 | Easier reading, shared monitors |
| TV | 1.6 | A TV or projector seen from across a room |

A website cannot know how far away the viewer sits, so this must be a choice. Save it under a new key, `nms-display-size`, and apply it before the first paint so the page does not jump. In TV size, add a 3 rem safe border around the page, because some TVs cut off the edges.

**Things that will not grow by themselves, and need fixing:**
- The graph has a fixed height of 420 px and fixed text sizes of 11 to 15 px in `plotTheme.ts`. Give both in `rem` and convert them to pixels when the graph is drawn. Redraw it when the size changes.
- The page has fixed widths: 1600, 1680 and 1760 px in `MethodSolverPage.tsx`, `AppLayout.tsx`, `Header.tsx` and `Footer.tsx`, and `max-w-6xl` on Home and chapter pages. Remove them from the workspace. Large screens must be used, not left empty.
- The saved sidebar width is in pixels. Treat it as the width at normal size and multiply it by the current scale.

## 8.3 The layouts

**Phone** (example: 390 px)

```
┌ ☰  Numerical Methods      ⌕ ┐
│ Bisection Method          ☆ │
│ ┌ problem ────────────────┐ │
│ │ f(x)                    │ │
│ │ [ x^3 - x - 1         ] │ │
│ │  x³ − x − 1             │ │
│ │ a [ 1 ]     b [ 2 ]     │ │
│ └─────────────────────────┘ │
│ ┌ solution ───────────────┐ │
│ │ Answer Steps Table Gra… │ │  index: one row, scrolls sideways
│ │  ╔═════════════════╗    │ │
│ │  ║ Root = 1.324718 ║    │ │
│ │  ╚═════════════════╝    │ │
│ │  Converged, 20 iterations │
│ │1│ Iteration 1           │ │
│ │ │ c = (1 + 2)/2 = 1.5   │ │
│ │2│ Iteration 2           │ │
│ │ │ …                     │ │
│ └─────────────────────────┘ │
├─────────────────────────────┤
│ Example ▾   [   Solve   ] ⋯ │  sticky bar
└─────────────────────────────┘
```

- One column with 1 rem side space. The sheet reaches the screen edges.
- The margin is 2.25 rem wide and still holds the step numbers.
- After solving, the problem folds to one typeset line with "Edit problem".
- The keypad opens above the sticky bar and never covers the field being typed in.
- Leave room for the phone's own bottom bar with `env(safe-area-inset-bottom)`.
- On a phone held sideways (height under 30 rem), the header scrolls away, so sticky parts never take more than 20% of the height.

**Tablet** (example: 768 px)

```
┌ header ──────────────────────────────────────┐
│ ┌ problem ─────────────────────────────────┐ │
│ │ f(x) [            ]   a [ ]  b [ ]  tol  │ │
│ └──────────────────────────────────────────┘ │
│ ┌ solution ────────────────────────────────┐ │
│ │ Answer  Steps  Table  Graph  Flowchart … │ │
│ │   │ ╔ Root = 1.324718 ╗  status, error   │ │
│ │ 1 │ Iteration 1                          │ │
│ │   │ …                                    │ │
│ └──────────────────────────────────────────┘ │
└──────────────────────────────────────────────┘
```

- One column, with short fields side by side on the problem sheet.
- Touch sizes, as on phones.

**Laptop** (example: 1366 px)

```
┌ header ──────────────────────────────────────────────────────┐
│ ☰ │ Bisection Method                          ☆ Favorite     │
│   │ [Solve] Example ▾ Clear Share Copy PDF CSV Print         │
│   │ ┌ problem ───────┐ ┌ solution ───────────────────┐       │
│   │ │ f(x)           │ │   │ ╔ Root = 1.324718 ╗     │Answer │
│   │ │ [ x^3 - x - 1 ]│ │   │ ╚═════════════════╝     │Steps  │
│   │ │ a [1]   b [2]  │ │ 1 │ Iteration 1             │Table  │
│   │ │ Tolerance      │ │   │ c = (1 + 2)/2 = 1.5     │Graph  │
│   │ │ keypad         │ │   │ f(c) = 0.875            │Flow…  │
│   │ │                │ │ 2 │ Iteration 2             │Theory │
│   │ └────────────────┘ └─────────────────────────────┘       │
└──────────────────────────────────────────────────────────────┘
   index tabs stand on the right edge of the solution sheet
```

- The problem sheet is about a third of the width and stays in view while the solution scrolls. If it is taller than the screen, it scrolls inside itself.
- The gap between the two is the existing resize divider.
- The sidebar starts closed on method pages when the window is narrower than 80 rem. A saved choice wins.

**Desktop** (example: 1920 px)

```
┌ header ────────────────────────────────────────────────────────────────┐
│ ┌ problem ─────┐ ┌ solution ───────────────┐ ┌ evidence ─────────────┐ │
│ │ f(x)         │ │   │ ╔ Root = 1.324718 ╗ │ │ Table Graph Flowchart │ │
│ │ a      b     │ │   │ Converged           │ │ Theory Pseudocode …   │ │
│ │ tolerance    │ │ 3 │ Iteration 3         │ │  n   c         error  │ │
│ │ keypad       │ │   │ c = 1.375           │ │  2  [1.]250000  ▇▇▇▇  │ │
│ │              │ │ 4 │ Iteration 4  ◀──────┼─┼▶ 4  [1.3]12500  ▇▇    │ │
│ └──────────────┘ └─────────────────────────┘ └───────────────────────┘ │
└────────────────────────────────────────────────────────────────────────┘
```

- Three sheets: about 22 rem for the problem, then the solution and the evidence at about equal widths.
- The evidence sheet stays in view, is as tall as the screen, and scrolls inside itself. It shows one section at a time and starts with the Table, or with the Graph if there is no table.
- Choosing a step marks its row and moves the graph marker beside it. This is the best way to study a method, so make it feel instant.

**Wide** (example: 2560 px and above)

- Same three sheets. The evidence sheet shows **two sections at once**: Table above Graph at first. Each half has its own section choice, and the same section cannot be in both.
- Text lines stay under 75 characters. The extra width goes to the table, the graph and the flowchart.

**TV** (display size "TV")

- The larger text makes the workspace smaller in `rem`, so a full HD TV uses the Laptop layout and a 4K TV uses the Laptop or Desktop layout. Do not build a separate TV layout.
- The sidebar starts closed.
- Every control works with arrow keys, Tab and Enter through normal focus, with a 4 px focus outline. Nothing may depend on hovering.
- "Previous step" and "Next step" stay in view, so a teacher can walk through a solution in front of a class.

## 8.4 Rules for all sizes
- No sideways page scroll at any width from 320 px. Wide tables, matrices, formulas and flowcharts scroll inside their own box, with a visible shadow at the edge that has more content.
- Touch targets are at least 44 × 44 px on phones, tablets and any device with a coarse pointer.
- Turning the device, resizing the window or changing the display size never loses inputs, the result, or the student's place in the solution.
- Each section exists only once in the page. Change the layout with CSS where possible. Never render a second copy of the form.

---

# 9. The parts of a solution

## 9.1 Problem
- One form for all methods, built from the method's schema. Lay out fields by their type, never by method name.
- **Function fields** show what was typed, and below it the same expression typeset. A wrong power or a missing bracket is then seen at once.
- **Matrix fields** look like a matrix: brackets, equal cells, and the right side as a separate last column. Enter and the arrow keys move between cells.
- **Data points** are a list with one `x, y` pair per line, as now.
- Related short fields stand side by side: a and b, x₀ and x₁, step and end.
- Restyle the existing maths and number keypads. Keep their keys and behaviour, and add no key that the solver rejects.
- Inputs have a plain background, a `--color-border-strong` border and a clear label above. Errors appear under the field, saying how to fix it.
- If the inputs change after solving, show "Inputs changed. Solve again to update the answer." and keep the old result on screen.

## 9.2 Answer
Everything a student needs first, in this order:

```
   ╔══════════════════════════╗
   ║  Root = 1.324718         ║    main result, in the double box
   ╚══════════════════════════╝
   ✓ Converged after 20 iterations
   Error 9.54 × 10⁻⁷, smaller than the tolerance 1 × 10⁻⁶
   f(root) = −1.86 × 10⁻⁶     Final interval [1.324717, 1.324718]
```

- The main result is the largest text on the page and has a copy button.
- Show vectors and matrices with brackets, named results as `x₁ = 1`, equations typeset, and long lists as a small table.
- Say the status in words: Converged, Stopped at the iteration limit, Diverged, or No solution. Add the reason from the solver's message.
- Show error, tolerance, iterations and order of convergence only when the result has them.
- When the method did not converge, do not use the double box, and call the value "Last estimate".
- Other result values follow in a simple two-column list.

## 9.3 Steps
The most important section. **Every step the solver returns is shown, in full, open from the start.**

```
     │ Given
     │ f(x) = x³ − x − 1 on [1, 2], tolerance 0.000001
     │
     │ Formula
     │ c = (a + b) / 2
     │
   1 │ Iteration 1                                     Copy
     │ c₁ = (a + b)/2 = (1 + 2)/2 = 1.5
     │ f(c₁) = 0.875
     │ Error = |c₁ − c₀| = 0.5
     │ Root is in the left half, so b ← c.
     │ Row 1:  a 1.000000   b 2.000000   c 1.500000
     │
   2 │ Iteration 2
     │ …
     │
     │ Conclusion
     │ ╔ Root = 1.324718 ╗
```

- **Each step has:** a number in the margin, a title, the formula with the values put in, the result, and the note in plain words. When a table row is linked, it follows in small form.
- **Given** comes from the inputs, and **Formula** from the method's `formulas`. Do not repeat them if the solver's first step already says the same.
- **Remove the inner scroll box.** The current step body is limited by `max-h-80`, which hides part of the working. A step is always as tall as its content.
- **One line per line of working.** Break the LaTeX at its own line breaks and line up the equals signs. Do not break inside a matrix or any `\begin … \end` block. If a step cannot be split safely, show it as one block.
- Notes use the reading size, not the small size, because they explain why the step was taken.
- Values that changed since the last step keep their "New values" line.
- **Controls:** previous, next, play, speed, "Go to step", "Collapse all" and "Copy all steps". Steps stay open by default. Collapsing is the student's choice.
- **Do not invent steps.** For some methods the solver writes working for only part of the rows. Second-order ODEs have 64 rows and 10 steps. Then say "The working shows selected steps. The table has all 64 rows."

**Linking steps, table and graph.** Put this rule in one tested helper, such as `src/utils/stepLink.ts`:
1. Read the number in the step title: "Iteration 4", "Step 4" or "Sweep 4". Treat "First iteration (k = 1)" as 1.
2. Find a table whose first column is `Iteration` or `Sweep`, matching the word in the title. For "Step", the column is `k` or `step`.
3. Link to the row whose first cell is that number. If there is none, show no link. Never use the row position instead.

## 9.4 Table
- Show every table the solver returns, each with its title.
- Decimal points line up, and each column has one number of decimals. Use a true minus sign and typeset powers of ten.
- The header row and the first column stay in view while scrolling.
- Draw difference tables and the Romberg table as triangles, with empty cells left blank.
- Up to 25 rows show at once. Longer tables show the first 15 and last 5, with "Show all 64 rows". Print and CSV always include every row.
- On phones, wide tables scroll sideways with the first column fixed. Do not turn rows into cards, because students need to compare them.
- Selecting a linked row goes to its step, and marks it on the graph.
- Keep copying of cells, rows and whole tables.

**Digits that lock into place.** In iteration tables, digits that already match the final answer are bold and blue, and the rest are lighter. The student sees the answer form:

```
Iteration 1    [1.]500000
Iteration 3    [1.3]75000
Iteration 6    [1.32]8125
Iteration 20   [1.324718]
```

Apply it only when the result converged, to tables whose first column is `Iteration` or `Sweep`, and to the Romberg table titled "Diagonal convergence…". This rule was tested on the first example of every method that uses it:

| Main result | Matching column |
|---|---|
| `named_solution`, or `solution` when it is an object | The column with the same name, such as `x1` or `y` |
| Node values `u1`, `u2`, … | The column with the same name |
| `eigenvalue` | `lambda estimate` |
| `root`, `fixed_point` or `value` | The column whose last value is closest to the result. If two are equally close, the one further right |

- For the last line, leave out the first column, columns without numbers, and headings that start with `Error`, `Largest change`, `f(`, `f'(` or `|`.
- Read numbers from text cells too. Leave cells without a number as they are.
- Show the main result with the column's number of decimals, compare from left to right, and mark digits until the first difference. If the sign or the number of digits before the decimal point differs, mark nothing.
- The last row may keep an unmatched digit, as the Power Method does. That is correct.
- Above the table, write "Strong digits already match the final answer." Screen readers get the plain number.

**Error bars.** Beside each error, draw a small bar in `--error-bar` on a logarithmic scale, and say so in the caption. The number is always printed too.

## 9.5 Graph
- Use the existing Plotly graph on a plain ground with a title, axis names and a legend that never covers the data.
- Height: 20 rem on phones, 26 rem on tablets and laptops, and the free height of the sheet on larger screens.
- An **iteration slider** sits below the graph when the steps have numbers. It is the same step as in Steps and Table.
- For the chosen iteration, draw only what the result contains:

| Data in the result | Drawn on the graph |
|---|---|
| Table columns `a` and `b` | The interval, shaded |
| A trace named "tangent 3" or "secant 3" | That line strong, the others faint |
| A trace named "iterates" | That iteration's point, marked |
| None of these | Nothing extra |

- On touch screens, one finger scrolls the page. Zoom and pan start only after "Interact with graph", and "Done" ends them.
- "Full screen" and "Save as PNG" are always available.
- Load Plotly only when the graph is near the screen, and reserve its height so the page does not jump.
- If there is no graph, say "This result has no graph." and keep the space small.

## 9.6 Flowchart (new)
Students must often draw the flowchart of a method in exams and lab reports, so every method gets one, drawn with the standard symbols:

| Symbol | Meaning |
|---|---|
| Rounded box | Start and end |
| Slanted box | Input and output |
| Rectangle | A calculation |
| Diamond | A decision, with "Yes" and "No" on its branches |
| Arrow | The order, including the way back in a loop |

Example, from the existing Bisection pseudocode:

```
              ( Start )
                  │
      / Input f, a, b, tol, max /
                  │
       [ fa = f(a), fb = f(b) ]
                  │
          < fa × fb > 0 ? > ──Yes──▶ / No sign change / ─▶ ( End )
                  │ No
          [ prev = a, k = 1 ]
                  │
      ┌──▶ < k ≤ max ? > ──No──▶ / Not converged: (a + b)/2 / ─▶ ( End )
      │           │ Yes
      │    [ c = (a + b)/2, fc = f(c) ]
      │    [ err = |c − prev| ]
      │           │
      │  < fc = 0 or err < tol ? > ──Yes──▶ / Output c, k / ─▶ ( End )
      │           │ No
      │     < fa × fc < 0 ? >
      │      Yes │      │ No
      │  [ b = c,      [ a = c,
      │   fb = fc ]     fa = fc ]
      │          └──┬───┘
      │     [ prev = c, k = k + 1 ]
      └─────────────┘
```

**The data.** Write the charts by hand, one for each of the 51 methods, in `src/content/flowcharts.ts`. The backend does not change.

```ts
export type FlowBlock =
  | { kind: "process" | "io"; text: string }
  | { kind: "decision"; text: string; yes: FlowBlock[]; no: FlowBlock[] }
  | { kind: "loop"; text: string; body: FlowBlock[] } // repeats while text is true
  | { kind: "end"; text?: string };                   // stops here

/** Flowchart blocks by method id, in reading order. */
export type Flowcharts = Record<string, FlowBlock[]>;
```

- **Follow the method's own pseudocode**, line by line: the same decisions, the same loops, the same order. Read the solver code if the pseudocode is unclear. If the two disagree, report it to the owner and do not guess.
- Do not generate charts from the pseudocode automatically. It is written for people, and its wording is not regular enough for a program to read correctly.
- Combine simple lines into one box, and aim for 6 to 16 symbols. Inner loops of matrix methods may be one box, such as "Eliminate column k below the pivot".
- Keep the text short, at most 60 characters in a box. Use real symbols such as ≤, × and √.

**The drawing.** Build one `Flowchart` component that places the blocks and draws them as SVG. No diagram library is needed, because the data is already a tree.
- The main path runs straight down the middle. "Yes" and "No" are always written on the branches. Loop lines run up the left side and never cross a box.
- Symbols have a plain surface, a `--color-text` outline and mono text. Decisions have an accent outline. Colour is not needed to understand the chart.
- Text is never smaller than 0.8125 rem. If the chart is wider than its sheet, it scrolls inside its box, and "Full screen" opens it with zoom.
- Actions: "Full screen", "Save as PNG" and "Print".
- For screen readers, give the SVG a short label, and offer "Read as text", a nested list made from the same data.
- If a method has no chart, show "The flowchart for this method is not ready yet." with a link to its pseudocode.
- Do not animate a path through the chart. The solver does not report which path was taken.

**Tests:** every method id in the catalogue has a chart, every chart reaches an end, every decision has two branches (one may be empty), and no text is too long.

## 9.7 Theory
- Set it like a textbook page: the idea of the method, then its formulas, each with its name.
- Use the existing theory text and formulas as they are. Turn formulas inside the text into typeset ones with the existing `MathText`.
- It is open to its full length. A student can read it before entering anything.

## 9.8 Pseudocode
- Mono text on a plain ground, with line numbers that are not copied.
- Keep the indentation exactly. Long lines scroll inside the box and never wrap, because wrapping breaks the structure.
- Colour only keywords (for, if, else, return) and comments, and keep comments readable.
- "Copy pseudocode" and "See flowchart" stand beside the title.

## 9.9 Code
- The Python source from the result, with copy and download, in the same style as pseudocode.
- This section starts folded to its first 12 lines, because it is long and few students need it first. Everything else starts open.

---

# 10. How each kind of problem looks

| Kind | Problem | Answer | Steps | Table and graph |
|---|---|---|---|---|
| **Iteration** | Function, start values, tolerance | Root in the box | One step per iteration | Locking digits and error bars; curve with the interval, tangents or iterates |
| **Direct matrix** | Bracketed matrix with the right side | Vector or matrices in brackets | Row operations as written by hand, such as R₂ → R₂ − 2R₁ | Factors and the check of A x = b |
| **Iterative matrix** | Matrix, start vector, tolerance | Vector in brackets | One step per iteration, one line per unknown | Locking digits in each unknown; error graph on a logarithmic axis |
| **Interpolation** | Data points, target x | P(x) = value, or the equation | Differences, formula, values put in, result | Triangular difference table; points and curve with the target marked |
| **Integration** | Function, limits, number of intervals | The integral sign with its limits and value | Nodes, weighted sum, result, comparison with the exact value | Weights with a total; curve with nodes and pieces |
| **ODE** | y′ = f(x, y), start, step, end | y(end) = value | One step per h, with k₁ to k₄ lined up | Approximate and exact values side by side; both curves |
| **PDE** | Grid and boundary values | Node values on the grid, or the class in words | The equation at each node | The grid in its true positions with the boundary shaded; heat map or time curves |

---

# 11. The other pages

## 11.1 Home

```
laptop and larger
┌ header ───────────────────────────────────────────────────────┐
│ ┌ sheet ────────────────────────────────────────────────────┐ │
│ │ Numerical methods,           │ 1 │ c = (1 + 2)/2 = 1.5    │ │
│ │ solved step by step          │   │ f(c) = 0.875           │ │
│ │                              │ 2 │ c = (1 + 1.5)/2 = 1.25 │ │
│ │ f(x) = x³ − x − 1 on [1, 2]  │   │ …                      │ │
│ │ [ Open this example ]        │   │ ╔ Root = 1.324718 ╗    │ │
│ │ Search 51 methods…           │   │ small graph            │ │
│ └───────────────────────────────────────────────────────────┘ │
│ What do you need to solve?                                    │
│  f(x) = 0           Non-linear Equations                    9 │
│     Bisection   False Position   Newton-Raphson   Secant …    │
│  A x = b            Linear Systems                          8 │
│     Gauss Elimination   Jacobi   Gauss-Seidel …               │
└───────────────────────────────────────────────────────────────┘
phone: title, problem and button, then the working, then the chapters
```

- The opening sheet shows a real solved example in the real style, so a new student understands the app in a few seconds. "Open this example" opens Bisection with this problem, using the existing share link.
- Below it is the index of all methods, as links. Each chapter shows its kind of problem in mathematics (`f(x) = 0`, `A x = b`, `y at a given x`, `∫ f(x) dx`, `y′ = f(x, y)`, `uₓₓ + u_yy = 0`), set with KaTeX.
- The index has one column on phones, two on tablets and laptops, and three on wide screens.
- Draw the small graph as a light SVG. Do not load Plotly on Home.
- Recent and favourite methods show above the index when the student has any.

## 11.2 Chapter page
One sheet with the chapter title, its introduction, and its methods as a list. Each has a name, a one-line summary, its first formula if there is one, and links to "Solve", "Theory" and "Flowchart".

## 11.3 Navigation
- **Sidebar:** a contents list of chapters and methods. A blue mark shows the current method. On phones and tablets it is the existing drawer.
- **Header:** name, search, display (theme and size), focus mode and shortcuts. On phones: menu, name and search, with the rest inside the menu.
- **Search:** results show the method name and its chapter.

## 11.4 States

| State | What the student sees |
|---|---|
| Nothing solved yet | An empty solution sheet with "Enter a problem or load an example, then press Solve." and a "Load example" button |
| Solving | "Solving…" with a plain placeholder in the shape of the answer |
| Stopped or diverged | The last estimate, the reason, and what to try, using the solver's own message |
| Failed | The reason, any steps that were completed, and what to change |
| Server starting | "Starting the solver. This can take a minute. Your inputs are safe." |
| Offline | "The solver cannot be reached. Your inputs are safe." with "Try again" |
| Page not found | "Page not found" with links to Home and Search |

## 11.5 Print
- A printed solution is a finished answer sheet on A4: problem, answer, all steps, all table rows, graph and flowchart, in black on white.
- No grid, navigation or controls. Keep the margin line in grey and the double box.
- Never split a step title from its first line, and repeat table headers on each page.
- "Print" offers two choices: "Solution" (the list above) and "Everything", which adds theory, pseudocode and code.
- The PDF made by the backend stays as it is.

## 11.6 Motion
- One moment only: after a solve, the steps appear from top to bottom within 400 ms in total.
- Everything else is an answer to an action and takes 200 ms or less.
- With `prefers-reduced-motion`, show the final state at once.

---

# 12. The code

- The app is in `frontend/`: React 19, TypeScript, Vite, Tailwind CSS v4, Zustand, KaTeX and Plotly. Paths in this file are relative to `frontend/`.
- Start from code that contains commit `3fca2a8` (`fix(frontend): correct the problems found in the frontend audit`). Without it, fixed bugs will come back.

| File | Role |
|---|---|
| `src/design/tokens.css` | All colour, type, radius, shadow and motion tokens, with one block per theme |
| `src/utils/ui.ts` | Shared class strings for buttons, inputs, cards and chips |
| `src/utils/chapters.ts` | Icon and colours for each chapter, currently hard-coded Tailwind colours |
| `src/index.css` | `@font-face` rules, base styles, animations and print styles |
| `src/design/plotTheme.ts` | Plotly theme, which reads the `--plot-*` tokens |
| `src/store/theme.ts` | Theme modes and the browser `theme-color` values |
| `src/components/layout/` | Header, sidebar, search, footer, theme switch and page shell |
| `src/pages/` | Home, Chapter, Method (solver), About, Licenses, Terms, Privacy, Disclaimer, Not found |
| `src/components/` | Form, fields, keypads, tabs, results, steps, tables, graph, code and toasts |
| `index.html` | Font preloads, `theme-color` and social tags |
| `src/components/StepsPanel.tsx`, `DataTable.tsx`, `PlotPanel.tsx`, `ResultPanel.tsx` | The parts described in section 9 |
| `docs/design.md` | The **old** design system. Replace its content in the last phase. |

Colours are hard-coded in `HomePage.tsx`, `ChapterPage.tsx`, `AboutPage.tsx`, `SearchBar.tsx`, `Sidebar.tsx`, `SidebarChapter.tsx`, `NotFoundPage.tsx`, `AppLayout.tsx`, `MethodSolverPage.tsx` and `chapters.ts`. Changing only `tokens.css` would leave the old indigo and slate in those files.

---

# 13. What must keep working

This changes the look, the layout and the reading experience. Do not change the backend, the API types, the solving logic, the validation or the export content.

**Solving**
- All 51 methods use one schema-driven form. Never build a special page for one method.
- The form keeps the id `method-form` and stays mounted when the inputs are hidden, because the toolbar's Solve button submits it.
- If a hidden input is invalid, the inputs open again and the first bad field gets focus.
- Choosing an example, Clear, Share, Copy, PDF, CSV and Print all stay available.
- Exports use the inputs behind the displayed answer (`solvedInputs`), not later edits.
- A late answer never appears under another method or example.

**Results**
- All seven existing sections stay, with their ids. Flowchart is added.
- The step player keeps play, pause, previous, next and speed.
- Every state has a design: empty, loading, solved, stopped at the iteration limit, diverged, failed, request error, server waking and server offline.

**Navigation**
- All routes in `src/App.tsx` stay the same.
- These shortcuts stay: `Ctrl/⌘ K` and `/` for search, `?` for the shortcut sheet, `Ctrl/⌘ Enter` to solve, `Alt 1–7` for the sections, `F` for focus mode, `Esc` to close. `Ctrl F` belongs to the browser.
- Focus mode never clears what the student typed.
- Favourites, recent methods, the phone drawer and the resizable input pane stay.
- Keep the saved-data keys, such as `nms-theme`, `nms-sidebar` and `nms.workspace.input-width`, so returning students keep their settings.

**Legal pages**
- Leave the `[OWNER…]` placeholders in `src/content/site.ts` alone. They need the owner's information.

---

# 14. Quality rules

**Clear and well ordered**
1. The eye lands on the answer first, then its status, then the steps, then the evidence. Squint at a screenshot to check.
2. Everything lines up on a few shared edges. Nothing is nearly aligned.
3. Numbers in a column line up at the decimal point.
4. Every formula uses KaTeX and is never cut off.
5. Matrices always have brackets.
6. Colour always has a meaning. Most of the page is ink on paper.

**Do not use** gradient text, glows, frosted glass, floating maths symbols, fake graphs or numbers, rows of statistics or feature cards, small all-caps labels above headings, icons in tinted squares beside every heading, or hover lift on every card.

**Easy to use for everyone**
- Contrast is at least 4.5:1 for text and 3:1 for input borders, icons with meaning and focus outlines. Use `--color-border-strong` for input borders.
- Colour is never the only signal. Add a word, a shape or weight.
- Everything works by keyboard, with a clear focus outline and a sensible order.
- The page works at 200% browser zoom.

**Fast**
- Plotly stays lazy-loaded. Add no UI, icon, animation or diagram library.
- A solution with 37 steps, 64 rows and a graph scrolls smoothly on a mid-range phone.

**Words**
- Use the words of the course: iteration, tolerance, error, root, interval, node, step size.
- Use sentence case and plain verbs. A button says what it does, and keeps that name everywhere.
- Errors say what went wrong and what to do next.
- Do not add claims, numbers or translations that the project does not already have.

---

# 15. How to do the work

## 15.1 Before you start
1. Read this whole file, then the files listed in section 12.
2. Run `git status`. If there are changes you did not make, other than this file, stop and ask the owner.
3. Confirm that `git merge-base --is-ancestor 3fca2a8 HEAD` succeeds. If not, ask which branch to start from.
4. Create a branch named `redesign/numerical-notebook`. Never work on `main`.
5. Run the checks in 15.3 and note the result as your starting point.
6. Take "before" screenshots of Home, one chapter page and one solved method page.

## 15.2 Phases
Make one commit at the end of each phase, and only when its checks pass.

| Phase | Work | Stop here? |
|---|---|---|
| **1. Foundation and proof** | Tokens, fonts and licences, paper look, display size, header, Home, and the method page with Problem, Answer, Steps and Table for Bisection in all five layouts | **Yes.** Show screenshots at 390, 1366 and 1920 px, and at 1920 px in TV size. Wait for approval |
| **2. Complete solution** | All kinds in section 10, all fields and keypads, graph, linking, locking digits, theory, pseudocode, code and every state | No |
| **3. Flowcharts** | The component, then the charts chapter by chapter, each checked against its pseudocode | **Yes.** Show one chart from each chapter, so the owner can check them |
| **4. The rest** | Sidebar, drawer, search, shortcuts, chapter pages, About, legal pages, Not found, toasts and footer | No |
| **5. Finish** | Print, paper and dark themes, all sizes again, removal of unused styles and fonts, and new content for `docs/design.md` | Final report |

If part of this design does not work with real content, choose the simplest version that keeps the principles in section 3, and say so in the report.

## 15.3 Checks
Run these in `frontend/` before each commit. All must pass:

```
npm run lint
npm run typecheck
npm run test
npm run build
```

At the end of phases 2, 4 and 5, also check:
- **Browser tests:** `npm run test:style`, with the frontend on port 5173 and the backend running. `README.md` says how to start them.
- **Screen sizes:** take screenshots of Home and a solved method page at every size below. Look for sideways scroll, cut-off content, empty areas and overlapping parts.

| Size (px) | Stands for |
|---|---|
| 320 × 640, 390 × 844 | Small and normal phone |
| 844 × 390 | Phone held sideways |
| 768 × 1024, 1024 × 768 | Tablet, both ways |
| 1366 × 768, 1440 × 900 | Laptops |
| 1920 × 1080 | Monitor, and also TV size |
| 2560 × 1440, 3840 × 2160 | Large monitor and 4K, and also TV size |

- **Contrast:** run axe through `@axe-core/playwright` in all three themes. Axe cannot judge text over the squared paper, so also check the text colours against `--sheet-grid`.
- **Real problems:** solve one example of every kind in section 10, one method with 64 rows, and the Crout example with a zero pivot, which is meant to fail.
- **The questions:** for each kind, answer the questions in section 1 from the screenshot alone. Note any you cannot answer.
- **Keyboard and touch:** solve one problem from start to finish with the keyboard only, and one with touch at phone size.
- **Print:** save a solved page as PDF and read it through.

**Tests:**
- Tests that check behaviour must keep passing. If one fails, fix the code.
- Tests tied to the old look or the old tabs may be updated, if they still check the same thing. List each one in the report with the reason.
- Never delete, skip or weaken a test to make it pass.
- Add tests for the step link, the locking digits, the splitting of working into lines, the flowchart data, the display size and the index.
- For the locking digits, cover a root, a vector, a negative number, a value such as 1.999 on its way to 2.000, the Power Method, and a run that did not converge.

## 15.4 Limits
- Do not push, merge or open a pull request. The owner does that.
- Commit only files that belong to the redesign.
- Do not add packages without asking.
- Do not send project details to outside services.

## 15.5 Final report
Keep it to one page:
1. What changed, in a few sentences.
2. The result of each check, including anything that failed or was not run.
3. Tests that were updated, and why.
4. Where the result differs from this file, and why.
5. Any place where the pseudocode and the solver code disagree.
6. Before and after screenshots.
7. Anything the owner needs to decide.
