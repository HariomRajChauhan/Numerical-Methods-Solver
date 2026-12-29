import type { ReactNode } from "react";
import { Link, useParams } from "react-router-dom";

import { LatexView } from "../components/LatexView";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { EmptyState } from "../components/ui/EmptyState";
import { ErrorState } from "../components/ui/ErrorState";
import { Icon } from "../components/ui/Icon";
import { ScrollBox } from "../components/ui/ScrollBox";
import { usePageTitle } from "../hooks/usePageTitle";
import { selectChapter, selectChapterMethods, useCatalogStore } from "../store/catalog";
import type { ChapterInfo, MethodMeta } from "../types/api";
import { chapterVisual } from "../utils/chapters";
import { ui } from "../utils/ui";
import { NotFoundPage } from "./NotFoundPage";

/** One sheet with a chapter's title, its introduction and all of its methods. */
export function ChapterPage() {
  const { chapterId } = useParams();
  const chapters = useCatalogStore((state) => state.chapters);
  const methods = useCatalogStore((state) => state.methods);
  const status = useCatalogStore((state) => state.status);
  const error = useCatalogStore((state) => state.error);
  const load = useCatalogStore((state) => state.load);

  const chapter = chapterId ? selectChapter(chapters, chapterId) : undefined;
  const chapterMethods = chapterId ? selectChapterMethods(methods, chapterId) : [];
  usePageTitle(
    chapter?.title ??
      (status === "error"
        ? "Chapter unavailable"
        : status === "ready" && chapterId
          ? "Page not found"
          : undefined),
  );

  if (status === "loading" || status === "idle") {
    return (
      <Sheet>
        <div className="max-w-3xl space-y-8">
          <LoadingSkeleton lines={2} />
          <LoadingSkeleton lines={8} />
        </div>
      </Sheet>
    );
  }

  if (status === "error" && !chapter) {
    return (
      <div className="mx-auto max-w-2xl py-12">
        <ErrorState
          title="This chapter could not load"
          error={error}
          onRetry={() => void load(true)}
          retryLabel="Try again"
        />
        <Link to="/" className={`${ui.btnQuiet} mt-4`}>
          <Icon name="arrowLeft" size={14} />
          Back to Home
        </Link>
      </div>
    );
  }

  if (!chapter) return <NotFoundPage message="That chapter does not exist." />;

  const index = chapters.findIndex((item) => item.id === chapter.id);
  const { problem, text } = chapterVisual(chapter.id);

  return (
    <div className="@container">
      <nav
        aria-label="Breadcrumb"
        className="mb-3 flex flex-wrap items-center gap-1.5 text-sm text-ink-muted"
      >
        <Link to="/" className="touch-link py-0.5 underline-offset-4 hover:underline">
          Home
        </Link>
        <Icon name="chevronRight" size={12} />
        <span aria-current="page">{chapter.title}</span>
      </nav>

      {status === "error" && error && (
        <ErrorState
          compact
          title="The list of methods could not be updated"
          error={error}
          onRetry={() => void load(true)}
          retryLabel="Try again"
          className="mb-4"
        />
      )}

      <Sheet>
        <header>
          <p className={`font-semibold ${text}`}>Chapter {chapter.number}</p>
          <h1 className="text-2xl font-bold text-ink lg:text-3xl">{chapter.title}</h1>
          <p className="mt-3 text-xl text-ink">
            <LatexView latex={problem} />
          </p>
          <p className="reading mt-3">{chapter.description}</p>
        </header>

        <h2 className="mt-10 text-xl font-bold text-ink">Methods</h2>
        {chapterMethods.length === 0 ? (
          <EmptyState
            title="No methods in this chapter yet"
            description="The other chapters have methods to solve."
            action={
              <Link to="/" className={ui.btn}>
                See all chapters
              </Link>
            }
          />
        ) : (
          <ol className="mt-2 grid gap-x-14 @[72rem]:grid-cols-2">
            {chapterMethods.map((method, position) => (
              <MethodEntry key={method.id} method={method} number={position + 1} />
            ))}
          </ol>
        )}

        <nav
          aria-label="Other chapters"
          className="mt-10 flex flex-wrap justify-between gap-x-8 gap-y-2"
        >
          <ChapterLink chapter={chapters[index - 1]} label="Previous chapter" />
          <ChapterLink chapter={chapters[index + 1]} label="Next chapter" />
        </nav>
      </Sheet>
    </div>
  );
}

function Sheet({ children }: { children: ReactNode }) {
  return (
    <article className="page-sheet sheet squared margin-line">
      <div className="margin-content py-8">{children}</div>
    </article>
  );
}

const LINK = "inline-flex min-h-11 items-center text-accent underline underline-offset-4 sm:min-h-8";

function MethodEntry({ method, number }: { method: MethodMeta; number: number }) {
  const page = `/methods/${method.id}`;
  const formula = method.formulas[0];
  return (
    <li className="relative border-t border-line py-5">
      <span
        aria-hidden="true"
        className="margin-number pt-5 text-sm font-bold leading-7 text-accent @[72rem]:hidden"
      >
        {number}
      </span>
      <h3 className="font-serif text-lg font-bold">
        <span aria-hidden="true" className="mr-2 hidden text-accent @[72rem]:inline">
          {number}.
        </span>
        <Link to={page} className="text-ink underline-offset-4 hover:underline">
          {method.name}
        </Link>
      </h3>
      <p className="reading mt-1">{method.summary}</p>
      {formula && (
        <ScrollBox label={`Formula: ${formula.label}`} className="working mt-2">
          <LatexView latex={formula.latex} display />
        </ScrollBox>
      )}
      <p className="mt-2 flex flex-wrap gap-x-6">
        {method.status === "available" ? (
          <Link to={page} aria-label={`Solve with ${method.name}`} className={`touch-link ${LINK} font-bold`}>
            Solve
          </Link>
        ) : (
          <span className="inline-flex items-center text-ink-muted">Coming soon</span>
        )}
        <Link
          to={`${page}#section-theory`}
          aria-label={`Theory of ${method.name}`}
          className={LINK}
        >
          Theory
        </Link>
        <Link
          to={`${page}#section-flowchart`}
          aria-label={`Flowchart of ${method.name}`}
          className={LINK}
        >
          Flowchart
        </Link>
      </p>
    </li>
  );
}

function ChapterLink({ chapter, label }: { chapter?: ChapterInfo; label: string }) {
  if (!chapter) return <span />;
  return (
    <p>
      <span className="block text-sm text-ink-muted">{label}</span>
      <Link to={`/chapters/${chapter.id}`} className={LINK}>
        {chapter.title}
      </Link>
    </p>
  );
}
