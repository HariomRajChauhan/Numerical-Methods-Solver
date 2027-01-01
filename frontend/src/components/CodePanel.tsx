import { type ReactNode, useMemo, useState } from "react";

import { type CodeToken, codeTokens } from "../utils/codeTokens";
import { ui } from "../utils/ui";
import { CopyButton } from "./CopyButton";

interface CodePanelProps {
  title: string;
  language: "pseudocode" | "python";
  code: string;
  emptyMessage?: string;
  /** Show only this many lines until the student opens the rest. */
  foldAfter?: number;
  /** Buttons beside the copy button. */
  actions?: ReactNode;
}

const TONE: Record<CodeToken["kind"], string> = {
  plain: "",
  keyword: "font-bold text-accent",
  comment: "text-ink-muted",
};

/** Code on a plain ground. Line numbers are never copied, and long lines never wrap. */
export function CodePanel({
  title,
  language,
  code,
  emptyMessage = "Nothing to show yet.",
  foldAfter,
  actions,
}: CodePanelProps) {
  const [open, setOpen] = useState(false);
  const text = code.replace(/^\s*\n|\s+$/g, "");
  const lines = useMemo(
    () => (text ? codeTokens(text.split("\n"), language) : []),
    [text, language],
  );

  if (lines.length === 0) return <p className="text-ink-muted">{emptyMessage}</p>;

  // Hiding two or three lines behind a button would help nobody.
  const folds = foldAfter !== undefined && lines.length > foldAfter + 3;
  const folded = folds && !open;

  return (
    <div>
      <header className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h3 className="font-serif text-lg font-bold text-ink">{title}</h3>
        <div className="no-print -mr-2.5 flex flex-wrap items-center">
          <CopyButton text={text} label={language === "python" ? "Copy code" : "Copy pseudocode"} />
          {actions}
        </div>
      </header>
      <pre
        role="region"
        tabIndex={0}
        aria-label={title}
        className="plain overflow-x-auto border border-line py-3 font-mono text-sm leading-relaxed text-ink scroll-slim focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
      >
        <code className="code-lines">
          {lines.map((tokens, index) => (
            <span
              key={index}
              className={`code-line ${folded && index >= (foldAfter ?? 0) ? "folded-line" : ""}`}
            >
              {tokens.map((token, part) =>
                token.kind === "plain" ? (
                  token.text
                ) : (
                  <span key={part} className={TONE[token.kind]}>
                    {token.text}
                  </span>
                ),
              )}
              {"\n"}
            </span>
          ))}
        </code>
      </pre>
      {folds && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className={`${ui.btn} no-print mt-3`}
        >
          {open ? `Show the first ${foldAfter} lines` : `Show all ${lines.length} lines`}
        </button>
      )}
    </div>
  );
}
