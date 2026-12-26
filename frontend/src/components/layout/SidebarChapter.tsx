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
  const visual = chapterVisual(chapter.id);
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
        className="flex cursor-pointer list-none items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm font-medium text-ink-muted transition hover:bg-surface-2"
        onClick={(event) => {
          event.preventDefault();
          onChapterClick(chapter.id);
          setExpanded((prev) => !prev);
        }}
      >
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${visual.tint}`}
        >
          <Icon name={visual.icon} size={16} />
        </span>
        <div className="min-w-0 flex-1 overflow-hidden">
          <span className="block truncate leading-tight">{chapter.title}</span>
          <span className="block text-2xs font-normal text-ink-muted">
            Chapter {chapter.number} · {chapter.available_count}/{chapter.method_count}
          </span>
        </div>
        <Icon
          name="chevronDown"
          size={14}
          className={`shrink-0 text-ink-subtle transition ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </summary>

      <ul className="ml-3.5 mt-1 space-y-0.5 border-l border-line pl-2.5">
        <li>
          <NavLink
            to={`/chapters/${chapter.id}`}
            onClick={onNavigate}
            className="block rounded-lg px-2.5 py-1.5 text-2xs font-medium transition text-ink-muted hover:bg-surface-2 hover:text-ink"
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
                `flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm transition ${
                  isActive
                    ? "bg-accent-soft font-semibold text-accent shadow-[inset_3px_0_0_0_var(--color-accent)]"
                    : "text-ink-muted hover:bg-surface-2 hover:text-ink"
                }`
              }
              aria-current={activeMethodId === method.id ? "page" : undefined}
            >
              <span className="min-w-0 flex-1 truncate">{method.name}</span>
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
