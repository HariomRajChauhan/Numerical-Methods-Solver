import { useSyncExternalStore } from "react";
import { useLocation } from "react-router-dom";

import { useDisplayStore } from "../store/display";
import { useSidebarStore, type SidebarMode } from "../store/sidebar";

/** Below this width, in rem, a method page needs the room more than the sidebar does. */
const SIDEBAR_MIN_REM = 80;

function subscribe(listener: () => void): () => void {
  window.addEventListener("resize", listener);
  return () => window.removeEventListener("resize", listener);
}

function isNarrow(): boolean {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  return window.innerWidth / rem < SIDEBAR_MIN_REM;
}

/**
 * Whether the sidebar shows. Until the student opens or closes it, it starts
 * closed on narrow method pages and on a TV. After that, their choice wins.
 */
export function useSidebarMode(): { mode: SidebarMode; toggle: () => void } {
  const { pathname } = useLocation();
  const saved = useSidebarStore((state) => state.mode);
  const chosen = useSidebarStore((state) => state.chosen);
  const setMode = useSidebarStore((state) => state.setMode);
  // Reading the size here also measures again when it changes.
  const tv = useDisplayStore((state) => state.size) === "tv";
  const narrow = useSyncExternalStore(subscribe, isNarrow, () => false);

  const startsClosed = tv || (narrow && pathname.startsWith("/methods/"));
  const mode = !chosen && startsClosed ? "hidden" : saved;
  return { mode, toggle: () => setMode(mode === "expanded" ? "hidden" : "expanded") };
}
