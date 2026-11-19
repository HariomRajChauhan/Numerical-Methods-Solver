#!/usr/bin/env node
/**
 * Generate third-party notices from files that are already in the repository.
 *
 * Inputs (no network, no /tmp):
 *   licenses.allow.json                  allowlist + citation/asset metadata
 *   src/content/site.ts                  single source of truth for project data
 *   src/content/bundle-inventory.json    npm packages emitted into build chunks
 *   src/content/notices-backend.json     frozen uv.lock runtime audit
 *   node_modules/<pkg>                   installed package.json + license files
 *   public/fonts/*                       shipped font files
 *   licenses/*.txt                       verbatim upstream license texts
 *
 * Modes:
 *   --write          regenerate public/third-party-notices.{json,txt}
 *   --check          verify committed outputs and (when built) the dist bundle
 *   --sync-inventory copy dist/.vite/bundle-inventory.json into src/content
 *   --preflight      validate allowlist/backend hash without requiring dist
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const frontendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(frontendDir, "..");
const modeArg = process.argv[2] || "--write";
const VALID_MODES = new Set(["--write", "--check", "--sync-inventory", "--preflight"]);
if (!VALID_MODES.has(modeArg)) {
  console.error(`error: unknown mode ${modeArg}`);
  process.exit(2);
}

const read = (p) => fs.readFileSync(p, "utf8");
const readJson = (p) => JSON.parse(read(p));
const sha256 = (p) => crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
const fail = (message) => {
  console.error(`check:licenses FAIL: ${message}`);
  process.exit(1);
};

const allow = readJson(path.join(frontendDir, "licenses.allow.json"));
const { site } = await import(path.join(frontendDir, "src/content/site.ts"));
const inventoryPath = path.join(frontendDir, "src/content/bundle-inventory.json");
const backendPath = path.join(frontendDir, "src/content/notices-backend.json");
const lockPath = path.join(repoRoot, "backend/uv.lock");
const manifestPath = path.join(frontendDir, "dist/.vite/manifest.json");
const distInventoryPath = path.join(frontendDir, "dist/.vite/bundle-inventory.json");
const jsonOut = path.join(frontendDir, "public/third-party-notices.json");
const txtOut = path.join(frontendDir, "public/THIRD_PARTY_NOTICES.txt");

if (modeArg === "--sync-inventory") {
  if (!fs.existsSync(distInventoryPath)) fail("dist/.vite/bundle-inventory.json not found; run npm run build first");
  const built = readJson(distInventoryPath);
  const packages = [...new Set(built.chunks.flatMap((chunk) => chunk.packages))].sort();
  fs.writeFileSync(
    inventoryPath,
    `${JSON.stringify(
      {
        source: "dist/.vite/bundle-inventory.json",
        packages,
        chunkCount: built.chunks.length,
        note: "Regenerate with `node scripts/generate-notices.mjs --sync-inventory` after a build when dependencies change.",
      },
      null,
      2,
    )}\n`,
  );
  console.log(`synced ${packages.length} bundled npm packages from the build inventory`);
  process.exit(0);
}

if (!fs.existsSync(inventoryPath)) {
  fail("src/content/bundle-inventory.json missing; run `npm run notices:sync` after a build");
}
const inventory = readJson(inventoryPath);
const shipped = [...inventory.packages].sort();
const packageLock = readJson(path.join(frontendDir, "package-lock.json"));

function licenseFiles(dir) {
  return fs.readdirSync(dir).filter((name) => /^(LICENSE|LICENCE|COPYING|NOTICE)/i.test(name));
}

function firstCopyright(text) {
  const line = text.split(/\r?\n/).find((candidate) => /copyright|\(c\)|©/i.test(candidate));
  return line ? line.trim().slice(0, 240) : undefined;
}

function repositoryUrl(pkg) {
  const value = pkg.repository;
  if (typeof value === "string") return value.replace(/^git\+/, "");
  if (value && typeof value.url === "string") return value.url.replace(/^git\+/, "").replace(/^git:/, "https:");
  return pkg.homepage || `https://www.npmjs.com/package/${pkg.name}`;
}

const browserPackages = [];
for (const name of shipped) {
  if (allow.excludedProjectPackages.includes(name)) {
    fail(`${name} is in the project-exclusion list but appears in the build inventory`);
  }
  const pkgDir = path.join(frontendDir, "node_modules", name);
  if (!fs.existsSync(pkgDir)) fail(`bundled package ${name} is not installed in node_modules`);
  const pkg = readJson(path.join(pkgDir, "package.json"));
  const lockEntry = packageLock.packages[`node_modules/${name}`];
  if (!lockEntry) fail(`bundled package ${name} has no package-lock.json entry`);
  if (pkg.version !== lockEntry.version) {
    fail(`${name}: installed version ${pkg.version} differs from lockfile ${lockEntry.version}`);
  }
  const license = String(pkg.license || lockEntry.license || "").trim();
  if (!allow.allowedLicenses.includes(license)) {
    fail(`${name}@${pkg.version}: license ${JSON.stringify(license)} is not in licenses.allow.json`);
  }
  const files = licenseFiles(pkgDir);
  let licenseText = "";
  let licenseFile;
  if (files.length > 0) {
    licenseFile = `node_modules/${name}/${files[0]}`;
    licenseText = read(path.join(pkgDir, files[0]));
  } else if (!allow.knownMetadataOnlyLicenses[name]) {
    fail(`${name}@${pkg.version} has no license file and no allowlist metadata note`);
  }
  browserPackages.push({
    name,
    version: pkg.version,
    license,
    copyright: firstCopyright(licenseText) || allow.knownMetadataOnlyLicenses[name] || undefined,
    url: repositoryUrl(pkg),
    licenseFile,
    licenseText: licenseText || undefined,
  });
}

const backend = readJson(backendPath);
const actualLockHash = sha256(lockPath);
if (backend.lockfileSha256 !== actualLockHash) {
  fail(
    `backend lockfile hash mismatch: notices-backend.json records ${backend.lockfileSha256}, ` +
      `backend/uv.lock is ${actualLockHash}. Run bash backend/scripts/export-notices.sh`,
  );
}
if (backend.runtimePackageCount !== backend.packages.length) {
  fail("backend notices package count does not match the package array length");
}

const shippedFonts = [];
for (const font of allow.fonts) {
  const publicPath = path.join(frontendDir, "public", font.path);
  if (!fs.existsSync(publicPath)) fail(`font missing from public/: ${font.path}`);
  const licenseText = read(path.join(frontendDir, font.licenseTextPath));
  if (!/SIL OPEN FONT LICENSE\s+Version 1\.1/i.test(licenseText)) {
    fail(`${font.licenseTextPath} does not contain the full SIL OFL 1.1 text`);
  }
  shippedFonts.push({
    path: font.path,
    name: font.name,
    version: font.version,
    copyright: font.copyright,
    license: font.license,
    sha256: sha256(publicPath),
    sourceUrl: font.sourceUrl,
    licenseTextPath: font.licenseTextPath,
    note: font.note,
  });
}

const iconNotices = allow.iconNotices.map((icon) => ({
  name: icon.name,
  license: icon.license,
  sourceUrl: icon.sourceUrl,
  note: icon.note,
  licenseText: read(path.join(frontendDir, icon.licenseTextPath)),
}));

const payload = {
  project: {
    name: site.name,
    version: site.version,
    buildDate: site.buildDate,
    licenseMode: site.license.mode,
    statement: site.license.statement,
    owner: site.owner.name,
  },
  generatedFrom: {
    bundleInventory: "src/content/bundle-inventory.json",
    manifest: "dist/.vite/manifest.json",
    backendLockfile: "backend/uv.lock",
    licenseTexts: [...allow.fonts.map((f) => f.licenseTextPath), ...allow.iconNotices.map((i) => i.licenseTextPath)],
  },
  browserPackages,
  shippedFonts,
  dataSources: allow.dataSources,
  iconNotices,
  backend: {
    source: backend.source,
    lockfileSha256: backend.lockfileSha256,
    runtimePackageCount: backend.runtimePackageCount,
    packages: backend.packages,
  },
  notes: allow.notes,
};

function plainText(data) {
  const lines = [
    "THIRD-PARTY NOTICES",
    "===================",
    "",
    `${data.project.name} ${data.project.version} (reviewed ${data.project.buildDate})`,
    `Owner: ${data.project.owner}`,
    "",
    "1. PROJECT LICENSE",
    "------------------",
    data.project.statement,
    "",
    `2. BROWSER BUNDLE COMPONENTS (${data.browserPackages.length})`,
    "-----------------------------------------------------",
    "These packages were found in the emitted build chunks. Installed packages that are not bundled are excluded.",
    "",
  ];
  for (const pkg of data.browserPackages) {
    lines.push(`--- ${pkg.name} ${pkg.version} — ${pkg.license} ---`);
    if (pkg.copyright) lines.push(`Copyright notice: ${pkg.copyright}`);
    if (pkg.url) lines.push(`Source: ${pkg.url}`);
    if (pkg.licenseFile) lines.push(`License file: ${pkg.licenseFile}`);
    if (pkg.licenseText) lines.push("", pkg.licenseText.trim());
    lines.push("");
  }
  lines.push("3. FONTS SHIPPED WITH THE SITE", "------------------------------", "");
  for (const font of data.shippedFonts) {
    lines.push(`--- ${font.name} ${font.version} — ${font.license} ---`);
    lines.push(`Path: /${font.path}`);
    lines.push(`Copyright: ${font.copyright}`);
    lines.push(`Source: ${font.sourceUrl}`);
    lines.push(`SHA-256: ${font.sha256}`);
    lines.push(`Full license text: ${font.licenseTextPath}`);
    lines.push(`Note: ${font.note}`);
    lines.push("");
  }
  lines.push("4. DATA SOURCES", "---------------", "");
  for (const item of data.dataSources) {
    lines.push(`${item.name}: ${item.citation}`);
    lines.push(`  ${item.note}`);
    lines.push("");
  }
  lines.push("5. ICON PATH NOTICES", "--------------------", "");
  for (const icon of data.iconNotices) {
    lines.push(`--- ${icon.name} — ${icon.license} ---`);
    lines.push(`Source: ${icon.sourceUrl}`);
    lines.push(`Note: ${icon.note}`);
    lines.push("", icon.licenseText.trim(), "");
  }
  lines.push(`6. BACKEND RUNTIME COMPONENTS (${data.backend.runtimePackageCount})`, "------------------------------------------------------");
  lines.push(`Resolved from ${data.backend.source} (SHA-256 ${data.backend.lockfileSha256}). Server-side only, not in the browser bundle.`);
  lines.push("Full upstream license texts for these packages are not vendored in this repository.", "");
  for (const pkg of data.backend.packages) {
    lines.push(`${pkg.name} ${pkg.version} — ${pkg.license}${pkg.url ? ` — ${pkg.url}` : ""}`);
  }
  lines.push("", "NOTES", "-----", ...data.notes.map((note) => `- ${note}`), "");
  return lines.join("\n");
}

const jsonContent = `${JSON.stringify(payload, null, 2)}\n`;
const txtContent = plainText(payload);

if (modeArg === "--check") {
  for (const [label, file, content] of [
    ["JSON notices", jsonOut, jsonContent],
    ["plain-text notices", txtOut, txtContent],
  ]) {
    if (!fs.existsSync(file)) fail(`${label} missing: ${path.relative(repoRoot, file)}`);
    if (read(file) !== content) fail(`${label} are stale; run \`node scripts/generate-notices.mjs --write\``);
  }
  if (fs.existsSync(manifestPath)) {
    if (!fs.existsSync(distInventoryPath)) fail("dist/.vite/manifest.json exists but bundle inventory is missing");
    const distInventory = readJson(distInventoryPath);
    const actual = [...new Set(distInventory.chunks.flatMap((chunk) => chunk.packages))].sort();
    if (JSON.stringify(actual) !== JSON.stringify(shipped)) {
      fail("built bundle packages differ from src/content/bundle-inventory.json; run `npm run notices:sync` and rebuild");
    }
    const manifest = readJson(manifestPath);
    if (!Object.keys(manifest).some((key) => key.startsWith("index.html"))) {
      fail("Vite manifest has no index.html entry");
    }
    for (const font of shippedFonts) {
      const distFont = path.join(frontendDir, "dist", font.path);
      if (!fs.existsSync(distFont)) fail(`built font missing from dist: ${font.path}`);
      if (sha256(distFont) !== font.sha256) fail(`built font differs from source: ${font.path}`);
    }
    for (const file of ["third-party-notices.json", "THIRD_PARTY_NOTICES.txt"]) {
      const built = path.join(frontendDir, "dist", file);
      if (!fs.existsSync(built)) fail(`notice file missing from dist: ${file}`);
      if (sha256(built) !== sha256(file === "third-party-notices.json" ? jsonOut : txtOut)) {
        fail(`dist/${file} is stale; rebuild after regenerating notices`);
      }
    }
  } else {
    console.warn("check:licenses warning: no dist/ build found; bundle cross-check skipped");
  }
  console.log(
    `check:licenses OK — ${browserPackages.length} browser packages, ${shippedFonts.length} fonts, ` +
      `${backend.runtimePackageCount} backend packages, uv.lock hash verified`,
  );
  process.exit(0);
}

fs.mkdirSync(path.dirname(jsonOut), { recursive: true });
fs.writeFileSync(jsonOut, jsonContent);
fs.writeFileSync(txtOut, txtContent);
console.log(
  `wrote public/third-party-notices.json and public/THIRD_PARTY_NOTICES.txt ` +
    `(${browserPackages.length} browser packages, ${shippedFonts.length} fonts, ${backend.runtimePackageCount} backend packages)`,
);
