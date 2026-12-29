import { useState } from "react";
import { NavLink } from "react-router-dom";

import type { ChapterInfo, MethodMeta } from "../../types/api";
import { selectChapterMethods } from "../../store/catalog";
import { chapterVisual } from "../../utils/chapters";
import { Icon } from "../ui/Icon";

interface SidebarChapterProps {
  chapter: ChapterInfo;
  methods: MethodMeta[];
  activeChapterId: string | undefined;
  activeMethodId: string | undefined;
  onChapterClick: (id: string) => void;
  onMethodClick: (id: string) => void;
  onNavigate?: () => void;
}

/** Single chapter accordion: full tree in expanded view. */
export function SidebarChapter({
  chapter,
  methods,
  activeChapterId,
  activeMethodId,
  onChapterClick,
  onMethodClick,
  onNavigate,
}: SidebarChapterProps) {
  const { text } = chapterVisual(chapter.id);
  const [expanded, setExpanded] = useState(activeChapterId === chapter.id);

  const isActiveChapter = activeChapterId === chapter.id;
  const isOpen = expanded || isActiveChapter;

  // The active chapter is rendered even when its manual accordion state is
  // closed, so navigating to a method always exposes that method in the tree.
  const chapterMethods = isOpen ? selectChapterMethods(methods, chapter.id) : [];

  return (
    <details
      key={chapter.id}
      open={isOpen}
      onToggle={(event) => setExpanded(event.currentTarget.open)}
      className="group"
    >
      <summary
        data-active-chapter={isActiveChapter ? "true" : undefined}
        className="flex cursor-pointer list-none items-center gap-2.5 rounded-control px-2 py-2 text-sm font-semibold text-ink transition hover:bg-surface-2"
        onClick={(event) => {
          event.preventDefault();
          onChapterClick(chapter.id);
          setExpanded((prev) => !prev);
        }}
      >
        <span aria-hidden="true" className={`w-4 shrink-0 text-center font-bold ${text}`}>
          {chapter.number}
        </span>
        <span className="min-w-0 flex-1 leading-snug">{chapter.title}</span>
        <Icon
          name="chevronDown"
          size={14}
          className={`shrink-0 text-ink-subtle transition ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </summary>

      <ul className="mb-2 ml-4 border-l border-line">
        <li>
          <NavLink
            to={`/chapters/${chapter.id}`}
            onClick={onNavigate}
            className="block py-1.5 pl-3.5 pr-2 text-sm text-ink-muted transition hover:bg-surface-2 hover:text-ink"
          >
            Chapter overview
          </NavLink>
        </li>
        {chapterMethods.map((method) => (
          <li key={method.id}>
            <NavLink
              to={`/methods/${method.id}`}
              onClick={() => {
                onMethodClick(method.id);
                onNavigate?.();
              }}
              title={method.summary}
              className={({ isActive }) =>
                `flex items-center gap-1.5 py-1.5 pl-3.5 pr-2 text-sm transition ${
                  isActive
                    ? "bg-accent-soft font-semibold text-accent shadow-[inset_4px_0_0_0_var(--color-accent)]"
                    : "text-ink-muted hover:bg-surface-2 hover:text-ink"
                }`
              }
              aria-current={activeMethodId === method.id ? "page" : undefined}
            >
              <span className="min-w-0 flex-1">{method.name}</span>
              {method.status === "coming_soon" && (
                <>
                  <Icon
                    name="clock"
                    size={12}
                    className="shrink-0 text-ink-subtle"
                  />
                  <span className="sr-only">Coming soon</span>
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </details>
  );
}
