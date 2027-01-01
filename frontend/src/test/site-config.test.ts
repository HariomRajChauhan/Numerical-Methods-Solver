import { describe, expect, it } from "vitest";

import { site } from "../content/site";
import { SITE_NAME } from "../hooks/usePageTitle";

describe("Phase B — site content configuration", () => {
  it("is the single source of truth for the product name", () => {
    expect(SITE_NAME).toBe(site.name);
    expect(site.name).toBe("Numerical Methods Solver");
  });

  it("carries one explicit version and an ISO review date for legal pages", () => {
    expect(site.version).toBe("0.1.0");
    expect(site.buildDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(site.year).toBe(new Date().getFullYear());
  });

  it("defines exactly four distinct legal routes", () => {
    const routes = Object.values(site.links.legal);
    expect(routes).toHaveLength(4);
    expect(new Set(routes).size).toBe(4);
    for (const route of routes) expect(route).toMatch(/^\/legal\/[a-z]+$/);
  });

  it("uses only verified https identifiers for the canonical URLs", () => {
    for (const url of [site.url, site.repoUrl, site.apiUrl]) {
      expect(url.startsWith("https://")).toBe(true);
    }
  });

  it("keeps the all-rights-reserved license mode and its statement", () => {
    expect(site.license.mode).toBe("all-rights-reserved");
    expect(site.license.statement).toContain("All rights reserved");
    expect(site.license.statement).toContain(site.owner.name);
  });

  it("lists exactly the six localStorage keys that the app writes", () => {
    expect([...site.storageKeys].sort()).toEqual(
      [
        "nms.keypad.numeric.open",
        "nms.keypad.open",
        "nms-display-size",
        "nms-sidebar",
        "nms-theme",
        "nms.workspace.input-width",
      ].sort(),
    );
  });

  it("has substantive legal copy on every page without invented citations", () => {
    const allCopy = [
      ...Object.values(site.legal.licenses.intro),
      ...Object.values(site.legal).flatMap((page) =>
        "sections" in page ? page.sections.flatMap((section) => [section.heading, ...section.paragraphs]) : [],
      ),
    ].join("\n");
    expect(allCopy.length).toBeGreaterThan(2000);
    // No fabricated statute, chapter, DOI or page references were inserted.
    expect(allCopy).not.toMatch(/\b(DOI|Section \d+|Chapter \d+|page \d+|10\.\d{4,})/i);
  });

  it("reserves /docs without claiming the frontend hub exists", () => {
    expect(site.links.docs).toBe("/docs");
  });
});
