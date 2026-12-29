import { Link } from "react-router-dom";

import { ConnectionStatus } from "./ConnectionStatus";
import { DisplayMenu } from "./DisplayControls";
import { SearchBar } from "./SearchBar";
import { BrandMark } from "../ui/BrandMark";
import { ui } from "../../utils/ui";
import { Icon } from "../ui/Icon";

/** Top bar: menu, name, search, display choices, focus mode and shortcuts. */
export function Header({
  onToggleSidebar,
  sidebarOpen,
  onOpenShortcuts,
  onToggleFocus,
  focusMode,
}: {
  onToggleSidebar?: () => void;
  sidebarOpen?: boolean;
  onOpenShortcuts: () => void;
  onToggleFocus: () => void;
  focusMode: boolean;
}) {
  return (
    <header className="site-header no-print sticky top-0 z-40 border-b border-[color:var(--color-border)] bg-[color:var(--color-surface)]">
      <div className="flex h-16 items-center">
        <div className="flex h-16 shrink-0 items-center pl-1 sm:pl-2">
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label="Toggle navigation menu"
            aria-expanded={sidebarOpen}
            aria-controls="mobile-navigation"
            aria-keyshortcuts="Ctrl+B Meta+B"
            title="Navigation menu (Ctrl+B / ⌘B)"
            className="inline-flex h-10 w-10 items-center justify-center rounded-control text-[color:var(--color-ink-muted)] transition hover:bg-[color:var(--color-surface-2)] hover:text-[color:var(--color-ink)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--color-accent)]"
          >
            <Icon name={sidebarOpen ? "close" : "menu"} size={19} />
            <span className="sr-only">Toggle navigation menu (Ctrl+B / ⌘B)</span>
          </button>
        </div>

        <Link
          to="/"
          aria-label="Numerical Methods Solver — home"
          className="touch-link group ml-2 flex min-w-0 shrink items-center sm:shrink-0 gap-2 rounded-control focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--color-accent)] sm:ml-3"
        >
          <BrandMark className="h-8 w-8 shrink-0 transition" />
          <span className="brand-name truncate font-serif text-base font-bold text-ink">
            Numerical Methods Solver
          </span>
        </Link>
        <div className="header-search flex min-w-11 flex-1 justify-end px-2 sm:justify-center sm:px-4">
          <SearchBar />
        </div>

        <div className="flex shrink-0 items-center gap-1 pr-2 sm:pr-3">
          <ConnectionStatus />
          <nav aria-label="Page tools" className="hidden items-center md:flex">
            <DisplayMenu />
            <button
              type="button"
              onClick={onToggleFocus}
              aria-pressed={focusMode}
              aria-label={focusMode ? "Exit focus" : "Focus"}
              title={focusMode ? "Exit focus mode (F)" : "Focus mode (F)"}
              className={ui.btnQuiet}
            >
              <Icon name="expand" size={16} />
              <span className="hidden lg:inline">Focus</span>
            </button>
            <button
              type="button"
              onClick={onOpenShortcuts}
              aria-label="Keyboard shortcuts"
              aria-keyshortcuts="?"
              title="Keyboard shortcuts (?)"
              className={ui.btnQuiet}
            >
              <Icon name="keyboard" size={16} />
            </button>
            <Link to="/about" className={`${ui.btnQuiet} hidden lg:inline-flex`}>
              About
            </Link>
          </nav>
        </div>
      </div>
    </header>
  );
}
