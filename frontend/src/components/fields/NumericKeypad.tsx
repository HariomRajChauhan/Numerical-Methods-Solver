import type { KeypadAction } from "./useKeypadInput";

interface NumericKeypadProps {
  onAction: (action: KeypadAction) => void;
  /** Adds the separators a list needs: a comma, and a new line between points. */
  list?: "vector" | "points";
  /** Label the group for assistive tech (e.g. "Numeric keypad"). */
  label?: string;
}

const BUTTON =
  "inline-flex h-10 w-10 items-center justify-center rounded-control border border-line-strong bg-surface " +
  "font-mono text-base tabular-nums text-ink shadow-sm transition duration-150 hover:bg-surface-muted " +
  "focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 " +
  "active:scale-95";

interface Key {
  label: string;
  ariaLabel: string;
  action: KeypadAction;
}

const KEYS: Key[] = [
  { label: "7", ariaLabel: "Insert 7", action: { type: "insert", text: "7" } },
  { label: "8", ariaLabel: "Insert 8", action: { type: "insert", text: "8" } },
  { label: "9", ariaLabel: "Insert 9", action: { type: "insert", text: "9" } },
  { label: "e", ariaLabel: "Insert exponent", action: { type: "insert", text: "e" } },
  { label: "4", ariaLabel: "Insert 4", action: { type: "insert", text: "4" } },
  { label: "5", ariaLabel: "Insert 5", action: { type: "insert", text: "5" } },
  { label: "6", ariaLabel: "Insert 6", action: { type: "insert", text: "6" } },
  { label: "-", ariaLabel: "Insert minus", action: { type: "insert", text: "-" } },
  { label: "1", ariaLabel: "Insert 1", action: { type: "insert", text: "1" } },
  { label: "2", ariaLabel: "Insert 2", action: { type: "insert", text: "2" } },
  { label: "3", ariaLabel: "Insert 3", action: { type: "insert", text: "3" } },
  { label: ".", ariaLabel: "Insert decimal point", action: { type: "insert", text: "." } },
  { label: "0", ariaLabel: "Insert 0", action: { type: "insert", text: "0" } },
  { label: "Back", ariaLabel: "Backspace", action: { type: "backspace" } },
];

const COMMA: Key = { label: ",", ariaLabel: "Insert comma", action: { type: "insert", text: "," } };
const NEW_LINE: Key = {
  label: "↵",
  ariaLabel: "Insert new line",
  action: { type: "insert", text: "\n" },
};

/** Compact numeric keypad shared by vector and matrix inputs. */
export function NumericKeypad({ onAction, list, label = "Numeric keypad" }: NumericKeypadProps) {
  const keys = [...KEYS, ...(list ? [COMMA] : []), ...(list === "points" ? [NEW_LINE] : [])];
  return (
    <div
      role="group"
      aria-label={label}
      className="mt-1.5 inline-grid grid-cols-4 gap-1 rounded-control border border-line bg-surface-muted p-2"
    >
      {keys.map((key) => (
        <button
          key={key.label}
          type="button"
          aria-label={key.ariaLabel}
          title={key.ariaLabel}
          className={BUTTON}
          onClick={() => onAction(key.action)}
        >
          {key.label}
        </button>
      ))}
    </div>
  );
}
