import { plainText } from "../utils/format";

interface IterationSliderProps {
  steps: { title: string }[];
  /** The steps that the graph can mark. */
  choices: number[];
  /** The chosen step, which the working and the table share. */
  active: number | null;
  onSelect: (step: number) => void;
}

/** Moves through the iterations below the graph. It is the same choice as in Steps and Table. */
export function IterationSlider({ steps, choices, active, onSelect }: IterationSliderProps) {
  const position = active === null ? -1 : choices.indexOf(active);
  const title = position < 0 ? "Choose an iteration" : plainText(steps[choices[position]].title);
  return (
    <label className="no-print mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
      <span className="min-w-40 font-semibold text-ink">{title}</span>
      <input
        type="range"
        min={1}
        max={choices.length}
        step={1}
        value={Math.max(position, 0) + 1}
        onChange={(event) => onSelect(choices[Number(event.target.value) - 1])}
        // With one choice, or at the first one, a press does not change the value.
        onPointerUp={(event) => onSelect(choices[Number(event.currentTarget.value) - 1])}
        aria-label="Iteration on the graph"
        aria-valuetext={title}
        className="h-6 min-w-40 flex-1 cursor-pointer accent-[var(--color-accent-solid)]"
      />
    </label>
  );
}
