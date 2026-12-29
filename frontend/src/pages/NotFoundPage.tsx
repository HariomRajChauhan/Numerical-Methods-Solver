import { Link } from "react-router-dom";

import { Icon } from "../components/ui/Icon";
import { usePageTitle } from "../hooks/usePageTitle";
import { openSearch } from "../utils/openSearch";
import { ui } from "../utils/ui";

interface NotFoundPageProps {
  message?: string;
}

export function NotFoundPage({ message = "There is no page at this address." }: NotFoundPageProps) {
  usePageTitle("Page not found");
  return (
    <article className="page-sheet sheet squared margin-line">
      <div className="margin-content py-10">
        <h1 className="text-2xl font-bold text-ink lg:text-3xl">Page not found</h1>
        <p className="reading mt-3">
          {message} Go to Home for all methods, or search for the one you need.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/" className={`${ui.btnPrimary} min-h-11`}>
            Home
          </Link>
          <button type="button" onClick={openSearch} className={`${ui.btn} min-h-11`}>
            <Icon name="search" size={16} />
            Search
          </button>
        </div>
      </div>
    </article>
  );
}
