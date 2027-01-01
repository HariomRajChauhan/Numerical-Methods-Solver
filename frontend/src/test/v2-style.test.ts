import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const SRC = join(process.cwd(), "src");

const COMPONENTS = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".tsx") && !file.startsWith("test"))
  .map((file) => ({ file, text: readFileSync(join(SRC, file), "utf8") }));

function matches(pattern: RegExp, allowed: string[] = []): string[] {
  return COMPONENTS.filter(({ file }) => !allowed.includes(file)).flatMap(({ file, text }) =>
    [...text.matchAll(pattern)].map((match) => `${file}: ${match[0]}`),
  );
}

describe("V2 Style & Design Tokens", () => {
  it("has correct design token definitions", () => {
    const tokens = readFileSync(join(SRC, "design/tokens.css"), "utf8");
    for (const name of ["--color-canvas", "--color-surface", "--color-text", "--color-accent"]) {
      expect(tokens).toContain(`${name}:`);
    }
  });

  it("reads the components", () => {
    expect(COMPONENTS.length).toBeGreaterThan(40);
  });

  it("keeps colour values in the token file", () => {
    // The downloaded graph is always black on white, whatever the theme.
    expect(matches(/#[0-9a-f]{6}\b/gi, ["components/PlotPanel.tsx"])).toEqual([]);
    expect(
      matches(
        /\b(?:text|bg|border|ring|from|to|via)-(?:slate|gray|zinc|red|orange|amber|yellow|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|pink|rose)-\d{2,3}\b/g,
      ),
    ).toEqual([]);
  });

  it("uses the named text sizes", () => {
    expect(matches(/text-\[[\d.]+(?:px|rem)\]/g)).toEqual([]);
  });
});
