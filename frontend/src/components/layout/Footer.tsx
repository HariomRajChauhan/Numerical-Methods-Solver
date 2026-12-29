import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { site } from "../../content/site";
import { useCatalogStore } from "../../store/catalog";
import { Icon } from "../ui/Icon";

interface FooterProps {
  onOpenShortcuts: () => void;
}

const PRODUCT_LINKS = [
  { to: site.links.chapters, label: "Browse syllabus" },
  { to: "/methods/newton_raphson", label: "Try a popular method" },
  { to: site.links.about, label: "About the project" },
];

const LEGAL_LINKS = [
  { to: site.links.legal.licenses, label: "Licenses & notices" },
  { to: site.links.legal.terms, label: "Terms of Use" },
  { to: site.links.legal.privacy, label: "Privacy Policy" },
  { to: site.links.legal.disclaimer, label: "Disclaimer" },
];

const LINK =
  "inline-flex min-h-8 items-center gap-1.5 text-left text-sm text-ink-muted underline-offset-4 hover:text-ink hover:underline pointer-coarse:min-h-11";

/** Site footer: what this is, all chapters, the legal pages and keyboard help. */
export function Footer({ onOpenShortcuts }: FooterProps) {
  const chapters = useCatalogStore((state) => state.chapters);

  return (
    <footer className="site-footer no-print border-t border-line bg-surface">
      <div className="px-[var(--page-pad)] py-8">
        <div className="grid grid-cols-2 gap-x-8 gap-y-7 lg:grid-cols-[1.6fr_1fr_1.3fr_1fr]">
          <div className="col-span-2 max-w-md lg:col-span-1">
            <p className="font-serif font-bold text-ink">Numerical Methods Solver</p>
            <p className="mt-2 text-sm text-ink-muted">
              Exam-ready numerical methods for ENSH 252, IOE / Tribhuvan University. Use the results
              as a revision aid and always check the method&apos;s assumptions before quoting an
              answer. No account needed.
            </p>
            <a
              href="https://github.com/HariomRajChauhan/Numerical-Methods-Solver"
              target="_blank"
              rel="noreferrer"
              className={LINK}
            >
              View source
              <Icon name="external" size={13} />
            </a>
          </div>

          <LinkGroup title="Product">
            {PRODUCT_LINKS.map((link) => (
              <li key={link.label}>
                <Link to={link.to} className={LINK}>
                  {link.label}
                </Link>
              </li>
            ))}
            <li>
              <button type="button" onClick={onOpenShortcuts} className={LINK}>
                Keyboard shortcuts
              </button>
            </li>
          </LinkGroup>

          <LinkGroup title="Syllabus">
            {chapters.map((chapter) => (
              <li key={chapter.id}>
                <Link to={`/chapters/${chapter.id}`} className={LINK}>
                  {chapter.title}
                </Link>
              </li>
            ))}
          </LinkGroup>

          <LinkGroup title="Legal">
            {LEGAL_LINKS.map((link) => (
              <li key={link.label}>
                <Link to={link.to} className={LINK}>
                  {link.label}
                </Link>
              </li>
            ))}
          </LinkGroup>
        </div>

        <p className="mt-7 border-t border-line pt-4 text-sm text-ink-muted">
          © {site.year} {site.owner.name}. {site.license.mode.replace(/-/g, " ")}. Built as a study
          companion.
        </p>
      </div>
    </footer>
  );
}

function LinkGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <nav aria-label={title}>
      <h2 className="font-sans text-sm font-bold text-ink">{title}</h2>
      <ul className="mt-1">{children}</ul>
    </nav>
  );
}
