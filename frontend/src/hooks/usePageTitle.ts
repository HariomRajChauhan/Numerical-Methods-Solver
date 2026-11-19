import { useEffect } from "react";

import { site } from "../content/site";

export const SITE_NAME = site.name;

/** Keep the document title in sync with the current page. */
export function usePageTitle(title?: string): void {
  useEffect(() => {
    document.title = title ? `${title} · ${SITE_NAME}` : SITE_NAME;
  }, [title]);
}
