// Programmatic DOM verification for the Phase B legal routes.
// Run with the production preview on 127.0.0.1:4173:
//   node docs/phase-B/verify-legal-dom.mjs
import { chromium } from "../../frontend/node_modules/playwright/index.mjs";

const base = process.env.BASE || "http://127.0.0.1:4173";
const routes = [
  ["/legal/terms", "Terms of Use"],
  ["/legal/privacy", "Privacy Policy"],
  ["/legal/disclaimer", "Disclaimer"],
  ["/legal/licenses", "Licenses and third-party notices"],
];
const themes = ["light", "paper", "dark"];
const browser = await chromium.launch({ headless: true });
let failures = 0;

for (const viewport of [
  { tag: "1366", width: 1366, height: 768 },
  { tag: "390", width: 390, height: 844 },
]) {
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
    for (const [route, heading] of routes) {
      const response = await page.goto(base + route, { waitUntil: "networkidle" });
      const result = await page.evaluate(() => ({
        h1: document.querySelector("h1")?.textContent?.trim() ?? "",
        updated: [...document.querySelectorAll("p")]
          .map((node) => node.textContent?.trim() ?? "")
          .find((text) => text.startsWith("Last updated:")) ?? "",
        footer: document.querySelector("footer p")?.textContent?.trim() ?? "",
        theme: document.documentElement.getAttribute("data-theme"),
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        canvas: getComputedStyle(document.documentElement).getPropertyValue("--color-canvas").trim(),
        headingFont: getComputedStyle(document.querySelector("h1")).fontFamily,
      }));
      const ok =
        response.status() === 200 &&
        result.h1 === heading &&
        result.updated === "Last updated: 2026-11-19" &&
        result.footer.includes("drafting aid, not legal advice") &&
        result.theme === theme &&
        result.scrollWidth <= result.clientWidth + 1;
      if (!ok) failures += 1;
      console.log(
        `${ok ? "OK  " : "FAIL"} ${viewport.tag} ${theme.padEnd(5)} ${route.padEnd(20)} ` +
          `status=${response.status()} updated="${result.updated}" theme=${result.theme} ` +
          `scroll=${result.scrollWidth}/${result.clientWidth} canvas=${result.canvas} ` +
          `headingFont=${result.headingFont.split(",")[0]}`,
      );
    }
    await context.close();
  }
}
await browser.close();
console.log(`\nRESULT: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
