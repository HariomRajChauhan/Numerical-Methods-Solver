import { Link } from "react-router-dom";

import { site } from "../../content/site";

const LINK =
  "inline-flex min-h-8 items-center underline-offset-4 hover:text-ink hover:underline pointer-coarse:min-h-11";

/** One line: whose work this is, the source and the legal pages. */
export function Footer({ onOpenShortcuts }: { onOpenShortcuts: () => void }) {
  return (
    <footer className="site-footer no-print border-t border-line px-[var(--page-pad)] py-4 text-sm text-ink-muted">
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-1">
        <p>
          © {site.year} {site.owner.name}, {site.license.mode.replace(/-/g, " ")}
        </p>
        <ul className="flex flex-wrap items-center gap-x-5">
          <li>
            <Link to="/about" className={LINK}>
              About
            </Link>
          </li>
          <li>
            <a href={site.repoUrl} target="_blank" rel="noreferrer" className={LINK}>
              Source
            </a>
          </li>
          <li>
            <button type="button" onClick={onOpenShortcuts} className={LINK}>
              Keyboard shortcuts
            </button>
          </li>
          <li>
            <Link to="/legal/licenses" className={LINK}>
              Licenses
            </Link>
          </li>
          <li>
            <Link to="/legal/terms" className={LINK}>
              Terms
            </Link>
          </li>
          <li>
            <Link to="/legal/privacy" className={LINK}>
              Privacy
            </Link>
          </li>
          <li>
            <Link to="/legal/disclaimer" className={LINK}>
              Disclaimer
            </Link>
          </li>
        </ul>
      </div>
    </footer>
  );
}
