import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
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
import { printPage } from "../../utils/print";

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
              <ToolbarMenu
                label="What to print"
                items={PRINT_CHOICES}
                buttonClass={ui.btnQuiet}
                menuClass="!left-auto right-0 w-64 max-w-[calc(100vw-2rem)]"
              >
                <Icon name="printer" size={14} />
                Print
              </ToolbarMenu>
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

interface MenuItem {
  name: string;
  description?: string;
  onSelect: () => void;
}

interface ToolbarMenuProps {
  /** The name of the list, for screen readers. */
  label: string;
  items: MenuItem[];
  buttonClass: string;
  className?: string;
  menuClass: string;
  children: ReactNode;
}

/** A button with a short list of choices. The list takes the focus and follows the arrow keys. */
function ToolbarMenu({
  label,
  items,
  buttonClass,
  className = "",
  menuClass,
  children,
}: ToolbarMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(containerRef, open, close);

  useEffect(() => {
    if (open) containerRef.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
  }, [open]);

  function handleMenuKey(event: ReactKeyboardEvent<HTMLElement>): void {
    if (event.key === "Tab") {
      setOpen(false);
      return;
    }
    const entries = [...event.currentTarget.querySelectorAll<HTMLElement>("[role=menuitem]")];
    const index = entries.indexOf(document.activeElement as HTMLElement);
    const next = {
      ArrowDown: (index + 1) % entries.length,
      ArrowUp: (index - 1 + entries.length) % entries.length,
      Home: 0,
      End: entries.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    entries[next].focus();
  }

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        onClick={(event) => {
          // On phones this button is inside the "More" list, which a press would close.
          event.stopPropagation();
          setOpen((value) => !value);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        className={buttonClass}
      >
        {children}
        <Icon
          name="chevronDown"
          size={13}
          className={`transition duration-150 ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div
          role="menu"
          aria-label={label}
          onKeyDown={handleMenuKey}
          className={`toolbar-menu z-50 rounded-control border border-line-strong bg-surface p-1.5 shadow-popover ${menuClass}`}
        >
          {items.map((item) => (
            <button
              key={item.name}
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => {
                containerRef.current?.querySelector("button")?.focus();
                setOpen(false);
                item.onSelect();
              }}
              className="block w-full rounded-control px-2.5 py-2 text-left text-sm text-ink transition duration-150 hover:bg-surface-muted hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
            >
              <span className="font-medium">{item.name}</span>
              {item.description && (
                <span className="mt-0.5 block text-2xs text-ink-muted">{item.description}</span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface ExampleMenuProps {
  examples: MethodExample[];
  onLoadExample: (inputs: MethodExample["inputs"]) => void;
  disabled?: boolean;
}

function ExampleMenu({ examples, onLoadExample, disabled = false }: ExampleMenuProps) {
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
    <ToolbarMenu
      label="Worked examples"
      className="toolbar-example"
      buttonClass={ui.btn}
      menuClass="w-80 max-w-[calc(100vw-2rem)]"
      items={examples.map(({ name, description, inputs }) => ({
        name,
        description,
        onSelect: () => {
          onLoadExample(inputs);
          toast({ tone: "info", title: "Example loaded", message: name, duration: 3200 });
        },
      }))}
    >
      Example
    </ToolbarMenu>
  );
}

const PRINT_CHOICES: MenuItem[] = [
  {
    name: "Solution",
    description: "Problem, answer, steps, tables, graph and flowchart",
    onSelect: () => void printPage("solution"),
  },
  {
    name: "Everything",
    description: "The solution with the theory, pseudocode and code",
    onSelect: () => void printPage("everything"),
  },
];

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
