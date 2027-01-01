import { useEffect, useState } from "react";

import { LegalBackLink, LegalPage } from "../components/legal/LegalPage";
import { site } from "../content/site";
import type { NoticesPayload } from "../content/notices";

type LoadState =
  | { kind: "loading" }
  | { kind: "ready"; notices: NoticesPayload }
  | { kind: "error"; message: string };

function PackageTable({ packages }: { packages: NoticesPayload["browserPackages"] }) {
  return (
    <div className="relative mt-3 overflow-x-auto">
      <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-line text-ink-muted">
            <th scope="col" className="py-2 pr-3 font-semibold">Component</th>
            <th scope="col" className="py-2 pr-3 font-semibold">Version</th>
            <th scope="col" className="py-2 pr-3 font-semibold">License</th>
            <th scope="col" className="py-2 font-semibold">Notice</th>
          </tr>
        </thead>
        <tbody>
          {packages.map((pkg) => (
            <tr key={pkg.name} className="border-b border-line">
              <td className="py-2 pr-3 font-medium text-ink">
                {pkg.url ? (
                  <a href={pkg.url} target="_blank" rel="noreferrer" className="touch-link underline decoration-dotted underline-offset-2">
                    {pkg.name}
                  </a>
                ) : (
                  pkg.name
                )}
              </td>
              <td className="py-2 pr-3 font-mono text-ink-muted">{pkg.version}</td>
              <td className="py-2 pr-3 text-ink-muted">{pkg.license}</td>
              <td className="py-2">
                {pkg.licenseText ? (
                  <details className="cursor-pointer text-accent">
                    <summary>View license text</summary>
                    <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded bg-surface-2 p-3 text-2xs leading-relaxed text-ink-muted">
                      {pkg.licenseText}
                    </pre>
                  </details>
                ) : (
                  <span className="text-ink-subtle">Metadata only</span>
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
      <section aria-labelledby="project-license-heading">
        <h2 id="project-license-heading" className="text-xl font-bold text-ink">
          Project license
        </h2>
        <p className="reading mt-3">
          {site.license.statement}
        </p>
        <a
          href={site.license.noticeTextPath}
          className="mt-3 inline-flex items-center gap-1.5 min-h-11 font-semibold text-accent underline underline-offset-4"
       >
          Download the plain-text notices
        </a>
      </section>

      {state.kind === "loading" && (
        <section role="status">Loading third-party notices…</section>
      )}
      {state.kind === "error" && (
        <section role="alert">
          The notice file could not be loaded ({state.message}). It is also available at{" "}
          <a className="underline" href={site.license.noticeTextPath}>{site.license.noticeTextPath}</a>.
        </section>
      )}
      {state.kind === "ready" && (
        <>
          <section aria-labelledby="browser-packages-heading">
            <h2 id="browser-packages-heading" className="text-xl font-bold text-ink">
              Components in the browser bundle
            </h2>
            <p className="reading mt-2">
              {state.notices.browserPackages.length} npm packages were found in the emitted chunks
              of this build. Packages that are installed but not bundled are not listed as shipped.
            </p>
            <PackageTable packages={state.notices.browserPackages} />
          </section>

          <section aria-labelledby="font-assets-heading">
            <h2 id="font-assets-heading" className="text-xl font-bold text-ink">
              Fonts shipped with the site
            </h2>
            <ul className="reading mt-3 space-y-3 break-words">
              {state.notices.shippedFonts.map((font) => (
                <li key={font.path}>
                  <strong className="text-ink">{font.name}</strong> {font.version} —{" "}
                  {font.license}. {font.copyright} Source:{" "}
                  <a className="break-all underline decoration-dotted" href={font.sourceUrl} target="_blank" rel="noreferrer">
                    {font.sourceUrl}
                  </a>
                  . SHA-256: <code className="break-all font-mono text-xs">{font.sha256}</code>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="icon-notices-heading">
            <h2 id="icon-notices-heading" className="text-xl font-bold text-ink">
              Icon path notice
            </h2>
            {state.notices.iconNotices.map((notice) => (
              <details key={notice.name} className="mt-3 text-ink">
                <summary className="cursor-pointer text-accent">{notice.name} — {notice.license}</summary>
                <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded bg-surface-2 p-3 text-2xs">
                  {notice.licenseText}
                </pre>
              </details>
            ))}
          </section>

          <section aria-labelledby="data-heading">
            <h2 id="data-heading" className="text-xl font-bold text-ink">
              Data sources
            </h2>
            <ul className="reading mt-3 space-y-2">
              {state.notices.dataSources.map((item) => (
                <li key={item.name}>
                  <strong className="text-ink">{item.name}:</strong>{" "}
                  <a className="underline decoration-dotted" href={item.citation} target="_blank" rel="noreferrer">
                    {item.citation}
                  </a>{" "}
                  — {item.note}
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="backend-heading">
            <h2 id="backend-heading" className="text-xl font-bold text-ink">
              Backend runtime components (server-side, not in the browser bundle)
            </h2>
            <p className="reading mt-2">
              {state.notices.backend.runtimePackageCount} packages resolved from{" "}
              <code className="font-mono text-xs">{state.notices.backend.source}</code> (SHA-256{" "}
              <code className="break-all font-mono text-xs">{state.notices.backend.lockfileSha256}</code>).
            </p>
            <div className="relative mt-3 overflow-x-auto">
              <table className="w-full min-w-[32rem] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-ink-muted">
                    <th scope="col" className="py-2 pr-3 font-semibold">Package</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Version</th>
                    <th scope="col" className="py-2 font-semibold">License</th>
                  </tr>
                </thead>
                <tbody>
                  {state.notices.backend.packages.map((pkg) => (
                    <tr key={pkg.name} className="border-b border-line">
                      <td className="py-2 pr-3 text-ink">
                        {pkg.url ? (
                          <a href={pkg.url} target="_blank" rel="noreferrer" className="touch-link underline decoration-dotted underline-offset-2">{pkg.name}</a>
                        ) : pkg.name}
                      </td>
                      <td className="py-2 pr-3 font-mono text-ink-muted">{pkg.version}</td>
                      <td className="py-2 text-ink-muted">{pkg.license}</td>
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
