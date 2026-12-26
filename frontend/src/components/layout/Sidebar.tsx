import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type CSSProperties } from "react";
import { NavLink, useParams } from "react-router-dom";

import { useCatalogStore } from "../../store/catalog";
import { useSidebarStore } from "../../store/sidebar";
import { ui } from "../../utils/ui";
import { EmptyState } from "../ui/EmptyState";
import { ErrorState } from "../ui/ErrorState";
import { Icon } from "../ui/Icon";
import { SidebarChapter } from "./SidebarChapter";
import { SidebarOpenHandle } from "./SidebarOpenHandle";
import { ThemeToggle } from "./ThemeToggle";

interface SidebarProps {
  /** Called after navigation on mobile (to close the drawer). */
  onNavigate?: () => void;
  /**
   * `drawer` renders the full navigation tree at 100% width for the mobile
   * drawer.
   */
  variant?: "desktop" | "drawer";
  /** Extra classes for the desktop container (e.g. responsive visibility). */
  className?: string;
}

/**
 * Normal expanded sidebar (and mobile drawer). Rail mode has been completely removed.
 */
export function Sidebar({ onNavigate, variant = "desktop", className }: SidebarProps) {
  const { chapterId, methodId } = useParams<{ chapterId?: string; methodId?: string }>();
  const isDrawer = variant === "drawer";

  const mode = useSidebarStore((state) => state.mode);
  const width = useSidebarStore((state) => state.width);
  const recent = useSidebarStore((state) => state.recent);
  const favorites = useSidebarStore((state) => state.favorites);
  const focusMode = useSidebarStore((state) => state.focusMode);
  const setMode = useSidebarStore((state) => state.setMode);
  const cycle = useSidebarStore((state) => state.cycle);
  const addRecent = useSidebarStore((state) => state.addRecent);
  const toggleFavorite = useSidebarStore((state) => state.toggleFavorite);
  const isFavorite = useSidebarStore((state) => state.isFavorite);
  const isRecent = useSidebarStore((state) => state.isRecent);
  const setFocusMode = useSidebarStore((state) => state.setFocusMode);

  const chapters = useCatalogStore((state) => state.chapters);
  const methods = useCatalogStore((state) => state.methods);
  const status = useCatalogStore((state) => state.status);
  const error = useCatalogStore((state) => state.error);
  const load = useCatalogStore((state) => state.load);
  const [isDragging] = useState(false);

  const navRef = useRef<HTMLElement | null>(null);
  const autoScrollKey = useRef<string | null>(null);

  const activeChapterId =
    chapterId ?? methods.find((method) => method.id === methodId)?.chapter;
  const isHidden = !isDrawer && mode === "hidden";

  // Track recent methods when the route changes to a method page.
  useEffect(() => {
    if (methodId && !isRecent(methodId)) {
      addRecent(methodId);
    }
  }, [methodId, isRecent, addRecent]);

  // Ctrl+B / ⌘B cycles sidebar state (expanded → hidden → expanded).
  useEffect(() => {
    if (isDrawer) return;
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable === true;
      if (typing) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "b") {
        event.preventDefault();
        cycle();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [cycle, isDrawer]);

  // F toggles focus mode; Escape exits it.
  useEffect(() => {
    if (isDrawer) return;
    function handleFocusKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable === true;
      if (typing) return;
      // Ctrl+F / ⌘F must stay the browser's own "find in page".
      if (event.key.toLowerCase() === "f" && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        setFocusMode(!focusMode);
      } else if (event.key === "Escape") {
        event.preventDefault();
        setFocusMode(false);
      }
    }
    document.addEventListener("keydown", handleFocusKey);
    return () => document.removeEventListener("keydown", handleFocusKey);
  }, [setFocusMode, focusMode, isDrawer]);

  // Bring the active method (or chapter) into the visible part of the nav when
  // the route changes or the sidebar becomes visible again. The ref key makes
  // this a one-shot per route/visibility change, so catalogue re-renders and
  // live-data updates never steal the user's scroll position.
  useEffect(() => {
    if (isHidden) return;
    const nav = navRef.current;
    if (!nav) return;

    const routeKey = methodId
      ? `method:${methodId}`
      : chapterId
        ? `chapter:${chapterId}`
        : "root";
    const visibilityKey = isDrawer ? "drawer" : mode;
    const key = `${routeKey}|${visibilityKey}`;
    if (autoScrollKey.current === key) return;

    const frame = window.requestAnimationFrame(() => {
      const active =
        nav.querySelector<HTMLElement>('a[aria-current="page"]') ??
        nav.querySelector<HTMLElement>('[data-active-chapter="true"]');
      if (!active) return;
      active.scrollIntoView({ block: "nearest", inline: "nearest" });
      autoScrollKey.current = key;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [methodId, chapterId, isDrawer, mode, isHidden, status]);

  /** Move focus without letting the browser jump the page, then reveal it. */
  function focusNavItem(item: HTMLElement): void {
    item.focus({ preventScroll: true });
    item.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  function handleNavKeyDown(event: ReactKeyboardEvent<HTMLElement>): void {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const nav = navRef.current;
    const target = event.target as HTMLElement | null;
    if (!nav || !target) return;

    const items = Array.from(
      nav.querySelectorAll<HTMLElement>('a[href], summary, button:not([disabled])')
    ).filter((item) => item.offsetParent !== null);
    const currentIndex = items.indexOf(target);
    if (currentIndex === -1) return;

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      const next = items[Math.min(items.length - 1, Math.max(0, currentIndex + step))];
      focusNavItem(next);
      return;
    }

    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      focusNavItem(items[event.key === "Home" ? 0 : items.length - 1]);
      return;
    }

    if (event.key === "PageDown" || event.key === "PageUp") {
      event.preventDefault();
      const direction = event.key === "PageDown" ? 1 : -1;
      nav.scrollTop += direction * nav.clientHeight * 0.8;

      // Keep a focused item visible after paging: focus the item nearest the
      // new centre of the nav, which scrolls to it without jumping the page.
      const navRect = nav.getBoundingClientRect();
      const centre = navRect.top + navRect.height / 2;
      const visible = items
        .map((item) => ({ item, rect: item.getBoundingClientRect() }))
        .filter(({ rect }) => rect.bottom > navRect.top && rect.top < navRect.bottom);
      if (visible.length > 0) {
        visible.sort(
          (a, b) =>
            Math.abs(centre - (a.rect.top + a.rect.height / 2)) -
            Math.abs(centre - (b.rect.top + b.rect.height / 2))
        );
        focusNavItem(visible[0].item);
      }
    }
  }

  // The desktop placeholders keep the sidebar's own width and visibility; without
  // them they would sit beside the page on a phone and squeeze it.
  const placeholderClass = isDrawer ? "" : `shrink-0 ${className ?? ""}`;
  const placeholderStyle: CSSProperties | undefined = isDrawer ? undefined : { width };

  if ((status === "loading" || status === "idle" || status === "error") && isHidden) {
    return <SidebarOpenHandle />;
  }

  if (status === "loading" || status === "idle") {
    return (
      <div className={`space-y-4 px-4 py-5 ${placeholderClass}`} style={placeholderStyle}>
        <div className="h-8 w-3/4 skeleton-shimmer rounded-control bg-line" />
        <div className="h-3 w-full skeleton-shimmer rounded-control bg-line" />
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className={`p-3 ${placeholderClass}`} style={placeholderStyle}>
        <ErrorState
          compact
          title="Navigation unavailable"
          error={error}
          onRetry={() => void load(true)}
          retryLabel="Retry"
        />
      </div>
    );
  }

  const available = methods.filter((method) => method.status === "available").length;
  const total = methods.length;
  const percent = total === 0 ? 0 : Math.round((available / total) * 100);

  const sidebarClasses = isDrawer
    ? "site-sidebar no-print flex h-full w-full flex-col overflow-hidden bg-[color:var(--color-surface)]"
    : `
    site-sidebar no-print sticky flex shrink-0 flex-col overflow-hidden
    bg-[color:var(--color-surface)]/40 backdrop-blur-sm
    ${isDragging ? "" : "transition-[width] duration-150 ease-out"}
    shadow-[inset_-1px_0_0_0_rgb(226_232_240/0.7)] dark:shadow-[inset_-1px_0_0_0_rgb(255_255_255/0.06)]
    ${className ?? ""}
  `;

  const sidebarWidth = isDrawer ? "100%" : isHidden ? 0 : Math.min(420, Math.max(240, width));

  const sidebarStyle: CSSProperties = isDrawer
    ? {
        width: "100%",
        minWidth: "100%",
        maxWidth: "100%",
        height: "100%",
      }
    : {
        width: sidebarWidth,
        minWidth: sidebarWidth,
        maxWidth: sidebarWidth,
        position: "sticky",
        top: "var(--header-height)",
        height: "calc(100dvh - var(--header-height))",
        zIndex: 40,
        left: 0,
      };

  const contentWidth: CSSProperties = {
    width: sidebarWidth,
    minWidth: sidebarWidth,
    maxWidth: sidebarWidth,
  };

  return (
    <>
      {/* Hidden state: floating open handle at left edge */}
      {isHidden && <SidebarOpenHandle />}

      {/* Sidebar itself */}
      <aside
        aria-label="Navigation"
        aria-hidden={isHidden}
        className={sidebarClasses}
        style={sidebarStyle}
      >
        <div
          className="flex h-full min-h-0 w-full flex-col"
          style={contentWidth}
          inert={isHidden ? true : undefined}
        >
          {/* Fixed part: course progress */}
          <div className="shrink-0 px-3 pt-3">
            <div
              className="w-full rounded-2xl border border-[color:var(--color-accent-soft-line)] bg-[color:var(--color-accent-soft)] p-3"
              style={{ minWidth: 0 }}
            >
              <div className="flex items-center justify-between gap-2">
                <p className={ui.sectionLabel}>Course progress</p>
                <span className="rounded-full bg-[color:var(--color-surface)] px-2 py-0.5 text-[10px] font-semibold text-[color:var(--color-accent)] ring-1 ring-inset ring-[color:var(--color-accent-soft-line)]">
                  {percent}%
                </span>
              </div>
              <p className="mt-1.5 text-sm font-semibold text-[color:var(--color-ink)]">
                {available} of {total} methods ready
              </p>
              <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-[color:var(--color-border)]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-[width] duration-500"
                  style={{ width: `${percent}%` }}
                />
              </div>
              {total > available && (
                <p className="mt-2 text-[11px] leading-relaxed text-[color:var(--color-ink-muted)]">
                  {total - available} syllabus method{total - available === 1 ? "" : "s"} coming soon
                </p>
              )}
            </div>
          </div>

          {/* Fixed part: search field (opens Ctrl-K palette) */}
          <div className="shrink-0 px-3 pt-4" style={{ minWidth: 0 }}>
            <button
              type="button"
              onClick={() => {
                if (isDrawer) onNavigate?.();
                // After the drawer has closed and returned focus to its trigger.
                window.setTimeout(() => {
                  document.dispatchEvent(
                    new KeyboardEvent("keydown", { key: "k", ctrlKey: true, cancelable: true }),
                  );
                }, 0);
              }}
              aria-keyshortcuts="Control+K"
              title="Search methods — Ctrl+K / ⌘K"
              className="flex w-full min-w-0 items-center gap-2 rounded-xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] px-3.5 py-2.5 text-sm text-left text-[color:var(--color-ink)] transition hover:bg-[color:var(--color-surface-2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--color-accent)]"
            >
              <Icon name="search" size={16} className="text-[color:var(--color-ink-muted)]" />
              <span className="flex-1 truncate">
                Search <span className="sr-only">methods</span>
              </span>
              <kbd
                aria-hidden="true"
                className="shrink-0 rounded border border-[color:var(--color-border)] bg-[color:var(--color-surface-2)] px-1 font-mono text-[10px] text-[color:var(--color-ink-muted)]"
              >
                Ctrl+K
              </kbd>
            </button>
          </div>

          {/* Scrollable navigation tree */}
          <nav
            ref={navRef}
            aria-label="Chapters and methods"
            data-testid="sidebar-nav"
            onKeyDown={handleNavKeyDown}
            className="mt-4 flex-auto min-h-0 overflow-y-auto overscroll-contain scroll-slim px-3 pb-3"
          >
            <div className="space-y-1">
              <p className={`px-2 pb-1 ${ui.sectionLabel}`}>Chapters</p>
              {chapters.length === 0 && (
                <EmptyState
                  compact
                  icon="layers"
                  title="No chapters"
                  description="Reload the catalogue to populate the syllabus."
                  action={
                    <button
                      type="button"
                      onClick={() => void load(true)}
                      className={ui.btn}
                    >
                      <Icon name="refresh" size={13} />
                      Reload
                    </button>
                  }
                />
              )}
              {chapters.map((chapter) => (
                <SidebarChapter
                  key={chapter.id}
                  chapter={chapter}
                  methods={methods}
                  activeChapterId={activeChapterId}
                  activeMethodId={methodId}
                  onChapterClick={() => {}}
                  onMethodClick={() => onNavigate?.()}
                  onNavigate={onNavigate}
                />
              ))}
            </div>

            {/* Recent section */}
            {recent.length > 0 && (
              <div className="mt-4 space-y-1">
                <p className={`px-2 pb-1 ${ui.sectionLabel}`}>Recent</p>
                <ul className="space-y-0.5">
                  {recent.map((id) => {
                    const method = methods.find((m) => m.id === id);
                    if (!method) return null;
                    return (
                      <li key={id}>
                        <NavLink
                          to={`/methods/${method.id}`}
                          onClick={() => {
                            addRecent(id);
                            onNavigate?.();
                          }}
                          className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11px] transition text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.04] dark:hover:text-white`}
                          title={method.name}
                        >
                          <span className="min-w-0 flex-1 truncate">{method.name}</span>
                          {isFavorite(id) && (
                            <Icon
                              name="star"
                              size={11}
                              className="shrink-0 text-amber-500"
                            />
                          )}
                        </NavLink>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {/* Favorites section */}
            {favorites.length > 0 && (
              <div className="mt-4 space-y-1">
                <p className={`px-2 pb-1 ${ui.sectionLabel}`}>Favorites</p>
                <ul className="space-y-0.5">
                  {favorites.map((id) => {
                    const method = methods.find((m) => m.id === id);
                    if (!method) return null;
                    return (
                      <li key={id} className="flex items-center gap-1">
                        <NavLink
                          to={`/methods/${method.id}`}
                          onClick={onNavigate}
                          className="min-w-0 flex-1 truncate rounded-lg px-2.5 py-1.5 text-[11px] text-slate-600 transition hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.04] dark:hover:text-white"
                          title={method.name}
                        >
                          {method.name}
                        </NavLink>
                        <button
                          type="button"
                          onClick={() => toggleFavorite(id)}
                          aria-label={`Remove ${method.name} from favorites`}
                          title="Remove from favorites"
                          className="shrink-0 rounded p-1 text-slate-500 transition hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.04] dark:hover:text-white"
                        >
                          <Icon name="close" size={11} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </nav>

          {/* Fixed part: footer with theme control */}
          <div className="shrink-0 space-y-1 border-t border-slate-200/80 px-3 py-2 dark:border-white/[0.06]">
            <div className="px-2 pb-1">
              <ThemeToggle />
            </div>
            {!isDrawer && (
              <button
                type="button"
                onClick={() => setMode("hidden")}
                aria-label="Hide sidebar"
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.04] dark:hover:text-white"
              >
                <Icon name="chevronLeft" size={14} />
                Hide sidebar
              </button>
            )}
            <NavLink
              to="/about"
              onClick={onNavigate}
              className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.04] dark:hover:text-white"
            >
              <Icon name="info" size={14} />
              About
            </NavLink>
          </div>
        </div>
      </aside>
    </>
  );
}
