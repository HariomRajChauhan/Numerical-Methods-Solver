import { Link } from "react-router-dom";

import { usePageTitle } from "../hooks/usePageTitle";
import { useCatalogStore } from "../store/catalog";
import { chapterVisual } from "../utils/chapters";
import { ui } from "../utils/ui";

const PRINCIPLES: { title: string; text: string }[] = [
  {
    title: "Everything in one place",
    text: "The answer, exam-style steps, iteration tables, graphs, convergence data, a flowchart, the theory and the code are on one page.",
  },
  {
    title: "No black boxes",
    text: "Each method explains itself: the formula behind it, the algorithm in pseudocode and the exact Python source that ran your problem.",
  },
  {
    title: "Safe, checked input",
    text: "Expressions are parsed with a whitelist and validated on the server. Nothing you type is ever executed, and errors are written in plain language.",
  },
  {
    title: "Made for any screen",
    text: "The same solution fits a phone, a tablet, a laptop, a large monitor and a TV.",
  },
];

const STACK =
  "React 19, TypeScript, Vite, Tailwind CSS, Plotly, KaTeX, FastAPI, NumPy, SciPy, SymPy and Python 3.11+";

export function AboutPage() {
  usePageTitle("About");
  const chapters = useCatalogStore((state) => state.chapters);

  return (
    <article className="page-sheet sheet squared margin-line @container">
      <div className="margin-content space-y-10 py-8">
        <header>
          <h1 className="text-2xl font-bold text-ink lg:text-3xl">
            A study companion for numerical methods
          </h1>
          <p className="reading mt-3">
            This platform solves the numerical-methods practicals of ENSH 252 (IOE / Tribhuvan
            University) and shows the work behind every answer: exam-style steps, iteration tables,
            an interactive graph, error and convergence information, and a downloadable report.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link to="/methods/bisection" className={`${ui.btnPrimary} min-h-11`}>
              Open Bisection
            </Link>
            <Link to="/" className={`${ui.btn} min-h-11`}>
              See all methods
            </Link>
          </div>
        </header>

        <section aria-labelledby="principles-heading">
          <h2 id="principles-heading" className="text-xl font-bold text-ink">
            Built around how students revise
          </h2>
          <dl className="mt-3 grid gap-x-12 gap-y-5 @[56rem]:grid-cols-2">
            {PRINCIPLES.map(({ title, text }) => (
              <div key={title}>
                <dt className="font-serif text-lg font-bold text-ink">{title}</dt>
                <dd className="reading">{text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="syllabus-heading">
          <h2 id="syllabus-heading" className="text-xl font-bold text-ink">
            The six syllabus chapters
          </h2>
          {chapters.length === 0 ? (
            <p className="reading mt-3">
              Non-linear equations, linear systems, interpolation, differentiation and integration,
              ODEs and PDEs.
            </p>
          ) : (
            <ol className="mt-2 max-w-[40rem]">
              {chapters.map((chapter) => (
                <li key={chapter.id} className="flex items-baseline gap-3 border-b border-line">
                  <span
                    aria-hidden="true"
                    className={`font-bold ${chapterVisual(chapter.id).text}`}
                  >
                    {chapter.number}
                  </span>
                  <Link
                    to={`/chapters/${chapter.id}`}
                    className="flex min-h-11 flex-1 items-center text-ink underline-offset-4 hover:underline"
                  >
                    {chapter.title}
                  </Link>
                  <span className="shrink-0 text-sm text-ink-muted">
                    {chapter.method_count} methods
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section aria-labelledby="notes-heading">
          <h2 id="notes-heading" className="text-xl font-bold text-ink">
            For your lab file
          </h2>
          <ul className="reading mt-3 list-disc space-y-1 pl-5">
            <li>Always cross-check the method&apos;s assumptions before quoting a result.</li>
            <li>Report downloads re-run the solver, so the numbers always match the screen.</li>
          </ul>
        </section>

        <section aria-labelledby="stack-heading">
          <h2 id="stack-heading" className="text-xl font-bold text-ink">
            How it is built
          </h2>
          <p className="reading mt-3">
            A React front end talks to a Python backend that does the numerical work. The input
            forms are generated from each method&apos;s schema, so every method works the same way.
            It uses {STACK}.
          </p>
        </section>
      </div>
    </article>
  );
}
