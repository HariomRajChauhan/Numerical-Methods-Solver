import { chromium } from '/home/hrch/Documents/Coding_Part/Numerical-Methods-Solver/frontend/node_modules/playwright/index.mjs';
import fs from 'node:fs';

const BASE = 'http://localhost:5173';
const OUT = '/home/hrch/Documents/Coding_Part/Numerical-Methods-Solver/frontend/docs/screenshots/phase-A';
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ headless: true });
const requests = [];
const consoleErrors = [];
const failed = [];

const themes = ['light', 'paper', 'dark'];
const sizes = [{ width: 1366, height: 768, tag: '1366' }, { width: 390, height: 844, tag: '390' }];

for (const size of sizes) {
  for (const theme of themes) {
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1 });
    await context.addInitScript((t) => {
      try { localStorage.setItem('nms-theme', JSON.stringify({ state: { mode: t }, version: 0 })); } catch {}
    }, theme);
    const page = await context.newPage();
    page.on('request', (r) => requests.push({ url: r.url(), type: r.resourceType(), method: r.method() }));
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('requestfailed', (r) => failed.push({ url: r.url(), error: r.failure()?.errorText }));

    for (const [name, path] of [['home', '/'], ['solver', '/methods/bisection']]) {
      const resp = await page.goto(BASE + path, { waitUntil: 'networkidle' });
      console.log(`NAV theme=${theme} size=${size.tag} path=${path} status=${resp.status()}`);
      await page.screenshot({ path: `${OUT}/phaseA-${name}-${theme}-${size.tag}.png`, fullPage: false });
      await page.waitForTimeout(200);
    }
    await context.close();
  }
}
await browser.close();

const origins = {};
for (const r of requests) {
  const u = new URL(r.url);
  const o = u.origin === 'null' ? 'data:/blob:' : u.origin;
  origins[o] = (origins[o] || 0) + 1;
}
console.log('\n=== REQUEST ORIGINS (count) ===');
for (const [o, c] of Object.entries(origins).sort((a, b) => b[1] - a[1])) console.log(String(c).padStart(5), o);
console.log('\n=== NON-SAME-ORIGIN REQUESTS (excluding data:/blob:) ===');
const cross = requests.filter((r) => { const u = new URL(r.url); return u.origin !== BASE && u.protocol !== 'data:' && u.protocol !== 'blob:'; });
if (!cross.length) console.log('(none)');
else for (const r of cross) console.log(r.method, r.type, r.url);
console.log('\n=== UNIQUE REQUEST URLS ===');
for (const u of [...new Set(requests.map((r) => r.url))].sort()) console.log(u);
console.log('\n=== CONSOLE ERRORS ===');
console.log(consoleErrors.length ? consoleErrors.join('\n') : '(none)');
console.log('\n=== FAILED REQUESTS ===');
console.log(failed.length ? JSON.stringify(failed, null, 2) : '(none)');
