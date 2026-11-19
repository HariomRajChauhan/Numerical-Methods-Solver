// Reproducible Phase B legal-page screenshots.
// Prerequisites: cd frontend && npm run build && npm run preview -- --host 127.0.0.1 --port 4173
// Run from anywhere: BASE=http://127.0.0.1:4173 node docs/phase-B/capture-legal-screenshots.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "../../frontend/node_modules/playwright/index.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "screenshots");
fs.mkdirSync(outDir, { recursive: true });

const base = process.env.BASE || "http://127.0.0.1:4173";
const pages = [
  ["terms", "/legal/terms"],
  ["privacy", "/legal/privacy"],
  ["disclaimer", "/legal/disclaimer"],
  ["licenses", "/legal/licenses"],
];
const themes = ["light", "paper", "dark"];
const viewports = [
  { tag: "1366", width: 1366, height: 768 },
  { tag: "390", width: 390, height: 844 },
];

const browser = await chromium.launch({ headless: true });
for (const viewport of viewports) {
  for (const theme of themes) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: 1,
    });
    await context.addInitScript((mode) => {
      try {
        localStorage.setItem("nms-theme", JSON.stringify({ state: { mode }, version: 0 }));
      } catch {}
    }, theme);
    const page = await context.newPage();
    for (const [name, route] of pages) {
      const response = await page.goto(base + route, { waitUntil: "networkidle" });
      await page.getByText(/Last updated:/).first().waitFor({ state: "visible" });
      const file = `phaseB-${name}-${theme}-${viewport.tag}.png`;
      await page.screenshot({ path: path.join(outDir, file), fullPage: true });
      console.log(`${file}  status=${response.status()}  data-theme=${await page.locator("html").getAttribute("data-theme")}`);
    }
    await context.close();
  }
}
await browser.close();
