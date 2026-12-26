import { useEffect, useRef, useState } from "react";

import { useDisplayStore, type DisplaySize } from "../../store/display";
import { useThemeStore, type ThemeMode } from "../../store/theme";
import { ui } from "../../utils/ui";
import { Icon, type IconName } from "../ui/Icon";

const THEMES: { id: ThemeMode; label: string; icon: IconName }[] = [
  { id: "light", label: "Light", icon: "sun" },
  { id: "paper", label: "Paper", icon: "book" },
  { id: "dark", label: "Dark", icon: "moon" },
  { id: "system", label: "System", icon: "monitor" },
];

const SIZES: { id: DisplaySize; label: string; title: string }[] = [
  { id: "normal", label: "Normal", title: "For phones, laptops and monitors" },
  { id: "large", label: "Large", title: "For easier reading and shared monitors" },
  { id: "tv", label: "TV", title: "For a TV or projector seen from across a room" },
];

const OPTION =
  "flex min-h-10 items-center justify-center gap-1.5 rounded-control border px-2 text-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";
const CHOSEN = "border-accent bg-accent-soft font-semibold text-accent";
const OPEN = "border-line text-ink-muted hover:border-line-strong hover:text-ink";

/** The student's own choices for colour and text size. */
export function DisplayControls() {
  const mode = useThemeStore((state) => state.mode);
  const setMode = useThemeStore((state) => state.setMode);
  const size = useDisplayStore((state) => state.size);
  const setSize = useDisplayStore((state) => state.setSize);

  return (
    <div className="space-y-3">
      <div role="group" aria-label="Theme">
        <p className="mb-1.5 text-sm font-semibold text-ink">Theme</p>
        <div className="grid grid-cols-2 gap-1.5">
          {THEMES.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={mode === option.id}
              onClick={() => setMode(option.id)}
              className={`${OPTION} ${mode === option.id ? CHOSEN : OPEN}`}
            >
              <Icon name={option.icon} size={15} />
              {option.label}
            </button>
          ))}
        </div>
      </div>
      <div role="group" aria-label="Display size">
        <p className="mb-1.5 text-sm font-semibold text-ink">Display size</p>
        <div className="grid grid-cols-3 gap-1.5">
          {SIZES.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={size === option.id}
              title={option.title}
              onClick={() => setSize(option.id)}
              className={`${OPTION} ${size === option.id ? CHOSEN : OPEN}`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Header button that opens the display choices. */
export function DisplayMenu() {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function handlePointer(event: PointerEvent): void {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function handleKey(event: KeyboardEvent): void {
      if (event.key !== "Escape") return;
      setOpen(false);
      triggerRef.current?.focus();
    }
    document.addEventListener("pointerdown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="display-menu"
        title="Theme and display size"
        className={ui.btnQuiet}
      >
        <Icon name="monitor" size={16} />
        Display
      </button>
      {open && (
        <div
          id="display-menu"
          className="absolute right-0 top-full z-50 mt-2 w-72 rounded-control border border-line-strong bg-surface p-4 shadow-popover"
        >
          <DisplayControls />
        </div>
      )}
    </div>
  );
}
