import { readFileSync } from "node:fs";

import { afterEach, describe, expect, it, vi } from "vitest";

import { fakeCaches } from "./fakeCaches";

const SOURCE = readFileSync("src/offline/worker.js", "utf8");
const ORIGIN = "https://nms.test";

const html = (text: string) =>
  new Response(text, { headers: { "content-type": "text/html; charset=utf-8" } });
const script = (text: string) =>
  new Response(text, { headers: { "content-type": "text/javascript" } });

/** Runs the worker as the browser would, with a version, a network and a cache of the test. */
function startWorker(
  version: string,
  network: (path: string) => Promise<Response>,
  caches = fakeCaches(),
) {
  const handlers = new Map<string, (event: unknown) => void>();
  const self = {
    location: { origin: ORIGIN },
    clients: { claim: async () => undefined },
    addEventListener: (type: string, handler: (event: unknown) => void) =>
      handlers.set(type, handler),
  };
  const code = SOURCE.replace("__VERSION__", version)
    .replace("__FILES__", JSON.stringify(["/", `/assets/main-${version}.js`]))
    .replace("__LARGE_FILES__", JSON.stringify(["/assets/plotly-1.js"]));
  const fetch = vi.fn(async (request: string | { url: string }) =>
    network(typeof request === "string" ? request : request.url.replace(ORIGIN, "")),
  );
  new Function("self", "caches", "fetch", code)(self, caches, fetch);

  const run = async (type: string) => {
    let work: Promise<unknown> = Promise.resolve();
    handlers.get(type)?.({ waitUntil: (promise: Promise<unknown>) => (work = promise) });
    await work;
  };
  /** The worker's answer, or "untouched" when it leaves the request to the browser. */
  const ask = async (url: string, mode = "no-cors", method = "GET") => {
    let answer: Promise<Response> | undefined;
    handlers.get("fetch")?.({
      request: { url: url.startsWith("http") ? url : ORIGIN + url, mode, method },
      respondWith: (promise: Promise<Response>) => (answer = promise),
    });
    return answer ? (await answer).text() : "untouched";
  };
  return { caches, fetch, run, ask };
}

const site = (version: string) => async (path: string) => {
  if (path === `/assets/main-${version}.js`) return script(`main ${version}`);
  if (path === "/assets/plotly-1.js") return script("plotly");
  // The host answers everything else with the home page, also a file that does not exist.
  return html(`<script src="/assets/main-${version}.js"></script>`);
};
const noNetwork = async (): Promise<Response> => {
  throw new TypeError("Failed to fetch");
};

afterEach(() => {
  vi.useRealTimers();
});

describe("service worker", () => {
  it("opens every page from the copy when there is no network", async () => {
    const online = startWorker("a", site("a"));
    await online.run("install");
    const offline = startWorker("a", noNetwork, online.caches);
    expect(await offline.ask("/methods/bisection", "navigate")).toContain("main-a.js");
    expect(await offline.ask("/assets/main-a.js")).toBe("main a");
  });

  it("prefers the network for a page, so that a new version shows at once", async () => {
    const old = startWorker("a", site("a"));
    await old.run("install");
    const later = startWorker("a", site("b"), old.caches);
    expect(await later.ask("/", "navigate")).toContain("main-b.js");
  });

  it("shows the copy when the network is too slow or the host is down", async () => {
    const online = startWorker("a", site("a"));
    await online.run("install");
    const down = startWorker(
      "a",
      async () => new Response("bad gateway", { status: 502 }),
      online.caches,
    );
    expect(await down.ask("/", "navigate")).toContain("main-a.js");

    vi.useFakeTimers();
    const slow = startWorker("a", () => new Promise(() => undefined), online.caches);
    const page = slow.ask("/", "navigate");
    await vi.advanceTimersByTimeAsync(5000);
    expect(await page).toContain("main-a.js");
  });

  it("never touches the solver, other servers or anything that is sent", async () => {
    const worker = startWorker("a", site("a"));
    await worker.run("install");
    expect(await worker.ask("/api/methods", "cors")).toBe("untouched");
    expect(await worker.ask("https://api.test/api/solve/bisection", "cors")).toBe("untouched");
    expect(await worker.ask("/", "navigate", "POST")).toBe("untouched");
  });

  it("does not save the home page in place of a missing file", async () => {
    const broken = startWorker("a", async () => html("main-a.js"));
    await expect(broken.run("install")).rejects.toThrow("Could not save /assets/main-a.js");
  });

  it("does not mix the page of one version with the files of another", async () => {
    const during = startWorker("a", async (path) => (path === "/" ? site("b")(path) : site("a")(path)));
    await expect(during.run("install")).rejects.toThrow("another version");
  });

  it("removes the old site, keeps the saved methods and does not load graphs twice", async () => {
    const old = startWorker("a", site("a"));
    await old.run("install");
    await (await old.caches.open("nms-data-v1")).put("/offline/catalog.json", script("{}"));
    expect(await old.ask("/assets/plotly-1.js")).toBe("plotly");

    const next = startWorker("b", site("b"), old.caches);
    await next.run("install");
    expect(next.fetch).not.toHaveBeenCalledWith("/assets/plotly-1.js", expect.anything());
    // Until it takes over, a tab with the old version still finds all of its files.
    expect(await old.caches.keys()).toContain("nms-app-a");
    await next.run("activate");
    expect((await old.caches.keys()).sort()).toEqual(["nms-app-b", "nms-data-v1"]);

    const offline = startWorker("b", noNetwork, old.caches);
    expect(await offline.ask("/assets/plotly-1.js")).toBe("plotly");
  });
});
