import { useEffect, useState } from "react";

import { LegalBackLink, LegalPage } from "../components/legal/LegalPage";
import { site } from "../content/site";
import type { NoticesPayload } from "../content/notices";
import { ui } from "../utils/ui";

type LoadState =
  | { kind: "loading" }
  | { kind: "ready"; notices: NoticesPayload }
  | { kind: "error"; message: string };

function PackageTable({ packages }: { packages: NoticesPayload["browserPackages"] }) {
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full min-w-[36rem] border-collapse text-left text-xs">
        <thead>
          <tr className="border-b border-[color:var(--color-border)] text-[color:var(--color-ink-muted)]">
            <th scope="col" className="py-2 pr-3 font-semibold">Component</th>
            <th scope="col" className="py-2 pr-3 font-semibold">Version</th>
            <th scope="col" className="py-2 pr-3 font-semibold">License</th>
            <th scope="col" className="py-2 font-semibold">Notice</th>
          </tr>
        </thead>
        <tbody>
          {packages.map((pkg) => (
            <tr key={pkg.name} className="border-b border-[color:var(--color-border)]/70">
              <td className="py-2 pr-3 font-medium text-[color:var(--color-ink)]">
                {pkg.url ? (
                  <a href={pkg.url} target="_blank" rel="noreferrer" className="underline decoration-dotted underline-offset-2">
                    {pkg.name}
                  </a>
                ) : (
                  pkg.name
                )}
              </td>
              <td className="py-2 pr-3 font-mono text-[color:var(--color-ink-muted)]">{pkg.version}</td>
              <td className="py-2 pr-3 text-[color:var(--color-ink-muted)]">{pkg.license}</td>
              <td className="py-2">
                {pkg.licenseText ? (
                  <details className="cursor-pointer text-[color:var(--color-accent)]">
                    <summary>View license text</summary>
                    <pre className="prose mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded bg-[color:var(--color-surface-2)] p-3 text-[11px] leading-relaxed text-[color:var(--color-ink-muted)]">
                      {pkg.licenseText}
                    </pre>
                  </details>
                ) : (
                  <span className="text-[color:var(--color-ink-subtle)]">Metadata only</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function LicensesPage() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    fetch(site.license.noticeJsonPath, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<NoticesPayload>;
      })
      .then((notices) => setState({ kind: "ready", notices }))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setState({ kind: "error", message: error instanceof Error ? error.message : String(error) });
        }
      });
    return () => controller.abort();
  }, []);

  return (
    <LegalPage title={site.legal.licenses.title} intro={site.legal.licenses.intro.join(" ")}>
      <section className={`p-5 sm:p-6 ${ui.card}`} aria-labelledby="project-license-heading">
        <h2 id="project-license-heading" className="font-serif-heading text-lg font-semibold text-[color:var(--color-ink)]">
          Project license
        </h2>
        <p className="prose mt-3 text-sm leading-relaxed text-[color:var(--color-ink-muted)]">
          {site.license.statement}
        </p>
        <a
          href={site.license.noticeTextPath}
          className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[color:var(--color-accent)] hover:underline"
        >
          Download the plain-text notices
        </a>
      </section>

      {state.kind === "loading" && (
        <section className={`p-5 ${ui.card}`} role="status">Loading third-party notices…</section>
      )}
      {state.kind === "error" && (
        <section className={`p-5 ${ui.card}`} role="alert">
          The notice file could not be loaded ({state.message}). It is also available at{" "}
          <a className="underline" href={site.license.noticeTextPath}>{site.license.noticeTextPath}</a>.
        </section>
      )}
      {state.kind === "ready" && (
        <>
          <section className={`p-5 sm:p-6 ${ui.card}`} aria-labelledby="browser-packages-heading">
            <h2 id="browser-packages-heading" className="font-serif-heading text-lg font-semibold text-[color:var(--color-ink)]">
              Components in the browser bundle
            </h2>
            <p className="prose mt-2 text-sm leading-relaxed text-[color:var(--color-ink-muted)]">
              {state.notices.browserPackages.length} npm packages were found in the emitted chunks
              of this build. Packages that are installed but not bundled are not listed as shipped.
            </p>
            <PackageTable packages={state.notices.browserPackages} />
          </section>

          <section className={`p-5 sm:p-6 ${ui.card}`} aria-labelledby="font-assets-heading">
            <h2 id="font-assets-heading" className="font-serif-heading text-lg font-semibold text-[color:var(--color-ink)]">
              Fonts shipped with the site
            </h2>
            <ul className="prose mt-3 space-y-3 text-sm leading-relaxed text-[color:var(--color-ink-muted)]">
              {state.notices.shippedFonts.map((font) => (
                <li key={font.path}>
                  <strong className="text-[color:var(--color-ink)]">{font.name}</strong> {font.version} —{" "}
                  {font.license}. {font.copyright} Source:{" "}
                  <a className="break-all underline decoration-dotted" href={font.sourceUrl} target="_blank" rel="noreferrer">
                    {font.sourceUrl}
                  </a>
                  . SHA-256: <code className="break-all font-mono text-[11px]">{font.sha256}</code>
                </li>
              ))}
            </ul>
          </section>

          <section className={`p-5 sm:p-6 ${ui.card}`} aria-labelledby="icon-notices-heading">
            <h2 id="icon-notices-heading" className="font-serif-heading text-lg font-semibold text-[color:var(--color-ink)]">
              Icon path notice
            </h2>
            {state.notices.iconNotices.map((notice) => (
              <details key={notice.name} className="prose mt-3 text-sm text-[color:var(--color-ink-muted)]">
                <summary className="cursor-pointer text-[color:var(--color-accent)]">{notice.name} — {notice.license}</summary>
                <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded bg-[color:var(--color-surface-2)] p-3 text-[11px]">
                  {notice.licenseText}
                </pre>
              </details>
            ))}
          </section>

          <section className={`p-5 sm:p-6 ${ui.card}`} aria-labelledby="data-heading">
            <h2 id="data-heading" className="font-serif-heading text-lg font-semibold text-[color:var(--color-ink)]">
              Data sources
            </h2>
            <ul className="prose mt-3 space-y-2 text-sm text-[color:var(--color-ink-muted)]">
              {state.notices.dataSources.map((item) => (
                <li key={item.name}>
                  <strong className="text-[color:var(--color-ink)]">{item.name}:</strong>{" "}
                  <a className="underline decoration-dotted" href={item.citation} target="_blank" rel="noreferrer">
                    {item.citation}
                  </a>{" "}
                  — {item.note}
                </li>
              ))}
            </ul>
          </section>

          <section className={`p-5 sm:p-6 ${ui.card}`} aria-labelledby="backend-heading">
            <h2 id="backend-heading" className="font-serif-heading text-lg font-semibold text-[color:var(--color-ink)]">
              Backend runtime components (server-side, not in the browser bundle)
            </h2>
            <p className="prose mt-2 text-sm leading-relaxed text-[color:var(--color-ink-muted)]">
              {state.notices.backend.runtimePackageCount} packages resolved from{" "}
              <code className="font-mono text-[11px]">{state.notices.backend.source}</code> (SHA-256{" "}
              <code className="break-all font-mono text-[11px]">{state.notices.backend.lockfileSha256}</code>).
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[32rem] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[color:var(--color-border)] text-[color:var(--color-ink-muted)]">
                    <th scope="col" className="py-2 pr-3 font-semibold">Package</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Version</th>
                    <th scope="col" className="py-2 font-semibold">License</th>
                  </tr>
                </thead>
                <tbody>
                  {state.notices.backend.packages.map((pkg) => (
                    <tr key={pkg.name} className="border-b border-[color:var(--color-border)]/70">
                      <td className="py-2 pr-3 text-[color:var(--color-ink)]">
                        {pkg.url ? (
                          <a href={pkg.url} target="_blank" rel="noreferrer" className="underline decoration-dotted underline-offset-2">{pkg.name}</a>
                        ) : pkg.name}
                      </td>
                      <td className="py-2 pr-3 font-mono text-[color:var(--color-ink-muted)]">{pkg.version}</td>
                      <td className="py-2 text-[color:var(--color-ink-muted)]">{pkg.license}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      <LegalBackLink />
    </LegalPage>
  );
}
