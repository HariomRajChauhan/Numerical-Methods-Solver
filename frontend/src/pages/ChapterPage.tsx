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
import { chapterProblem } from "../utils/chapters";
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
          Back to Home
        </Link>
      </div>
    );
  }

  if (!chapter) return <NotFoundPage message="That chapter does not exist." />;

  const index = chapters.findIndex((item) => item.id === chapter.id);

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
          <p className="font-semibold text-accent">Chapter {chapter.number}</p>
          <h1 className="text-2xl font-bold text-ink lg:text-3xl">{chapter.title}</h1>
          <p className="mt-3 text-xl text-ink">
            <LatexView latex={chapterProblem(chapter.id)} />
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
          <ol className="mt-2">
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
const QUIET_LINK =
  "inline-flex min-h-11 items-center text-ink-muted underline-offset-4 hover:text-ink hover:underline sm:min-h-8";

/** A method as the course notes would list it: what it is on the left, its formula on the right. */
function MethodEntry({ method, number }: { method: MethodMeta; number: number }) {
  const page = `/methods/${method.id}`;
  const formula = method.formulas[0];
  return (
    <li className="relative grid items-center gap-x-12 gap-y-2 border-t border-line-strong py-5 @[60rem]:grid-cols-2">
      <span
        aria-hidden="true"
        className="margin-number pt-5 text-sm font-bold leading-7 text-accent"
      >
        {number}
      </span>
      <div>
        <h3 className="font-serif text-lg font-bold">
          <Link
            to={page}
            className="touch-link text-ink underline decoration-line-strong underline-offset-4 hover:text-accent hover:decoration-current"
          >
            {method.name}
          </Link>
          {method.status !== "available" && (
            <span className="ml-3 font-sans text-sm font-normal text-ink-muted">Coming soon</span>
          )}
        </h3>
        <p className="reading mt-1">{method.summary}</p>
        <p className="mt-1 flex flex-wrap gap-x-5 text-sm">
          <Link
            to={`${page}#section-theory`}
            aria-label={`Theory of ${method.name}`}
            className={QUIET_LINK}
          >
            Theory
          </Link>
          <Link
            to={`${page}#section-flowchart`}
            aria-label={`Flowchart of ${method.name}`}
            className={QUIET_LINK}
          >
            Flowchart
          </Link>
        </p>
      </div>
      {formula && (
        <ScrollBox label={`Formula: ${formula.label}`} className="working min-w-0">
          <LatexView latex={formula.latex} display />
        </ScrollBox>
      )}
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
