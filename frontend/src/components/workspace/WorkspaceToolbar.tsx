import {
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import type { BackendConnectionStatus } from "../../store/connection";
import { toast } from "../../store/toast";
import type { MethodExample } from "../../types/api";
import { copyText } from "../../utils/download";
import { ui } from "../../utils/ui";
import { CopyButton } from "../CopyButton";
import { ExportButtons } from "../ExportButtons";
import { Icon } from "../ui/Icon";

interface WorkspaceToolbarProps {
  formId: string;
  busy: boolean;
  canSolve: boolean;
  backendStatus: BackendConnectionStatus;
  methodId: string;
  methodName: string;
  shareUrl: string;
  /** The solved problem as plain text. */
  solutionText: string;
  /** The inputs behind the displayed result, used by the exports. */
  inputs: Record<string, unknown>;
  examples: MethodExample[];
  hasResult: boolean;
  inputsCollapsed: boolean;
  onToggleInputs: () => void;
  onLoadExample: (inputs: MethodExample["inputs"]) => void;
}

/** Every action on the problem. It stays in view: under the header, or at the bottom on phones. */
export function WorkspaceToolbar({
  formId,
  busy,
  canSolve,
  backendStatus,
  methodId,
  methodName,
  shareUrl,
  solutionText,
  inputs,
  examples,
  hasResult,
  inputsCollapsed,
  onToggleInputs,
  onLoadExample,
}: WorkspaceToolbarProps) {
  const solveLabel = !canSolve
    ? "Solve"
    : busy
      ? "Solving…"
      : backendStatus === "error"
        ? "Retry"
        : backendStatus === "ready"
          ? "Solve"
          : backendStatus === "checking"
            ? "Connecting…"
            : "Waking…";
  const solveTitle = !canSolve
    ? "This method is coming soon"
    : backendStatus === "ready"
      ? "Solve (Ctrl/⌘ + Enter)"
      : backendStatus === "error"
        ? "Reconnect to the solver"
        : backendStatus === "checking"
          ? "Connecting to the solver"
          : "The solver is waking up";

  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const closeMore = useCallback(() => setMoreOpen(false), []);
  useDismiss(moreRef, moreOpen, closeMore);

  return (
    <div role="toolbar" aria-label="Solver actions" className="workspace-toolbar no-print">
      <button
        type="button"
        onClick={onToggleInputs}
        aria-expanded={!inputsCollapsed}
        aria-controls="workspace-inputs"
        className={`${ui.btnQuiet} toolbar-inputs`}
        aria-label={inputsCollapsed ? "Show inputs" : "Hide inputs"}
        title={inputsCollapsed ? "Show inputs" : "Hide inputs"}
      >
        <Icon name="panelLeft" size={17} />
      </button>

      <button
        type="submit"
        form={formId}
        disabled={busy || !canSolve}
        aria-busy={busy}
        aria-keyshortcuts="Control+Enter Meta+Enter"
        title={solveTitle}
        className={`${ui.btnPrimary} toolbar-solve`}
      >
        <Icon
          name={busy ? "loader" : backendStatus === "error" ? "refresh" : "play"}
          size={15}
          className={busy ? "animate-spin" : undefined}
        />
        {solveLabel}
      </button>

      <ExampleMenu examples={examples} onLoadExample={onLoadExample} disabled={!canSolve} />

      {/* On phones these actions open from "More"; on larger screens they stand in the bar. */}
      <div ref={moreRef} className="contents">
        <button
          type="button"
          onClick={() => setMoreOpen((value) => !value)}
          aria-expanded={moreOpen}
          aria-controls="toolbar-actions"
          className={`${ui.btn} toolbar-more`}
        >
          <Icon name="dots" size={17} />
          More
        </button>
        <div
          id="toolbar-actions"
          data-open={moreOpen}
          onClick={() => setMoreOpen(false)}
          className="toolbar-actions"
        >
          <button type="reset" form={formId} disabled={busy || !hasResult} className={ui.btnQuiet}>
            <Icon name="refresh" size={14} />
            Clear
          </button>
          <ShareButton title={`${methodName} · Numerical Methods Solver`} url={shareUrl} />
          {hasResult && (
            <>
              <CopyButton text={solutionText} label="Copy" className="!text-sm" />
              <ExportButtons methodId={methodId} inputs={inputs} compact />
              <button
                type="button"
                onClick={() => window.print()}
                title="Print or save as PDF"
                aria-label="Print solution"
                className={ui.btnQuiet}
              >
                <Icon name="printer" size={14} />
                Print
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Close a menu on Escape or on a press outside it. */
function useDismiss(
  ref: RefObject<HTMLElement | null>,
  open: boolean,
  close: () => void,
): void {
  useEffect(() => {
    if (!open) return;
    function handlePointer(event: PointerEvent): void {
      if (!ref.current?.contains(event.target as Node)) close();
    }
    function handleKey(event: KeyboardEvent): void {
      if (event.key !== "Escape") return;
      close();
      ref.current?.querySelector("button")?.focus();
    }
    document.addEventListener("pointerdown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [ref, open, close]);
}

interface ExampleMenuProps {
  examples: MethodExample[];
  onLoadExample: (inputs: MethodExample["inputs"]) => void;
  disabled?: boolean;
}

function ExampleMenu({ examples, onLoadExample, disabled = false }: ExampleMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(containerRef, open, close);

  // A menu takes the focus when it opens.
  useEffect(() => {
    if (open) containerRef.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
  }, [open]);

  function handleMenuKey(event: ReactKeyboardEvent<HTMLElement>): void {
    if (event.key === "Tab") {
      setOpen(false);
      return;
    }
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>("[role=menuitem]")];
    const index = items.indexOf(document.activeElement as HTMLElement);
    const next = {
      ArrowDown: (index + 1) % items.length,
      ArrowUp: (index - 1 + items.length) % items.length,
      Home: 0,
      End: items.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    items[next].focus();
  }

  if (examples.length === 0 || disabled) {
    return (
      <button
        type="button"
        disabled
        title={disabled ? "Examples unlock when this method is available" : "No examples yet"}
        className={`${ui.btn} toolbar-example`}
      >
        Example
      </button>
    );
  }

  return (
    <div ref={containerRef} className="toolbar-example relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={ui.btn}
      >
        Example
        <Icon
          name="chevronDown"
          size={13}
          className={`transition duration-150 ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Worked examples"
          onKeyDown={handleMenuKey}
          className="toolbar-menu z-50 w-80 max-w-[calc(100vw-2rem)] rounded-control border border-line-strong bg-surface p-1.5 shadow-popover"
        >
          {examples.map((example) => (
            <button
              key={example.name}
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => {
                containerRef.current?.querySelector("button")?.focus();
                onLoadExample(example.inputs);
                setOpen(false);
                toast({
                  tone: "info",
                  title: "Example loaded",
                  message: example.name,
                  duration: 3200,
                });
              }}
              className="block w-full rounded-control px-2.5 py-2 text-left text-sm text-ink transition duration-150 hover:bg-surface-muted hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
            >
              <span className="font-medium">{example.name}</span>
              {example.description && (
                <span className="mt-0.5 block text-2xs text-ink-muted">
                  {example.description}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface ShareButtonProps {
  title: string;
  url?: string;
}

function ShareButton({ title, url }: ShareButtonProps) {
  const [state, setState] = useState<"idle" | "copied" | "shared" | "error">("idle");
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  function show(next: typeof state): void {
    setState(next);
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setState("idle"), 2200);
  }

  function rememberState(link: string): void {
    if (!url) return;
    try {
      window.history.replaceState(window.history.state, "", link);
    } catch {
      // History can be unavailable in embedded previews; sharing still works.
    }
  }

  async function handleShare(): Promise<void> {
    const shareUrl = url ?? window.location.href;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, url: shareUrl });
        rememberState(shareUrl);
        show("shared");
        toast({
          tone: "success",
          title: "Link shared",
          message: "The current inputs and view are encoded in the link.",
        });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    const copied = await copyText(shareUrl);
    if (copied) {
      rememberState(shareUrl);
      show("copied");
      toast({
        tone: "success",
        title: "Share link copied",
        message: "The current inputs and view are encoded in the link.",
      });
    } else {
      show("error");
      toast({
        tone: "error",
        title: "Could not copy the link",
        message: "Your browser blocked clipboard access. Copy the address bar instead.",
      });
    }
  }

  const label =
    state === "copied"
      ? "Link copied"
      : state === "shared"
        ? "Shared"
        : state === "error"
          ? "Copy failed"
          : "Share";

  return (
    <button
      type="button"
      onClick={() => void handleShare()}
      className={ui.btnQuiet}
      aria-live="polite"
      title="Share this solver"
    >
      <Icon name={state === "copied" || state === "shared" ? "check" : "share"} size={14} />
      {label}
    </button>
  );
}
