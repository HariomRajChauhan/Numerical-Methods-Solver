import { useState } from "react";

import { LegalBackLink, LegalPage, LegalSections } from "../components/legal/LegalPage";
import { site } from "../content/site";
import { removeOfflineCopy } from "../offline/offlineCopy";
import { ui } from "../utils/ui";

export function PrivacyPage() {
  const [status, setStatus] = useState<string | null>(null);

  function clearLocalData() {
    const removed: string[] = [];
    for (const key of site.storageKeys) {
      try {
        if (window.localStorage.getItem(key) !== null) {
          window.localStorage.removeItem(key);
          removed.push(key);
        }
      } catch {
        // Storage can be disabled by the browser; report the failure below.
        setStatus("This browser blocked localStorage access, so nothing was removed.");
        return;
      }
    }
    setStatus(
      removed.length === 0
        ? "No stored preferences were found for this site."
        : `Removed ${removed.length} stored preference${removed.length === 1 ? "" : "s"}: ${removed.join(", ")}. Reload to reset the UI to defaults.`,
    );
    void removeOfflineCopy().then((found) => {
      if (found) setStatus((text) => `${text} The offline copy of the site was removed too.`);
    });
  }

  return (
    <LegalPage title={site.legal.privacy.title}>
      <LegalSections sections={site.legal.privacy.sections} />

      <section aria-labelledby="clear-data-heading">
        <h2
          id="clear-data-heading"
          className="text-xl font-bold text-ink"
       >
          Clear my local data
        </h2>
        <p className="reading mt-3">
          Removes the offline copy of the site and only the keys this site writes in this
          browser&apos;s localStorage:
        </p>
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {site.storageKeys.map((key) => (
            <li key={key}>
              <code className="rounded bg-surface-2 px-2 py-1 font-mono text-xs text-ink-muted">
                {key}
              </code>
            </li>
          ))}
        </ul>
        <button type="button" onClick={clearLocalData} className={`${ui.btn} mt-4`}>
          Clear my local data
        </button>
        <p role="status" aria-live="polite" className={`${ui.help} min-h-5`}>
          {status}
        </p>
      </section>

      <LegalBackLink />
    </LegalPage>
  );
}
