import { useSyncExternalStore } from "react";

import { resolveTheme, useThemeStore } from "../store/theme";

function subscribeToSystemTheme(onChange: () => void): () => void {
  const media = window.matchMedia?.("(prefers-color-scheme: dark)");
  media?.addEventListener("change", onChange);
  return () => media?.removeEventListener("change", onChange);
}

/** The theme on screen, updated when the visitor or the operating system changes it. */
export function useResolvedTheme(): "light" | "paper" | "dark" {
  const mode = useThemeStore((state) => state.mode);
  return useSyncExternalStore(
    subscribeToSystemTheme,
    () => resolveTheme(mode),
    () => "light",
  );
}
