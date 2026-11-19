import { useState } from "react";

import { LegalBackLink, LegalPage, LegalSections } from "../components/legal/LegalPage";
import { site } from "../content/site";
import { ui } from "../utils/ui";
import { Icon } from "../components/ui/Icon";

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
  }

  return (
    <LegalPage title={site.legal.privacy.title}>
      <LegalSections sections={site.legal.privacy.sections} />

      <section className={`p-5 sm:p-6 ${ui.card}`} aria-labelledby="clear-data-heading">
        <h2
          id="clear-data-heading"
          className="font-serif-heading text-lg font-semibold tracking-tight text-[color:var(--color-ink)]"
        >
          Clear my local data
        </h2>
        <p className="prose mt-3 text-sm leading-relaxed text-[color:var(--color-ink-muted)]">
          Removes only the keys this site writes in this browser&apos;s localStorage:
        </p>
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {site.storageKeys.map((key) => (
            <li key={key}>
              <code className="rounded bg-[color:var(--color-surface-2)] px-2 py-1 font-mono text-[11px] text-[color:var(--color-ink-muted)]">
                {key}
              </code>
            </li>
          ))}
        </ul>
        <button type="button" onClick={clearLocalData} className={`${ui.btn} mt-4`}>
          <Icon name="refresh" size={15} />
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
