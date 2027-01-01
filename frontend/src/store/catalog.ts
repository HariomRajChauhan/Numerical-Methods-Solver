import { create } from "zustand";

import { api, ApiError } from "../api/client";
import { backendUnavailableError, waitForBackendReady } from "./connection";
import { coursePlace } from "../content/methodOrder";
import { readSavedCatalog, saveCatalog } from "../offline/offlineCopy";
import type { ChapterInfo, MethodCatalog, MethodMeta } from "../types/api";

interface CatalogState {
  chapters: ChapterInfo[];
  methods: MethodMeta[];
  status: "idle" | "loading" | "ready" | "error";
  error?: ApiError;
  /** True while the methods come from the copy on this device, until the server has answered. */
  fromCopy: boolean;
  /** Fetch the catalogue once (cached afterwards unless force=true). */
  load: (force?: boolean) => Promise<void>;
}

/** Two parts of the page may ask at the same moment. One request is enough. */
let running = false;

export const useCatalogStore = create<CatalogState>()((set, get) => ({
  chapters: [],
  methods: [],
  status: "idle",
  error: undefined,
  fromCopy: false,
  load: async (force = false) => {
    const { status, fromCopy } = get();
    if (!force && (running || status === "loading" || (status === "ready" && !fromCopy))) return;
    running = true;
    if (status !== "ready") {
      set({ status: "loading", error: undefined });
      // The copy on this device fills the page at once. The server's answer replaces it.
      void readSavedCatalog().then((saved) => {
        if (saved && get().status !== "ready") {
          set({ ...saved, status: "ready", error: undefined, fromCopy: true });
        }
      });
    }

    // A cold Render instance needs to wake before the catalogue can load.
    // A forced reload is an explicit user action, so it may restart a failed
    // connection cycle.
    try {
      const ready = await waitForBackendReady(force);
      if (!ready) {
        if (!get().fromCopy) set({ status: "error", error: backendUnavailableError() });
        return;
      }
      const catalog: MethodCatalog = await api.getCatalog();
      set({
        chapters: catalog.chapters,
        methods: catalog.methods,
        status: "ready",
        error: undefined,
        fromCopy: false,
      });
      void saveCatalog({ chapters: catalog.chapters, methods: catalog.methods });
    } catch (error) {
      if (get().fromCopy) return;
      set({
        status: "error",
        error: error instanceof ApiError ? error : new ApiError("Failed to load methods."),
      });
    } finally {
      running = false;
    }
  },
}));

/** Methods belonging to one chapter (available first, then in the order of the course). */
export function selectChapterMethods(methods: MethodMeta[], chapterId: string): MethodMeta[] {
  return methods
    .filter((method) => method.chapter === chapterId)
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === "available" ? -1 : 1;
      return coursePlace(a.id) - coursePlace(b.id) || a.name.localeCompare(b.name);
    });
}

export function selectChapter(chapters: ChapterInfo[], chapterId: string): ChapterInfo | undefined {
  return chapters.find((chapter) => chapter.id === chapterId);
}

/** Case-insensitive search over name, summary and chapter title. */
export function searchMethods(methods: MethodMeta[], query: string): MethodMeta[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];

  function score(method: MethodMeta): number {
    const name = method.name.toLowerCase();
    if (name === needle) return 5;
    if (name.startsWith(needle)) return 4;
    if (name.includes(needle)) return 3;
    if (method.id.includes(needle)) return 2;
    if (method.chapter_title.toLowerCase().includes(needle)) return 1;
    return 0;
  }

  return methods
    .filter((method) =>
      [method.name, method.summary, method.chapter_title, method.id]
        .join(" ")
        .toLowerCase()
        .includes(needle),
    )
    .sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
}
