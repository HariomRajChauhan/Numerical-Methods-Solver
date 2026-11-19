import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import type { NoticesPayload } from "../content/notices";

// Vitest executes with the frontend package directory as its working directory.
const frontendDir = process.cwd();
const repoRoot = path.resolve(frontendDir, "..");
const read = (relative: string) => readFileSync(path.join(frontendDir, relative), "utf8");
const notices = JSON.parse(read("public/third-party-notices.json")) as NoticesPayload;
const inventory = JSON.parse(read("src/content/bundle-inventory.json")) as { packages: string[] };

describe("Phase B — generated third-party notices", () => {
  it("describes the project from the single site config", () => {
    expect(notices.project.name).toBe("Numerical Methods Solver");
    expect(notices.project.licenseMode).toBe("all-rights-reserved");
    expect(notices.project.statement).toContain("All rights reserved");
    expect(notices.project.buildDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("lists exactly the packages present in the built bundle inventory", () => {
    const listed = notices.browserPackages.map((pkg) => pkg.name).sort();
    expect(listed).toEqual([...inventory.packages].sort());
    expect(listed).toHaveLength(17);
  });

  it("excludes installed-but-unshipped packages and the project itself", () => {
    const names = notices.browserPackages.map((pkg) => pkg.name);
    expect(names).not.toContain("nms-frontend");
    expect(names).not.toContain("axe-core");
    expect(names).not.toContain("@axe-core/playwright");
    expect(names).not.toContain("stack-trace");
  });

  it("attaches a license identifier and either text or an allowlist note to every browser package", () => {
    for (const pkg of notices.browserPackages) {
      expect(pkg.license).toBeTruthy();
      expect(pkg.version).toMatch(/^\d+\.\d+\.\d+/);
      const hasLicenseText = typeof pkg.licenseText === "string" && pkg.licenseText.length > 0;
      const hasMetadataNote = typeof pkg.copyright === "string" && pkg.copyright.includes("package.json");
      expect(hasLicenseText || hasMetadataNote).toBe(true);
      if (pkg.licenseFile) expect(pkg.copyright).toBeTruthy();
    }
  });

  it("records every shipped font with a real checksum and an upstream URL", () => {
    expect(notices.shippedFonts).toHaveLength(5);
    for (const font of notices.shippedFonts) {
      expect(font.sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(font.sourceUrl.startsWith("https://")).toBe(true);
      expect(existsSync(path.join(frontendDir, "public", font.path))).toBe(true);
      expect(existsSync(path.join(frontendDir, font.licenseTextPath))).toBe(true);
      const actual = createHash("sha256").update(readFileSync(path.join(frontendDir, "public", font.path))).digest("hex");
      expect(font.sha256).toBe(actual);
    }
    expect(notices.shippedFonts.filter((font) => font.name.startsWith("Source Serif 4"))).toHaveLength(3);
  });

  it("carries the verified Okabe–Ito citation and the Lucide/Feather notices", () => {
    expect(notices.dataSources).toEqual([
      expect.objectContaining({ citation: "https://jfly.uni-koeln.de/color/" }),
    ]);
    expect(notices.dataSources[0].note).toContain("are project substitutions, not canonical palette colours");
    expect(notices.iconNotices).toHaveLength(1);
    expect(notices.iconNotices[0].license).toContain("ISC");
    expect(notices.iconNotices[0].licenseText).toContain("Feather");
    expect(notices.iconNotices[0].licenseText).toContain("ISC License");
  });

  it("embeds a backend lockfile hash that matches backend/uv.lock exactly", () => {
    expect(notices.backend.source).toBe("backend/uv.lock");
    expect(notices.backend.runtimePackageCount).toBe(33);
    expect(notices.backend.packages).toHaveLength(33);
    const actual = createHash("sha256").update(readFileSync(path.join(repoRoot, "backend/uv.lock"))).digest("hex");
    expect(notices.backend.lockfileSha256).toBe(actual);
    expect(notices.backend.packages.map((pkg) => pkg.name)).toContain("fastapi");
    expect(notices.backend.packages.map((pkg) => pkg.name)).not.toContain("pytest");
  });

  it("ships a matching plain-text notice file at the public path", () => {
    const text = read("public/THIRD_PARTY_NOTICES.txt");
    expect(text).toContain("THIRD-PARTY NOTICES");
    expect(text).toContain(`2. BROWSER BUNDLE COMPONENTS (${notices.browserPackages.length})`);
    expect(text).toContain(`6. BACKEND RUNTIME COMPONENTS (${notices.backend.runtimePackageCount})`);
    expect(text).toContain("No permission is granted");
  });
});
