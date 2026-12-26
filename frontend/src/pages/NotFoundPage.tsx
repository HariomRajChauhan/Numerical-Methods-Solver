import { Link } from "react-router-dom";

import { Icon } from "../components/ui/Icon";
import { usePageTitle } from "../hooks/usePageTitle";
import { ui } from "../utils/ui";

interface NotFoundPageProps {
  message?: string;
}

export function NotFoundPage({ message = "We could not find that page." }: NotFoundPageProps) {
  usePageTitle("Page not found");
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center py-14 text-center sm:py-20">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft text-accent ring-1 ring-inset ring-accent">
        <Icon name="search" size={25} />
      </span>
      <p className="mt-6 bg-gradient-to-r from-indigo-600 via-violet-600 to-teal-500 bg-clip-text text-6xl font-extrabold text-transparent">
        404
      </p>
      <h1 className="mt-3 text-xl font-bold text-ink">
        This page isn&apos;t in the syllabus
      </h1>
      <p className="mt-2 max-w-sm text-sm leading-relaxed text-ink-subtle">
        {message}
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
        <Link to="/" className={ui.btnPrimary}>
          <Icon name="home" size={15} />
          Back to home
        </Link>
        <Link to="/about" className={ui.btn}>
          <Icon name="info" size={14} />
          About the project
        </Link>
      </div>
    </div>
  );
}
