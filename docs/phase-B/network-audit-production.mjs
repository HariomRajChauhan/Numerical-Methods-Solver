// Phase B production network audit: home, solver, all four legal routes and
// both generated notice files, in Light/Paper/Dark at 1366x768 and 390x844.
// Reproduce after `cd frontend && npm run build && npm run preview -- --host 127.0.0.1 --port 4173`:
//   BASE=http://127.0.0.1:4173 node docs/phase-B/network-audit-production.mjs
import { chromium } from "../../frontend/node_modules/playwright/index.mjs";

const BASE = process.env.BASE || "http://127.0.0.1:4173";
const PAGES = [
  ["home", "/"],
  ["solver", "/methods/bisection"],
  ["terms", "/legal/terms"],
  ["privacy", "/legal/privacy"],
  ["disclaimer", "/legal/disclaimer"],
  ["licenses", "/legal/licenses"],
  ["notices-json", "/third-party-notices.json"],
  ["notices-txt", "/THIRD_PARTY_NOTICES.txt"],
];
const THEMES = ["light", "paper", "dark"];
const SIZES = [
  { tag: "1366", width: 1366, height: 768 },
  { tag: "390", width: 390, height: 844 },
];

const browser = await chromium.launch({ headless: true });
const perPage = new Map();
const all = [];
const consoleErrors = [];
const failed = [];

for (const size of SIZES) {
  for (const theme of THEMES) {
    const context = await browser.newContext({
      viewport: { width: size.width, height: size.height },
      deviceScaleFactor: 1,
    });
    await context.addInitScript((mode) => {
      try {
        localStorage.setItem("nms-theme", JSON.stringify({ state: { mode }, version: 0 }));
      } catch {}
    }, theme);
    const page = await context.newPage();
    for (const [name, route] of PAGES) {
      const bucket = [];
      const onRequest = (request) => {
        const entry = { url: request.url(), type: request.resourceType(), method: request.method() };
        bucket.push(entry);
        all.push(entry);
      };
      const onConsole = (message) => {
        if (message.type() === "error") consoleErrors.push(`${name}/${theme}/${size.tag}: ${message.text()}`);
      };
      const onFailed = (request) =>
        failed.push(`${name}/${theme}/${size.tag}: ${request.url()} ${request.failure()?.errorText}`);
      page.on("request", onRequest);
      page.on("console", onConsole);
      page.on("requestfailed", onFailed);
      const response = await page.goto(BASE + route, { waitUntil: "networkidle" });
      console.log(
        `NAV page=${name.padEnd(12)} theme=${theme.padEnd(5)} size=${size.tag} status=${response.status()} requests=${bucket.length}`,
      );
      perPage.set(`${name}/${theme}/${size.tag}`, bucket);
      page.off("request", onRequest);
      page.off("console", onConsole);
      page.off("requestfailed", onFailed);
      await page.waitForTimeout(120);
    }
    await context.close();
  }
}
await browser.close();

const origins = {};
for (const request of all) {
  const url = new URL(request.url);
  const origin = url.origin === "null" ? "data:/blob:" : url.origin;
  origins[origin] = (origins[origin] || 0) + 1;
}

console.log("\n=== TOTAL REQUEST COUNT BY (page/theme/size) ===");
for (const [key, value] of perPage) console.log(String(value.length).padStart(4), key);
console.log(`TOTAL ${all.length}`);
console.log("\n=== REQUEST ORIGINS ===");
for (const [origin, count] of Object.entries(origins).sort((a, b) => b[1] - a[1])) {
  console.log(String(count).padStart(5), origin);
}
const crossOrigin = all.filter((request) => {
  const url = new URL(request.url);
  return url.origin !== BASE && url.protocol !== "data:" && url.protocol !== "blob:";
});
console.log("\n=== CROSS-ORIGIN REQUESTS ===");
console.log(crossOrigin.length ? crossOrigin.map((r) => `${r.method} ${r.type} ${r.url}`).join("\n") : "(none)");
console.log("\n=== UNIQUE REQUEST PATHS ===");
for (const url of [...new Set(all.map((r) => new URL(r.url).pathname))].sort()) console.log(url);
console.log("\n=== CONSOLE ERRORS ===");
console.log(consoleErrors.length ? consoleErrors.join("\n") : "(none)");
console.log("\n=== FAILED REQUESTS ===");
console.log(failed.length ? failed.join("\n") : "(none)");
if (crossOrigin.length > 0 || consoleErrors.length > 0 || failed.length > 0) process.exit(1);
