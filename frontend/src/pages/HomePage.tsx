import { type FormEvent, type ReactNode, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { LatexView } from "../components/LatexView";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { EmptyState } from "../components/ui/EmptyState";
import { ErrorState } from "../components/ui/ErrorState";
import { usePageTitle } from "../hooks/usePageTitle";
import { selectChapterMethods, useCatalogStore } from "../store/catalog";
import { useSidebarStore } from "../store/sidebar";
import type { MethodMeta } from "../types/api";
import { chapterProblem } from "../utils/chapters";
import { SHARE_STATE_PARAM, encodeShareState } from "../utils/shareState";
import { ui } from "../utils/ui";

/** The first worked example of the Bisection Method, with the solver's own values. */
const EXAMPLE = { function: "x^3 - x - 1", a: "1", b: "2" };

const EXAMPLE_STEPS = [
  {
    latex:
      "\\begin{aligned}c_1 &= \\frac{1 + 2}{2} = 1.5\\\\ f(c_1) &= 0.875\\end{aligned}",
    note: "The root is in the left half, so b becomes 1.5.",
  },
  {
    latex:
      "\\begin{aligned}c_2 &= \\frac{1 + 1.5}{2} = 1.25\\\\ f(c_2) &= -0.296875\\end{aligned}",
    note: "The root is in the right half, so a becomes 1.25.",
  },
];

/** Home: the contents page of the notebook, then one problem to try. */
export function HomePage() {
  usePageTitle();

  return (
    <div className="@container space-y-6">
      <Contents />
      <Example />
    </div>
  );
}

/** Every method in the order of the course, under the kind of problem its chapter solves. */
function Contents() {
  return (
    <section id="chapters" className="page-sheet sheet squared margin-line">
      <div className="margin-content pb-8 pt-7">
        <h1 className="text-2xl font-bold text-ink @[40rem]:text-3xl">Numerical Methods</h1>
        <p className="reading mt-2 text-ink-muted">
          For ENSH 252 at IOE, Tribhuvan University. Pick a method, type your problem, and read every
          step of the working.
        </p>
        <OwnMethods />
        <ChapterList />
      </div>
    </section>
  );
}

/** Recent and favourite methods, once the student has any. */
function OwnMethods() {
  const methods = useCatalogStore((state) => state.methods);
  const recent = useSidebarStore((state) => state.recent);
  const favorites = useSidebarStore((state) => state.favorites);
  const find = (ids: string[]): MethodMeta[] =>
    ids.flatMap((id) => methods.find((method) => method.id === id) ?? []);
  const groups = [
    { title: "Favorites", items: find(favorites) },
    { title: "Recent", items: find(recent) },
  ].filter(({ items }) => items.length > 0);
  if (groups.length === 0) return null;

  return (
    <dl className="mt-4">
      {groups.map(({ title, items }) => (
        <div key={title} className="flex flex-wrap items-baseline gap-x-5">
          <dt className="text-sm font-bold text-ink">{title}</dt>
          {items.map((method) => (
            <dd key={method.id}>
              <MethodLink method={method} />
            </dd>
          ))}
        </div>
      ))}
    </dl>
  );
}

function MethodLink({ method }: { method: MethodMeta }) {
  return (
    <Link
      to={`/methods/${method.id}`}
      className="inline-flex min-h-11 items-center text-ink underline decoration-line-strong underline-offset-4 hover:text-accent hover:decoration-current sm:min-h-8"
    >
      {method.name.replace(/(?<!'s) Method$/, "")}
    </Link>
  );
}

function ChapterList() {
  const chapters = useCatalogStore((state) => state.chapters);
  const methods = useCatalogStore((state) => state.methods);
  const status = useCatalogStore((state) => state.status);
  const error = useCatalogStore((state) => state.error);
  const load = useCatalogStore((state) => state.load);

  if (status === "loading" || status === "idle") {
    return <LoadingSkeleton lines={8} className="mt-8 max-w-3xl" />;
  }
  if (status === "error" && error) {
    return (
      <ErrorState
        title="The methods could not load"
        error={error}
        onRetry={() => void load(true)}
        retryLabel="Try again"
        className="mt-8"
      />
    );
  }
  if (chapters.length === 0) {
    return (
      <EmptyState
        title="No chapters yet"
        description="The list of methods is empty. Load it again to get the latest one."
        action={
          <button type="button" onClick={() => void load(true)} className={ui.btn}>
            Load again
          </button>
        }
      />
    );
  }

  return (
    <ol className="mt-6">
      {chapters.map((chapter) => (
        <li
          key={chapter.id}
          className="relative grid gap-x-10 gap-y-1 border-t border-line-strong py-4 @[56rem]:grid-cols-[15rem_1fr]"
        >
          <span
            aria-hidden="true"
            className="margin-number pt-4 font-serif text-lg font-bold leading-7 text-accent"
          >
            {chapter.number}
          </span>
          <div>
            <h2 className="text-lg font-bold leading-7">
              <Link
                to={`/chapters/${chapter.id}`}
                className="touch-link text-ink underline-offset-4 hover:underline"
              >
                {chapter.title}
              </Link>
            </h2>
            <p className="text-ink">
              <LatexView latex={chapterProblem(chapter.id)} />
            </p>
          </div>
          <ul className="gap-x-8 @[40rem]:columns-[19rem]">
            {selectChapterMethods(methods, chapter.id).map((method) => (
              <li key={method.id} className="break-inside-avoid">
                <MethodLink method={method} />
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

/** A real problem in the real style. The three values can be changed before it is opened. */
function Example() {
  const navigate = useNavigate();
  const [problem, setProblem] = useState(EXAMPLE);

  function solve(event: FormEvent): void {
    event.preventDefault();
    const number = (text: string): number | string =>
      text.trim() === "" || Number.isNaN(Number(text)) ? text : Number(text);
    const state = encodeShareState({
      method: "bisection",
      inputs: {
        function: problem.function,
        a: number(problem.a),
        b: number(problem.b),
        tolerance: 1e-6,
        max_iterations: 50,
      },
      tab: "answer",
    });
    void navigate(`/methods/bisection?${SHARE_STATE_PARAM}=${state}`);
  }

  const field = (key: keyof typeof EXAMPLE, name: string, width: string): ReactNode => (
    <input
      type="text"
      aria-label={name}
      spellCheck={false}
      autoComplete="off"
      value={problem[key]}
      onChange={(event) => setProblem({ ...problem, [key]: event.target.value })}
      className={`${ui.input} ${width} !w-auto min-w-0 font-mono`}
    />
  );

  return (
    <section aria-labelledby="example-heading" className="page-sheet sheet squared">
      <div className="grid @[56rem]:grid-cols-2">
        <div className="px-5 py-7 @[56rem]:px-10">
          <h2 id="example-heading" className="text-xl font-bold text-ink">
            Find where a curve crosses zero
          </h2>
          <form onSubmit={solve} className="mt-4 space-y-3">
            <p className="flex items-center gap-3">
              <LatexView latex="f(x) =" />
              {field("function", "Function f(x)", "max-w-64 flex-1")}
            </p>
            <p className="flex flex-wrap items-center gap-3">
              between
              {field("a", "Lower bound a", "max-w-20")}
              and
              {field("b", "Upper bound b", "max-w-20")}
              <button type="submit" className={`${ui.btnPrimary} min-h-11`}>
                Solve
              </button>
            </p>
          </form>
          <div className="mt-6">
            <ExampleGraph />
          </div>
        </div>

        <div className="margin-line relative">
          <div className="margin-content py-7">
            <p className="reading text-ink-muted">
              Bisection on <LatexView latex="x^3 - x - 1" /> begins like this:
            </p>
            <ol className="mt-4 space-y-5">
              {EXAMPLE_STEPS.map((step, index) => (
                <li key={index} className="relative">
                  <span
                    aria-hidden="true"
                    className="margin-number text-sm font-bold leading-7 text-accent"
                  >
                    {index + 1}
                  </span>
                  <h3 className="font-serif text-lg font-bold text-ink">Iteration {index + 1}</h3>
                  <div className="working mt-1">
                    <LatexView latex={step.latex} display />
                  </div>
                  <p className="reading mt-1">{step.note}</p>
                </li>
              ))}
            </ol>
            <p className="reading mt-5 text-ink-muted">and ends after 20 iterations:</p>
            <p className="answer-box mt-2 font-serif text-2xl font-bold text-ink">
              Root = <span className="figures">1.324718</span>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

const GRAPH = { width: 320, height: 200, left: 0.7, right: 2.1, bottom: -2, top: 5.6 };
const plotX = (x: number): number =>
  ((x - GRAPH.left) / (GRAPH.right - GRAPH.left)) * GRAPH.width;
const plotY = (y: number): number =>
  ((GRAPH.top - y) / (GRAPH.top - GRAPH.bottom)) * GRAPH.height;
const CURVE = Array.from({ length: 41 }, (_, index) => {
  const x = GRAPH.left + (index / 40) * (GRAPH.right - GRAPH.left);
  return `${plotX(x).toFixed(1)},${plotY(x ** 3 - x - 1).toFixed(1)}`;
}).join(" ");

/** The curve of the example, drawn as plain SVG so that Home stays light. */
function ExampleGraph() {
  const zero = plotY(0);
  return (
    <svg
      viewBox={`0 0 ${GRAPH.width} ${GRAPH.height}`}
      role="img"
      aria-label="The curve x³ − x − 1 crosses the x-axis at 1.324718, between 1 and 2"
      className="plain w-full max-w-[28rem] border border-line"
    >
      <line
        x1="0"
        x2={GRAPH.width}
        y1={zero}
        y2={zero}
        stroke="var(--color-border-strong)"
        strokeWidth="1.5"
      />
      {[1, 1.5, 2].map((x) => (
        <g key={x}>
          <line
            x1={plotX(x)}
            x2={plotX(x)}
            y1={zero - 4}
            y2={zero + 4}
            stroke="var(--color-border-strong)"
            strokeWidth="1.5"
          />
          <text
            x={plotX(x)}
            y={zero + 20}
            textAnchor="middle"
            fontSize="13"
            fill="var(--color-text-muted)"
          >
            {x}
          </text>
        </g>
      ))}
      <polyline points={CURVE} fill="none" stroke="var(--color-accent)" strokeWidth="2.5" />
      <circle cx={plotX(1.324718)} cy={zero} r="5" fill="var(--margin-line)" />
      <text
        x={plotX(1.324718) - 6}
        y={zero - 14}
        textAnchor="end"
        fontSize="14"
        fontWeight="700"
        fill="var(--color-text)"
      >
        1.324718
      </text>
    </svg>
  );
}
