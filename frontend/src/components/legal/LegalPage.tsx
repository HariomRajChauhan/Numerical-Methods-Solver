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
    <div className="mx-auto max-w-4xl space-y-6">
      <header className={`p-6 sm:p-8 ${ui.card}`}>
        <p className={ui.sectionLabel}>
          {site.name} · version {site.version}
        </p>
        <p className="mt-1 text-xs text-[color:var(--color-ink-muted)]">
          Last updated: <time dateTime={site.buildDate}>{site.buildDate}</time>
        </p>
        <h1 className="font-serif-heading mt-2 text-3xl font-bold tracking-tight text-[color:var(--color-ink)] sm:text-4xl">
          {title}
        </h1>
        {intro && <p className="prose mt-3 text-sm leading-relaxed text-[color:var(--color-ink-muted)]">{intro}</p>}
      </header>

      {children}

      <footer className={`p-5 ${ui.card}`}>
        <p className="text-xs leading-relaxed text-[color:var(--color-ink-muted)]">
          © {site.year} {site.owner.name}. {site.license.mode.replace(/-/g, " ")}. These pages are a
          drafting aid, not legal advice. Source: {site.repoUrl}
        </p>
      </footer>
    </div>
  );
}

interface LegalSectionsProps {
  sections: readonly { heading: string; paragraphs: readonly string[] }[];
}

export function LegalSections({ sections }: LegalSectionsProps) {
  return (
    <>
      {sections.map((section) => (
        <section key={section.heading} className={`p-5 sm:p-6 ${ui.card}`} aria-labelledby={`legal-${slug(section.heading)}`}>
          <h2
            id={`legal-${slug(section.heading)}`}
            className="font-serif-heading text-lg font-semibold tracking-tight text-[color:var(--color-ink)]"
          >
            {section.heading}
          </h2>
          <div className="prose mt-3 space-y-3 text-sm leading-relaxed text-[color:var(--color-ink-muted)]">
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
    <Link to={site.links.about} className={`${ui.btnGhost} w-fit`}>
      <Icon name="arrowLeft" size={14} />
      Back to the app
    </Link>
  );
}
