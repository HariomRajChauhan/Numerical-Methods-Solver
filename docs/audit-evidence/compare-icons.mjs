// Dev-only comparison of the project's inline SVG path data against the Lucide
// icon set. This script is NOT part of the application build or the notices
// generator. Reproduce with the commands in docs/audit-evidence/README.md.
//
// Usage:
//   LUCIDE_ICONS_DIR=/path/to/lucide-static/icons \
//     node docs/audit-evidence/compare-icons.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const projectFile = path.resolve(here, "../../frontend/src/components/ui/Icon.tsx");
const lucideDir = process.env.LUCIDE_ICONS_DIR;

if (!lucideDir || !fs.existsSync(lucideDir)) {
  throw new Error("Set LUCIDE_ICONS_DIR to the lucide-static icons directory (see README.md).");
}

const projectSrc = fs.readFileSync(projectFile, "utf8");
const projectPaths = [...projectSrc.matchAll(/\bd="([^"]+)"/g)].map((m) => m[1]);
const norm = (s) =>
  s
    .trim()
    .replace(/[\s,]+/g, " ")
    .replace(/\s/g, "")
    .replace(/([MLHVCSQTAmlhvcsqta])/g, "|$1")
    .replace(/\|+/g, "|");

const files = fs.readdirSync(lucideDir).filter((f) => f.endsWith(".svg"));
const lucide = new Map();
for (const f of files) {
  const svg = fs.readFileSync(path.join(lucideDir, f), "utf8");
  lucide.set(f.replace(/\.svg$/, ""), [...svg.matchAll(/\bd="([^"]+)"/g)].map((m) => m[1]));
}

console.log("Project inline-SVG path elements:", projectPaths.length);
console.log("Lucide icon files compared:", files.length);
console.log(
  "Lucide total path elements:",
  [...lucide.values()].reduce((a, b) => a + b.length, 0),
);

const exact = [];
const normalized = [];
for (const p of projectPaths) {
  for (const [name, ds] of lucide) {
    for (const d of ds) {
      if (p === d) exact.push({ name, d: p });
      else if (norm(p) === norm(d)) normalized.push({ name, p, d });
    }
  }
}
console.log("\n=== EXACT path-data matches ===");
console.log(exact.length ? exact.map((x) => `${x.name}: ${x.d}`).join("\n") : "(none)");
console.log("\n=== NORMALIZED-only matches (whitespace/comma differences) ===");
console.log(
  normalized.length
    ? normalized.map((x) => `${x.name}\n  project: ${x.p}\n  lucide : ${x.d}`).join("\n")
    : "(none)",
);

const projectPrimitives = [
  ...projectSrc.matchAll(/<(circle|rect|line|polyline|polygon)\b([^>]*)\/>/g),
].map((m) => `<${m[1]}${m[2].replace(/\s+/g, " ").trim()}/>`);
console.log("\nProject non-path SVG primitives:", projectPrimitives.length);
console.log(projectPrimitives.slice(0, 10).join("\n"));

// Whole-icon check: any Lucide icon whose entire path set appears in the project.
const projectSet = new Set(projectPaths);
const whole = [];
for (const [name, ds] of lucide) {
  if (ds.length && ds.every((d) => projectSet.has(d))) whole.push({ name, ds });
}
console.log("\n=== LUCIDE ICONS WHOSE ENTIRE PATH SET APPEARS IN PROJECT FILE ===");
console.log(
  whole.length
    ? whole.map((x) => `${x.name}: ${x.ds.join(" | ")}`).join("\n")
    : "(none)",
);
