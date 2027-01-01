/*
 * The service worker. It keeps a copy of the site, so that pages open without internet.
 * vite.config.ts fills in the two lists and the version, and writes the result to dist/sw.js.
 *
 * Three rules keep students on the newest version:
 * 1. A page is always asked from the network first. The copy is only for when that fails.
 * 2. Each build has its own complete copy, so files of two versions never mix.
 * 3. A new copy replaces the old one only after every tab of the old version is closed.
 *
 * Calls to the API and everything from other servers pass through untouched.
 */
const CACHE = "nms-app-__VERSION__";
/** Saved on the first visit. The first is the page itself, the second is its main script. */
const FILES = __FILES__;
/** Large files for graphs. They are saved when they are first used. */
const LARGE_FILES = __LARGE_FILES__;
/** How long a page may take before the copy is shown instead. */
const PAGE_TIMEOUT_MS = 5000;

const isHtml = (response) => (response.headers.get("content-type") ?? "").includes("text/html");

/** The host answers a missing file with the home page, so the type decides as well. */
const isFile = (response) => response.ok && !response.redirected && !isHtml(response);

/** A file with a hash in its name never changes, so an older copy can be used again. */
async function savedBefore(path) {
  return path.startsWith("/assets/") ? caches.match(path) : undefined;
}

async function saveAll() {
  const cache = await caches.open(CACHE);
  const [page, mainScript] = FILES;
  await Promise.all(
    FILES.map(async (path) => {
      const response =
        (await savedBefore(path)) ?? (await fetch(path, { cache: "no-cache" }));
      if (path === page) {
        // During a release the page and this script can come from different versions.
        const fits = response.ok && (await response.clone().text()).includes(mainScript);
        if (!fits) throw new Error("The page belongs to another version.");
      } else if (!isFile(response)) {
        throw new Error(`Could not save ${path}`);
      }
      await cache.put(path, response);
    }),
  );
  for (const path of LARGE_FILES) {
    const response = await savedBefore(path);
    if (response) await cache.put(path, response);
  }
}

async function removeOldCopies() {
  const names = await caches.keys();
  await Promise.all(
    names
      .filter((name) => name.startsWith("nms-app-") && name !== CACHE)
      .map((name) => caches.delete(name)),
  );
  await self.clients.claim();
}

async function openPage(request) {
  const copy = async () => (await caches.open(CACHE)).match(FILES[0]);
  const network = fetch(request);
  let timer;
  const tooSlow = new Promise((resolve) => {
    timer = setTimeout(resolve, PAGE_TIMEOUT_MS);
  });
  try {
    // A server error is no reason to hide the site either.
    const response = await Promise.race([network, tooSlow]);
    if (response && response.status < 500) return response;
    return (await copy()) ?? (await network);
  } catch {
    return (await copy()) ?? Response.error();
  } finally {
    clearTimeout(timer);
    network.catch(() => undefined);
  }
}

async function openFile(request, path) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(path);
  if (saved) return saved;
  const response = await fetch(request);
  if (LARGE_FILES.includes(path) && isFile(response)) {
    await cache.put(path, response.clone()).catch(() => undefined);
  }
  return response;
}

self.addEventListener("install", (event) => event.waitUntil(saveAll()));
self.addEventListener("activate", (event) => event.waitUntil(removeOldCopies()));
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") {
    event.respondWith(openPage(request));
  } else if (FILES.includes(url.pathname) || LARGE_FILES.includes(url.pathname)) {
    event.respondWith(openFile(request, url.pathname));
  }
});
