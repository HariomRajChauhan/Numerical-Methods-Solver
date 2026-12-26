import { create } from "zustand";
import { persist } from "zustand/middleware";

export type DisplaySize = "normal" | "large" | "tv";

/**
 * A website cannot know how far away the reader sits, so the text size for a TV
 * or a projector is the reader's own choice.
 */
export const DISPLAY_SCALES: Record<DisplaySize, number> = { normal: 1, large: 1.25, tv: 1.6 };

function sanitize(size: unknown): DisplaySize {
  return typeof size === "string" && size in DISPLAY_SCALES ? (size as DisplaySize) : "normal";
}

/** Write the choice to <html>, where `font-size` and the TV border read it. */
export function applyDisplaySize(size: DisplaySize): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.size = size;
  document.documentElement.style.setProperty("--display-scale", String(DISPLAY_SCALES[size]));
}

interface DisplayState {
  size: DisplaySize;
  setSize: (size: DisplaySize) => void;
}

export const useDisplayStore = create<DisplayState>()(
  persist(
    (set) => ({
      size: "normal",
      setSize: (size) => {
        applyDisplaySize(size);
        set({ size });
      },
    }),
    {
      name: "nms-display-size",
      merge: (saved, current) => ({
        ...current,
        size: sanitize((saved as Partial<DisplayState> | undefined)?.size),
      }),
    },
  ),
);
