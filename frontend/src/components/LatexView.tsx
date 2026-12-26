import { memo, useEffect, useMemo, useState } from "react";

interface LatexViewProps {
  latex: string;
  /** Display (block, centred) vs inline rendering. */
  display?: boolean;
  className?: string;
}

type Renderer = typeof import("../utils/latex");

let renderer: Renderer | null = null;
let rendererPromise: Promise<Renderer> | null = null;

function loadRenderer(): Promise<Renderer> {
  rendererPromise ??= import("../utils/latex").then((loaded) => (renderer = loaded));
  return rendererPromise;
}

function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char] ?? char,
  );
}

/**
 * Renders a LaTeX string with KaTeX.
 * KaTeX and its stylesheet load on demand so the rest of the solver route can
 * paint before the math renderer is needed. Bad input falls back to escaped
 * plain text, and \trust is disabled so user input can never inject markup.
 */
export const LatexView = memo(function LatexView({
  latex,
  display = false,
  className,
}: LatexViewProps) {
  // Once KaTeX is loaded, everything after it is typeset in the first paint.
  const [ready, setReady] = useState(renderer !== null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (ready) return;
    let active = true;
    void loadRenderer()
      .then(() => {
        if (active) setReady(true);
      })
      .catch(() => {
        // Without KaTeX, the source is better than nothing.
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [ready]);

  const html = useMemo(
    () => (ready && renderer ? renderer.renderLatex(latex, display) : escapeHtml(latex)),
    [ready, latex, display],
  );
  if (!latex) return null;
  // Until KaTeX arrives, the source only holds the place: nobody should read raw LaTeX.
  const style = ready || failed ? undefined : { visibility: "hidden" as const };
  return <span className={className} style={style} dangerouslySetInnerHTML={{ __html: html }} />;
});
