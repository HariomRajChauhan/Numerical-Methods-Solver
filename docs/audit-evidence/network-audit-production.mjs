// Production-preview network audit. Run from the repository root after
// `cd frontend && npm run build && npm run preview -- --port 4173`.
// Usage: BASE=http://127.0.0.1:4173 node docs/audit-evidence/network-audit-production.mjs
import { chromium } from "../../frontend/node_modules/playwright/index.mjs";

const BASE = process.env.BASE || "http://127.0.0.1:4173";
const browser = await chromium.launch({ headless: true });
const perPage = new Map();
const all = [];
const consoleErrors = [];
const failed = [];

const key = (name, theme, tag) => `${name}/${theme}/${tag}`;
for (const tag of ["1366", "390"]) {
  const width = tag === "1366" ? 1366 : 390;
  const height = tag === "1366" ? 768 : 844;
  for (const theme of ["light", "paper", "dark"]) {
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 1,
    });
    await context.addInitScript((t) => {
      try {
        localStorage.setItem("nms-theme", JSON.stringify({ state: { mode: t }, version: 0 }));
      } catch {}
    }, theme);
    const page = await context.newPage();
    for (const [name, path] of [["home", "/"], ["solver", "/methods/bisection"]]) {
      const bucket = [];
      const onRequest = (r) => {
        const entry = { url: r.url(), type: r.resourceType(), method: r.method() };
        bucket.push(entry);
        all.push(entry);
      };
      const onConsole = (m) => {
        if (m.type() === "error") consoleErrors.push(`${key(name, theme, tag)}: ${m.text()}`);
      };
      const onFailed = (r) => failed.push(`${key(name, theme, tag)}: ${r.url()} ${r.failure()?.errorText}`);
      page.on("request", onRequest);
      page.on("console", onConsole);
      page.on("requestfailed", onFailed);
      const resp = await page.goto(BASE + path, { waitUntil: "networkidle" });
      console.log(`NAV theme=${theme} size=${tag} path=${path} status=${resp.status()} requests=${bucket.length}`);
      perPage.set(key(name, theme, tag), bucket);
      page.off("request", onRequest);
      page.off("console", onConsole);
      page.off("requestfailed", onFailed);
      await page.waitForTimeout(150);
    }
    await context.close();
  }
}
await browser.close();

const origins = {};
for (const r of all) {
  const u = new URL(r.url);
  const o = u.origin === "null" ? "data:/blob:" : u.origin;
  origins[o] = (origins[o] || 0) + 1;
}
console.log("\n=== REQUEST COUNTS BY PAGE ===");
for (const [k, v] of perPage) console.log(String(v.length).padStart(4), k);
console.log(`TOTAL ${all.length}`);
console.log("\n=== REQUEST ORIGINS (count) ===");
for (const [o, c] of Object.entries(origins).sort((a, b) => b[1] - a[1])) console.log(String(c).padStart(5), o);
console.log("\n=== NON-SAME-ORIGIN REQUESTS (excluding data:/blob:) ===");
const cross = all.filter((r) => {
  const u = new URL(r.url);
  return u.origin !== BASE && u.protocol !== "data:" && u.protocol !== "blob:";
});
console.log(cross.length ? cross.map((r) => `${r.method} ${r.type} ${r.url}`).join("\n") : "(none)");
console.log("\n=== UNIQUE REQUEST URLS ===");
for (const u of [...new Set(all.map((r) => r.url))].sort()) console.log(u);
console.log("\n=== CONSOLE ERRORS ===");
console.log(consoleErrors.length ? consoleErrors.join("\n") : "(none)");
console.log("\n=== FAILED REQUESTS ===");
console.log(failed.length ? failed.join("\n") : "(none)");
