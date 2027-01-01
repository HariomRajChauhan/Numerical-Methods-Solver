import type { MethodCatalog, MethodMeta } from "../types/api";

/** The chapters and methods, with theory, formulas and pseudocode. Site files are in worker.js. */
const DATA_CACHE = "nms-data-v1";
const CATALOG_KEY = "/offline/catalog.json";

/** Browsers offer this storage only on https and on localhost. */
function storage(): CacheStorage | undefined {
  return typeof caches === "undefined" ? undefined : caches;
}

export async function saveCatalog(catalog: MethodCatalog): Promise<void> {
  try {
    const cache = await storage()?.open(DATA_CACHE);
    await cache?.put(CATALOG_KEY, new Response(JSON.stringify(catalog)));
  } catch {
    // Full or blocked storage must never stop the site from working.
  }
}

export async function readSavedCatalog(): Promise<MethodCatalog | undefined> {
  try {
    const cache = await storage()?.open(DATA_CACHE);
    const saved = await cache?.match(CATALOG_KEY);
    const catalog = (await saved?.json()) as MethodCatalog | undefined;
    return catalog?.chapters?.length && catalog.methods?.length ? catalog : undefined;
  } catch {
    return undefined;
  }
}

export async function readSavedMethod(methodId: string): Promise<MethodMeta | undefined> {
  return (await readSavedCatalog())?.methods.find((method) => method.id === methodId);
}

/** Keeps a copy of the site for the next visit. Only in the built site, never while developing. */
export function keepOfflineCopy(): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  const register = (): void => {
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  };
  // After the page has loaded, so that saving never slows down the first visit.
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}

/** Removes everything saved for offline use. The next visit with internet saves it again. */
export async function removeOfflineCopy(): Promise<boolean> {
  try {
    const registrations = (await navigator.serviceWorker?.getRegistrations()) ?? [];
    await Promise.all(registrations.map((registration) => registration.unregister()));
    const names = ((await storage()?.keys()) ?? []).filter((name) => name.startsWith("nms-"));
    await Promise.all(names.map((name) => caches.delete(name)));
    return names.length > 0;
  } catch {
    return false;
  }
}
