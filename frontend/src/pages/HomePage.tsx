import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { LatexView } from "../components/LatexView";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { EmptyState } from "../components/ui/EmptyState";
import { ErrorState } from "../components/ui/ErrorState";
import { Icon } from "../components/ui/Icon";
import { usePageTitle } from "../hooks/usePageTitle";
import { selectChapterMethods, useCatalogStore } from "../store/catalog";
import { useSidebarStore } from "../store/sidebar";
import type { MethodMeta } from "../types/api";
import { chapterVisual } from "../utils/chapters";
import { SHARE_STATE_PARAM, encodeShareState } from "../utils/shareState";
import { ui } from "../utils/ui";

/** The first worked example of the Bisection Method, with the solver's own values. */
const EXAMPLE = {
  method: "bisection",
  inputs: { function: "x^3 - x - 1", a: 1, b: 2, tolerance: 1e-6, max_iterations: 50 },
  tab: "answer",
};
const EXAMPLE_URL = `/methods/${EXAMPLE.method}?${SHARE_STATE_PARAM}=${encodeShareState(EXAMPLE)}`;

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

/** Home: one solved example, then every method by the kind of problem it solves. */
export function HomePage() {
  usePageTitle();

  return (
    <div className="@container space-y-10">
      <OpeningSheet />
      <OwnMethods />
      <MethodIndex />
    </div>
  );
}

function OpeningSheet() {
  const methods = useCatalogStore((state) => state.methods);

  return (
    <section className="sheet squared -mx-[var(--page-pad)] !rounded-none sm:mx-0 sm:!rounded-[0.25rem]">
      <div className="grid @[56rem]:grid-cols-2 @[56rem]:grid-rows-[auto_1fr] @[88rem]:grid-cols-[1.2fr_1fr_1fr] @[88rem]:grid-rows-none">
        <div className="px-5 py-8 @[56rem]:px-10">
          <h1 className="max-w-[20ch] text-2xl font-bold text-ink @[40rem]:text-3xl @[88rem]:text-4xl">
            Numerical methods, solved step by step
          </h1>
          <p className="reading mt-4 text-ink-muted">
            Enter your problem and read the answer, every step of the working, the table and the
            graph.
          </p>
          <p className="mt-6 text-lg text-ink">
            <LatexView latex="f(x) = x^3 - x - 1" /> on <LatexView latex="[1,\,2]" />
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Link to={EXAMPLE_URL} className={`${ui.btnPrimary} min-h-11`}>
              Open this example
            </Link>
            <button
              type="button"
              onClick={() =>
                document.dispatchEvent(
                  new KeyboardEvent("keydown", { key: "k", ctrlKey: true, cancelable: true }),
                )
              }
              className={`${ui.btn} min-h-11`}
            >
              <Icon name="search" size={16} />
              {methods.length > 0 ? `Search ${methods.length} methods` : "Search methods"}
            </button>
          </div>
        </div>

        <div className="margin-line relative @[56rem]:row-span-2 @[88rem]:row-span-1">
          <div className="margin-content py-8">
            <ol className="space-y-5">
              {EXAMPLE_STEPS.map((step, index) => (
                <li key={index} className="relative">
                  <span
                    aria-hidden="true"
                    className="margin-number text-sm font-bold leading-7 text-accent"
                  >
                    {index + 1}
                  </span>
                  <h2 className="font-serif text-lg font-bold text-ink">
                    Iteration {index + 1}
                  </h2>
                  <div className="working mt-1">
                    <LatexView latex={step.latex} display />
                  </div>
                  <p className="reading mt-1">{step.note}</p>
                </li>
              ))}
            </ol>
            <p className="mt-4 text-sm text-ink-muted">After 20 iterations</p>
            <p className="answer-box mt-2 text-2xl font-bold text-ink">
              <span className="font-serif">Root = </span>
              <span className="font-mono">1.324718</span>
            </p>
          </div>
        </div>

        <div className="px-5 pb-8 @[56rem]:col-start-1 @[56rem]:px-10 @[88rem]:col-start-auto @[88rem]:pt-10">
          <ExampleGraph />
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
    <section aria-label="Your methods" className="grid gap-6 @[56rem]:grid-cols-2">
      {groups.map(({ title, items }) => (
        <div key={title}>
          <h2 className="text-xl font-bold text-ink">{title}</h2>
          <MethodLinks methods={items} />
        </div>
      ))}
    </section>
  );
}

function MethodLinks({ methods }: { methods: MethodMeta[] }) {
  return (
    <ul className="mt-1 flex flex-wrap gap-x-5">
      {methods.map((method) => (
        <li key={method.id}>
          <Link
            to={`/methods/${method.id}`}
            className="inline-flex min-h-11 items-center text-accent underline decoration-transparent underline-offset-4 transition hover:decoration-current sm:min-h-8"
          >
            {method.name.replace(/ Method$/, "")}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Every method, under the kind of problem its chapter solves. */
function MethodIndex() {
  const chapters = useCatalogStore((state) => state.chapters);
  const methods = useCatalogStore((state) => state.methods);
  const status = useCatalogStore((state) => state.status);
  const error = useCatalogStore((state) => state.error);
  const load = useCatalogStore((state) => state.load);

  let content: ReactNode;
  if (status === "loading" || status === "idle") {
    content = <LoadingSkeleton lines={8} className="max-w-3xl" />;
  } else if (status === "error" && error) {
    content = (
      <ErrorState
        title="The methods could not load"
        error={error}
        onRetry={() => void load(true)}
        retryLabel="Try again"
      />
    );
  } else if (chapters.length === 0) {
    content = (
      <EmptyState
        icon="layers"
        title="No chapters yet"
        description="The list of methods is empty. Load it again to get the latest one."
        action={
          <button type="button" onClick={() => void load(true)} className={ui.btn}>
            <Icon name="refresh" size={14} />
            Load again
          </button>
        }
      />
    );
  } else {
    content = (
      <div className="grid gap-x-12 gap-y-8 @[40rem]:grid-cols-2 @[88rem]:grid-cols-3">
        {chapters.map((chapter) => (
          <section key={chapter.id} className="border-t-2 border-line-strong pt-3">
            <p className="flex min-h-10 items-center text-xl text-ink">
              <LatexView latex={chapterVisual(chapter.id).problem} />
            </p>
            <h3 className="mt-1 flex items-baseline justify-between gap-3 text-lg font-bold">
              <Link
                to={`/chapters/${chapter.id}`}
                className="text-ink underline-offset-4 hover:underline"
              >
                {chapter.title}
              </Link>
              <span className="shrink-0 text-sm font-normal text-ink-muted">
                {chapter.method_count} methods
              </span>
            </h3>
            <MethodLinks methods={selectChapterMethods(methods, chapter.id)} />
          </section>
        ))}
      </div>
    );
  }

  return (
    <section id="chapters" className="scroll-mt-24">
      <h2 className="mb-5 text-2xl font-bold text-ink">What do you need to solve?</h2>
      {content}
    </section>
  );
}
