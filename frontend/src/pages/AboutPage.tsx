import { Link } from "react-router-dom";

import { site } from "../content/site";
import { usePageTitle } from "../hooks/usePageTitle";

const LINK = "text-accent underline underline-offset-4";

export function AboutPage() {
  usePageTitle("About");

  return (
    <article className="page-sheet sheet squared margin-line">
      <div className="margin-content space-y-8 py-8">
        <header>
          <h1 className="text-2xl font-bold text-ink lg:text-3xl">About</h1>
          <p className="reading mt-3">
            This site works through the practicals of ENSH 252, the numerical methods course at IOE,
            Tribhuvan University. You type a problem, and it writes the solution the way you would in
            an exam: the given values, the formula, the substitution and the result of every step.
          </p>
        </header>

        <section aria-labelledby="answers-heading">
          <h2 id="answers-heading" className="text-xl font-bold text-ink">
            Where the numbers come from
          </h2>
          <p className="reading mt-2">
            A Python program does the solving, with NumPy, SciPy and SymPy. The Code section of a
            solved problem shows the source that ran. What you type is read as mathematics and never
            run as code, so only known mathematical functions will work.
          </p>
          <p className="reading mt-3">
            The PDF and CSV files are solved again when you download them, from the inputs behind the
            answer on the screen.
          </p>
        </section>

        <section aria-labelledby="copying-heading">
          <h2 id="copying-heading" className="text-xl font-bold text-ink">
            Before you copy an answer into your lab file
          </h2>
          <ul className="reading mt-2 list-disc space-y-1 pl-5">
            <li>
              Check that the method may be used on your problem. The Theory section gives its
              conditions. Read any warning under the answer too.
            </li>
            <li>
              Read the line under the answer. A run that stopped at the iteration limit gives a last
              estimate, not a root.
            </li>
            <li>
              The working is rounded for display, so the last digit can differ from your own
              calculation.
            </li>
          </ul>
        </section>

        <section aria-labelledby="source-heading">
          <h2 id="source-heading" className="text-xl font-bold text-ink">
            Source
          </h2>
          <p className="reading mt-2">
            The code is{" "}
            <a href={site.repoUrl} target="_blank" rel="noreferrer" className={LINK}>
              on GitHub
            </a>
            . The libraries and fonts it uses are listed under{" "}
            <Link to="/legal/licenses" className={LINK}>
              Licenses
            </Link>
            .
          </p>
        </section>
      </div>
    </article>
  );
}
