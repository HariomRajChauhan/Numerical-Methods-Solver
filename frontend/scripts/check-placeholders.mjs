#!/usr/bin/env node
/**
 * Release gate for owner placeholders.
 *
 * Default (development): warn only, so local/CI builds still work while the
 * owner is filling docs/owner-review.md.
 * --production: fail if any [OWNER ...] marker remains in src/content or dist.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const frontendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const production = process.argv.includes("--production");
const roots = [path.join(frontendDir, "src/content")];
const distDir = path.join(frontendDir, "dist");
if (fs.existsSync(distDir)) roots.push(distDir);
const extensions = new Set([".ts", ".tsx", ".js", ".mjs", ".json", ".css", ".html", ".txt"]);
const marker = /\[OWNER[^\]\n]*\]/g;
const findings = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (extensions.has(path.extname(entry.name))) {
      const text = fs.readFileSync(full, "utf8");
      for (const [index, line] of text.split(/\r?\n/).entries()) {
        for (const match of line.matchAll(marker)) {
          findings.push({
            file: path.relative(frontendDir, full),
            line: index + 1,
            marker: match[0],
            context: line.trim().slice(0, 160),
          });
        }
      }
    }
  }
}

for (const root of roots) walk(root);

const uniqueMarkers = [...new Set(findings.map((finding) => finding.marker))].sort();
console.log(
  `check:placeholders ${production ? "(production)" : "(development)"}: scanned ${roots.length} root(s), ` +
    `${findings.length} occurrence(s), ${uniqueMarkers.length} unique marker(s)`,
);
for (const finding of findings) {
  console.log(`  ${finding.file}:${finding.line}  ${finding.marker}`);
  console.log(`      ${finding.context}`);
}
if (uniqueMarkers.length > 0) {
  const message = `owner placeholders remain: ${uniqueMarkers.join(", ")} (see docs/owner-review.md)`;
  if (production) {
    console.error(`check:placeholders FAIL: ${message}`);
    process.exit(1);
  }
  console.warn(`check:placeholders WARN: ${message}`);
} else {
  console.log("check:placeholders OK: no owner markers found");
}
