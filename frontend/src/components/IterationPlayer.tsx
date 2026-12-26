import { useEffect, useRef, useState } from "react";

import { ui } from "../utils/ui";
import { Icon } from "./ui/Icon";

const SPEEDS = [0.5, 1, 1.5, 2] as const;
const STEP_DURATION = 1200;

const CONTROL =
  "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-control border border-line-strong bg-surface text-ink transition hover:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-40";

interface IterationPlayerProps {
  steps: { title: string }[];
  activeIndex: number;
  onChange: (index: number) => void;
  className?: string;
}

/** Walks through the working one step at a time, by hand or by itself. */
export function IterationPlayer({
  steps,
  activeIndex,
  onChange,
  className = "",
}: IterationPlayerProps) {
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const last = Math.max(0, steps.length - 1);
  const index = Math.min(Math.max(activeIndex, 0), last);
  const current = steps[index];

  useEffect(() => {
    if (!playing || steps.length <= 1 || index >= last) return;
    const timer = window.setTimeout(() => {
      const next = index + 1;
      onChangeRef.current(next);
      if (next >= last) setPlaying(false);
    }, STEP_DURATION / speed);
    return () => window.clearTimeout(timer);
  }, [playing, index, last, speed, steps.length]);

  if (steps.length === 0) return null;

  function togglePlay(): void {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (index >= last) onChange(0);
    setPlaying(true);
  }

  function move(next: number): void {
    setPlaying(false);
    onChange(Math.min(Math.max(next, 0), last));
  }

  function changeSpeed(): void {
    const currentIndex = SPEEDS.indexOf(speed);
    setSpeed(SPEEDS[(currentIndex + 1) % SPEEDS.length]);
  }

  return (
    <section
      aria-label="Step controls"
      className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${className}`}
    >
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => move(index - 1)}
          disabled={index === 0}
          aria-label="Previous step"
          title="Previous step"
          className={CONTROL}
        >
          <Icon name="chevronLeft" size={17} />
        </button>
        <button
          type="button"
          onClick={togglePlay}
          disabled={steps.length <= 1}
          aria-label={playing ? "Pause playback" : "Play iterations"}
          title={playing ? "Pause" : "Play iterations"}
          className={CONTROL}
        >
          <Icon name={playing ? "pause" : "play"} size={15} />
        </button>
        <button
          type="button"
          onClick={() => move(index + 1)}
          disabled={index === last}
          aria-label="Next step"
          title="Next step"
          className={CONTROL}
        >
          <Icon name="chevronRight" size={17} />
        </button>
        <button
          type="button"
          onClick={changeSpeed}
          aria-label={`Playback speed ${speed}×. Change speed`}
          title="Change playback speed"
          className={`${ui.btnQuiet} min-w-11 tabular-nums`}
        >
          {speed}×
        </button>
      </div>
      <label className="flex min-w-40 flex-1 items-center gap-3 text-sm text-ink-muted">
        <span className="shrink-0">Go to step</span>
        <input
          type="range"
          min={1}
          max={steps.length}
          step={1}
          value={index + 1}
          onChange={(event) => move(Number(event.target.value) - 1)}
          aria-label="Iteration step"
          aria-valuetext={`Step ${index + 1} of ${steps.length}: ${current.title}`}
          className="h-6 w-full cursor-pointer accent-[var(--color-accent-solid)]"
        />
        <span className="shrink-0 tabular-nums">
          {index + 1} of {steps.length}
        </span>
      </label>
    </section>
  );
}
