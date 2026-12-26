import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { searchMethods, useCatalogStore } from "../../store/catalog";
import { ui } from "../../utils/ui";
import { MethodStatusBadge } from "../StatusBadge";
import { Icon } from "../ui/Icon";

/**
 * Global method search with a command-palette feel: click, ⌘K / Ctrl-K or “/”
 * to focus, arrow keys to move, Enter to open and Esc to dismiss.
 */
export function SearchBar() {
  const methods = useCatalogStore((state) => state.methods);
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const results = useMemo(() => searchMethods(methods, query).slice(0, 8), [methods, query]);
  const trimmed = query.trim();
  const showResults = open && trimmed !== "";
  const activeIndex = results.length === 0 ? 0 : Math.min(active, results.length - 1);

  useEffect(() => {
    if (!showResults) return;
    document
      .getElementById(`search-result-${activeIndex}`)
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeIndex, showResults]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent): void {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function handleShortcut(event: KeyboardEvent): void {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable === true;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        setOpen(true);
      } else if (event.key === "/" && !event.shiftKey && !typing) {
        event.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleShortcut);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleShortcut);
    };
  }, []);

  function goTo(methodId: string): void {
    setQuery("");
    setOpen(false);
    inputRef.current?.blur();
    navigate(`/methods/${methodId}`);
  }

  function move(step: number): void {
    if (results.length === 0) return;
    setOpen(true);
    setActive((current) => {
      const base = Math.min(current, results.length - 1);
      return (base + step + results.length) % results.length;
    });
  }

  return (
    <div
      ref={containerRef}
      className="search-box relative w-full max-w-xl"
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        // Defer so a click/scroll inside the palette can finish first.
        window.setTimeout(() => {
          if (!containerRef.current?.contains(document.activeElement)) setOpen(false);
        }, 0);
      }}
    >
      <label htmlFor="method-search" className="sr-only">
        Search methods
      </label>
      <div className="relative">
        <Icon
          name="search"
          size={17}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-subtle"
        />
        <input
          ref={inputRef}
          id="method-search"
          type="search"
          role="combobox"
          aria-expanded={showResults}
          aria-controls="method-search-results"
          aria-autocomplete="list"
          aria-keyshortcuts="Control+K Meta+K /"
          aria-activedescendant={
            showResults && results.length > 0 ? `search-result-${activeIndex}` : undefined
          }
          autoComplete="off"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              move(1);
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              move(-1);
            } else if (event.key === "Enter" && results.length > 0) {
              event.preventDefault();
              goTo(results[activeIndex].id);
            } else if (event.key === "Escape") {
              setOpen(false);
              inputRef.current?.blur();
            }
          }}
          placeholder="Search methods"
          className={`${ui.input} !py-2 pl-10 pr-10 sm:pr-16 [&::-webkit-search-cancel-button]:hidden`}
        />
        {trimmed === "" ? (
          <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 items-center gap-0.5 rounded-md border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-2xs font-semibold text-ink-muted sm:flex">
            ⌘K
          </kbd>
        ) : (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
            className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-control text-[color:var(--color-ink-muted)] transition hover:bg-[color:var(--color-surface-2)] hover:text-[color:var(--color-ink)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--color-accent)]"
          >
            <Icon name="close" size={14} />
          </button>
        )}
      </div>

      {showResults && (
        <div className="fixed left-1/2 top-[4.5rem] z-50 w-[calc(100vw-2rem)] max-w-[34rem] -translate-x-1/2 overflow-hidden rounded-2xl border border-line bg-surface shadow-popover lg:absolute lg:left-0 lg:right-0 lg:top-full lg:mt-2 lg:w-auto lg:max-w-none lg:translate-x-0">
          <div
            id="method-search-results"
            role="listbox"
            aria-label="Search results"
            className="max-h-[min(22rem,calc(100dvh-8rem))] overflow-y-auto overscroll-contain p-1.5 scroll-slim"
          >
            {results.length === 0 ? (
              <div className="flex items-start gap-3 px-3 py-4">
                <span className="mt-0.5 text-ink-subtle">
                  <Icon name="search" size={18} />
                </span>
                <div>
                  <p className="text-sm font-medium text-ink-muted">
                    No methods match “{trimmed}”
                  </p>
                  <p className="mt-0.5 text-xs text-ink-subtle">
                    Try a method name, a chapter or a keyword such as “root” or “integral”.
                  </p>
                </div>
              </div>
            ) : (
              results.map((method, index) => (
                <button
                  key={method.id}
                  id={`search-result-${index}`}
                  type="button"
                  role="option"
                  aria-selected={index === activeIndex}
                  tabIndex={-1}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => goTo(method.id)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                    index === activeIndex
                      ? "bg-accent-soft"
                      : "hover:bg-surface-2"
                  }`}
                >
                  <span
                    className={`hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-2xs font-semibold sm:flex ${
                      index === activeIndex
                        ? "bg-accent-solid text-on-accent"
                        : "bg-surface-2 text-ink-muted"
                    }`}
                  >
                    {method.chapter_number}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink">
                      {method.name}
                    </span>
                    <span className="block truncate text-xs text-ink-muted">
                      {method.chapter_title}
                    </span>
                  </span>
                  {method.status === "coming_soon" && (
                    <MethodStatusBadge status="coming_soon" />
                  )}
                  <Icon
                    name="arrowRight"
                    size={15}
                    className={`shrink-0 ${
                      index === activeIndex
                        ? "text-accent"
                        : "text-ink-muted"
                    }`}
                  />
                </button>
              ))
            )}
          </div>
          {results.length > 0 && (
            <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-2 text-2xs text-ink-muted">
              <span>
                {results.length} result{results.length === 1 ? "" : "s"}
              </span>
              <span className="hidden items-center gap-2 sm:flex">
                <kbd className="rounded border border-line px-1">↑</kbd>
                <kbd className="rounded border border-line px-1">↓</kbd>
                to move
                <kbd className="ml-1 rounded border border-line px-1">
                  ↵
                </kbd>
                to open
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
