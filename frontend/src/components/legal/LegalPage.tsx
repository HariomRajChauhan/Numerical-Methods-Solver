import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { site } from "../../content/site";
import { usePageTitle } from "../../hooks/usePageTitle";
import { ui } from "../../utils/ui";
import { Icon } from "../ui/Icon";

interface LegalPageProps {
  /** Short title used both in the heading and the document title. */
  title: string;
  intro?: string;
  children: ReactNode;
}

/** Shared shell for all legal routes so typography and metadata come from one place. */
export function LegalPage({ title, intro, children }: LegalPageProps) {
  usePageTitle(title);

  return (
    <article className="page-sheet sheet">
      <div className="space-y-9 break-words px-5 py-8 sm:px-10">
        <header>
          <h1 className="text-2xl font-bold text-ink lg:text-3xl">{title}</h1>
          <p className="mt-2 text-sm text-ink-muted">
            {site.name}, version {site.version}. Last updated:{" "}
            <time dateTime={site.buildDate}>{site.buildDate}</time>
          </p>
          {intro && <p className="reading mt-4">{intro}</p>}
        </header>

        {children}

        <footer className="border-t border-line pt-4 text-sm text-ink-muted">
          <p className="max-w-[75ch]">
            © {site.year} {site.owner.name}. {site.license.mode.replace(/-/g, " ")}. These pages are
            a drafting aid, not legal advice. Source: {site.repoUrl}
          </p>
        </footer>
      </div>
    </article>
  );
}

interface LegalSectionsProps {
  sections: readonly { heading: string; paragraphs: readonly string[] }[];
}

export function LegalSections({ sections }: LegalSectionsProps) {
  return (
    <>
      {sections.map((section) => (
        <section key={section.heading} aria-labelledby={`legal-${slug(section.heading)}`}>
          <h2
            id={`legal-${slug(section.heading)}`}
            className="text-xl font-bold text-ink"
         >
            {section.heading}
          </h2>
          <div className="reading mt-3 space-y-3">
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function LegalBackLink() {
  return (
    <Link to={site.links.about} className={`touch-link ${ui.btnGhost} w-fit`}>
      <Icon name="arrowLeft" size={14} />
      Back to the app
    </Link>
  );
}
