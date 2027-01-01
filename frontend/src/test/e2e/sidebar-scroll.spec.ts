/// <reference types="node" />
import { test, expect, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import * as fs from "node:fs";
import * as path from "node:path";

/**
 * Regression tests for the Step 1 sidebar scroll bug.
 *
 * The catalogue is served from a same-origin Playwright fixture so these tests
 * never depend on a running backend. Every chapter is expanded before measuring
 * so the navigation tree is taller than the viewport at all tested sizes.
 */

const CHAPTERS = [
  { id: "ch1_nonlinear", title: "Non-linear Equations" },
  { id: "ch2_linear", title: "Linear Equations" },
  { id: "ch3_interpolation", title: "Interpolation" },
  { id: "ch4_diff_integration", title: "Differentiation & Integration" },
  { id: "ch5_ode", title: "Ordinary Differential Equations" },
  { id: "ch6_pde", title: "Partial Differential Equations" },
] as const;

const METHODS_PER_CHAPTER = 10;

function methodName(chapterIndex: number, methodIndex: number): string {
  return `C${chapterIndex + 1} Method ${String(methodIndex + 1).padStart(2, "0")}`;
}

const CATALOGUE = {
  chapters: CHAPTERS.map((chapter, index) => ({
    id: chapter.id,
    number: index + 1,
    title: chapter.title,
    description: `${chapter.title} syllabus methods.`,
    method_count: METHODS_PER_CHAPTER,
    available_count: METHODS_PER_CHAPTER,
  })),
  methods: CHAPTERS.flatMap((chapter, chapterIndex) =>
    Array.from({ length: METHODS_PER_CHAPTER }, (_, methodIndex) => ({
      id: `${chapter.id}_method_${methodIndex + 1}`,
      chapter: chapter.id,
      variables: ["x"],
      name: methodName(chapterIndex, methodIndex),
      status: "available",
      summary: `Fixture method ${methodIndex + 1} for ${chapter.title}.`,
      theory: "",
      pseudocode: "",
      formulas: [],
      input_schema: [],
      examples: [],
      chapter_title: chapter.title,
      chapter_number: chapterIndex + 1,
    })),
  ),
};

const LAST_METHOD_INDEX = METHODS_PER_CHAPTER - 1;
const LAST_METHOD_ID = `${CHAPTERS[CHAPTERS.length - 1].id}_method_${LAST_METHOD_INDEX + 1}`;
const LAST_METHOD = methodName(CHAPTERS.length - 1, LAST_METHOD_INDEX);
const CHAPTER_5_LAST_METHOD = methodName(4, METHODS_PER_CHAPTER - 1);

async function installCatalogueFixture(page: Page): Promise<void> {
  await page.route("**/api/health", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ status: "ok", service: "nms-test", version: "test" }),
    });
  });
  await page.route("**/api/methods", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(CATALOGUE),
    });
  });
  await page.route("**/api/methods/*", async (route) => {
    const id = decodeURIComponent(new URL(route.request().url()).pathname.split("/").pop() ?? "");
    const method = CATALOGUE.methods.find((candidate) => candidate.id === id);
    await route.fulfill({
      status: method ? 200 : 404,
      contentType: "application/json",
      body: JSON.stringify(method ?? { detail: "Method not found." }),
    });
  });
}

async function gotoApp(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.locator('[data-testid="sidebar-nav"]:visible').first()).toBeVisible();
}

async function expandEveryChapter(nav: Locator): Promise<void> {
  const details = nav.locator("details");
  const count = await details.count();
  for (let index = 0; index < count; index += 1) {
    const item = details.nth(index);
    const isOpen = await item.evaluate((element) => (element as HTMLDetailsElement).open);
    if (!isOpen) {
      await item.locator("summary").click();
    }
  }
  await expect(nav.getByText(LAST_METHOD, { exact: true })).toHaveCount(1);
}

interface NavMetrics {
  overflowY: string;
  scrollbarWidth: string;
  scrollHeight: number;
  clientHeight: number;
  scrollTop: number;
  className: string;
}

async function measureNav(nav: Locator): Promise<NavMetrics> {
  return nav.evaluate((element) => {
    const style = window.getComputedStyle(element);
    return {
      overflowY: style.overflowY,
      scrollbarWidth: style.scrollbarWidth,
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
      scrollTop: element.scrollTop,
      className: element.className,
    };
  });
}

async function expectItemInsideNav(nav: Locator, item: Locator): Promise<void> {
  const navBox = await nav.boundingBox();
  const itemBox = await item.boundingBox();
  expect(navBox, "navigation viewport should be rendered").not.toBeNull();
  expect(itemBox, "scroll target should be rendered").not.toBeNull();
  if (!navBox || !itemBox) return;

  const tolerance = 1;
  expect(itemBox.y).toBeGreaterThanOrEqual(navBox.y - tolerance);
  expect(itemBox.y + itemBox.height).toBeLessThanOrEqual(
    navBox.y + navBox.height + tolerance,
  );
}

/**
 * Move the pointer over the nav and wheel until it visibly scrolls. Chromium
 * occasionally drops the first synthetic wheel event while layout is settling,
 * so retry a few times before failing.
 */
async function wheelNavUntilScrolled(
  page: Page,
  nav: Locator,
  deltaY: number,
): Promise<void> {
  const box = await nav.boundingBox();
  expect(box, "navigation viewport should be rendered").not.toBeNull();
  if (!box) return;

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    await page.mouse.wheel(0, deltaY);
    await page.waitForTimeout(150);
    if ((await nav.evaluate((element) => element.scrollTop)) > 0) return;
  }
}

async function setTheme(page: Page, theme: "light" | "dark"): Promise<void> {
  await page.evaluate((mode) => {
    localStorage.setItem("nms-theme", JSON.stringify({ state: { mode }, version: 0 }));
    document.documentElement.setAttribute("data-theme", mode);
    document.documentElement.classList.toggle("dark", mode === "dark");
    document.documentElement.style.colorScheme = mode;
  }, theme);
}

const DESKTOP_VIEWPORTS = [
  { width: 1366, height: 768, name: "1366x768" },
  { width: 1366, height: 600, name: "1366x600" },
  { width: 1024, height: 600, name: "1024x600" },
];

for (const viewport of DESKTOP_VIEWPORTS) {
  test(`desktop sidebar navigation scrolls at ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await installCatalogueFixture(page);
    await gotoApp(page);

    const nav = page.locator('[data-testid="sidebar-nav"]:visible').first();
    await expandEveryChapter(nav);

    const initial = await measureNav(nav);
    expect(initial.overflowY).toBe("auto");
    expect(initial.scrollHeight).toBeGreaterThan(initial.clientHeight);
    expect(initial.clientHeight).toBeGreaterThan(0);
    expect(initial.className).toContain("scroll-slim");
    expect(initial.scrollbarWidth).toBe("thin");

    await page.evaluate(() => window.scrollTo(0, 0));
    await nav.evaluate((element) => {
      element.scrollTop = 0;
    });
    const pageScrollBeforeWheel = await page.evaluate(() => window.scrollY);

    // Trackpad-style small deltas move the nav, not the page.
    await wheelNavUntilScrolled(page, nav, 60);
    const afterSmallWheel = await measureNav(nav);
    expect(afterSmallWheel.scrollTop).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(pageScrollBeforeWheel);

    // Conventional mouse wheel (larger delta) also moves the nav.
    await nav.evaluate((element) => {
      element.scrollTop = 0;
    });
    await wheelNavUntilScrolled(page, nav, 500);

    const afterWheel = await measureNav(nav);
    expect(afterWheel.scrollTop).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(pageScrollBeforeWheel);

    // Chapter 5 is present in the same scrollable tree.
    await expect(nav.getByText(CHAPTER_5_LAST_METHOD, { exact: true })).toHaveCount(1);

    // Scroll to the very end; the final method must be fully inside the nav.
    await nav.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    await expectItemInsideNav(nav, nav.getByText(LAST_METHOD, { exact: true }));

    // Wheel past the end must not chain to the page.
    const pageScrollBeforeOverscroll = await page.evaluate(() => window.scrollY);
    await nav.hover();
    await page.mouse.wheel(0, 1_200);
    await page.waitForTimeout(150);
    expect(await page.evaluate(() => window.scrollY)).toBe(pageScrollBeforeOverscroll);
    expect(await nav.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);

    // PageDown scrolls the nav, End reveals the last method, page stays put.
    await nav.evaluate((element) => {
      element.scrollTop = 0;
    });
    await nav.locator("a").first().focus();
    const pageScrollBeforeKeyboard = await page.evaluate(() => window.scrollY);

    await page.keyboard.press("PageDown");
    await page.waitForTimeout(100);
    expect(await nav.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);

    await page.keyboard.press("End");
    await page.waitForTimeout(100);
    const focusedText = await page.evaluate(() => document.activeElement?.textContent ?? "");
    expect(focusedText).toContain(LAST_METHOD);
    await expectItemInsideNav(nav, nav.getByText(LAST_METHOD, { exact: true }));
    expect(await page.evaluate(() => window.scrollY)).toBe(pageScrollBeforeKeyboard);

    // Tab from the last control of the header enters the nav without jumping the page.
    await page.evaluate(() => window.scrollTo(0, 0));
    await nav.evaluate((element) => {
      element.scrollTop = 0;
    });
    const pageScrollBeforeTab = await page.evaluate(() => window.scrollY);
    await page.locator("header").getByRole("link", { name: "About" }).focus();
    await page.keyboard.press("Tab");
    await page.waitForTimeout(100);

    const focusMovedIntoNav = await page.evaluate(
      () => document.activeElement?.closest('[data-testid="sidebar-nav"]') !== null,
    );
    expect(focusMovedIntoNav).toBe(true);
    expect(await page.evaluate(() => window.scrollY)).toBe(pageScrollBeforeTab);

    if (viewport.name === "1366x600") {
      // Scope axe to the navigation tree: unrelated header/home contrast issues
      // are tracked separately so this regression test fails only on Step 1 UI.
      const axeResults = await new AxeBuilder({ page })
        .include('[data-testid="sidebar-nav"]')
        .withTags(["wcag2a", "wcag2aa"])
        .analyze();
      expect(axeResults.violations).toEqual([]);
    }
  });
}

test("active route is revealed in the nav exactly once", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 600 });
  await installCatalogueFixture(page);
  await page.goto(`/methods/${LAST_METHOD_ID}`);
  await expect(page.locator('[data-testid="sidebar-nav"]:visible').first()).toBeVisible();

  const nav = page.locator('[data-testid="sidebar-nav"]:visible').first();
  // The method also appears in "Recent"; assert on the chapter tree entry.
  const activeLink = nav.locator('details a[aria-current="page"]').first();
  await expect(activeLink).toHaveText(LAST_METHOD);
  await page.waitForTimeout(300);

  expect(await nav.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await expectItemInsideNav(nav, activeLink);

  // One-shot: once the user moves the nav, catalogue re-renders must not
  // yank the scroll position back to the active route.
  await nav.evaluate((element) => {
    element.scrollTop = 0;
  });
  await page.waitForTimeout(300);
  expect(await nav.evaluate((element) => element.scrollTop)).toBe(0);
});

test("mobile drawer navigation scrolls with wheel and touch, page stays locked", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installCatalogueFixture(page);
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Toggle navigation menu" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Toggle navigation menu" }).click();
  const drawer = page.locator("#mobile-navigation");
  await expect(drawer).toBeVisible();

  const nav = drawer.getByTestId("sidebar-nav");
  await expandEveryChapter(nav);

  const initial = await measureNav(nav);
  expect(initial.overflowY).toBe("auto");
  expect(initial.scrollHeight).toBeGreaterThan(initial.clientHeight);
  expect(initial.className).toContain("scroll-slim");

  expect(
    await page.evaluate(() => document.body.style.overflow),
  ).toBe("hidden");
  const pageScrollBefore = await page.evaluate(() => window.scrollY);

  // Wheel scrolling inside the drawer.
  await nav.evaluate((element) => {
    element.scrollTop = 0;
  });
  await wheelNavUntilScrolled(page, nav, 500);
  const afterWheel = await nav.evaluate((element) => element.scrollTop);
  expect(afterWheel).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(pageScrollBefore);

  // Touch scrolling inside the drawer (manual CDP touch events).
  await nav.evaluate((element) => {
    element.scrollTop = 0;
  });
  const navBox = await nav.boundingBox();
  expect(navBox).not.toBeNull();
  if (navBox) {
    const client = await page.context().newCDPSession(page);
    const x = navBox.x + navBox.width / 2;
    const startY = navBox.y + navBox.height * 0.8;
    const endY = navBox.y + navBox.height * 0.2;
    const steps = 8;

    await client.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y: startY, id: 1 }],
    });
    for (let step = 1; step <= steps; step += 1) {
      const y = startY + ((endY - startY) * step) / steps;
      await client.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y, id: 1 }],
      });
      await page.waitForTimeout(16);
    }
    await client.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await page.waitForTimeout(250);
  }

  expect(await nav.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);

  const chapter5LastMethod = nav
    .getByText(CHAPTER_5_LAST_METHOD, { exact: true })
    .first();
  await chapter5LastMethod.scrollIntoViewIfNeeded();
  await expectItemInsideNav(nav, chapter5LastMethod);

  expect(await page.evaluate(() => window.scrollY)).toBe(pageScrollBefore);
  await expect(drawer).toBeVisible();
});

test.describe("Step 1 evidence screenshots", () => {
  const outputDir = path.join(process.cwd(), "docs/screenshots/step-1");

  for (const theme of ["light", "dark"] as const) {
    test(`captures desktop and palette evidence (${theme})`, async ({ page }) => {
      fs.mkdirSync(outputDir, { recursive: true });
      await page.setViewportSize({ width: 1366, height: 768 });
      await installCatalogueFixture(page);
      await page.goto("/");
      await setTheme(page, theme);
      await page.reload();
      await expect(page.locator('[data-testid="sidebar-nav"]:visible').first()).toBeVisible();

      const nav = page.locator('[data-testid="sidebar-nav"]:visible').first();
      await expandEveryChapter(nav);
      await nav.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
      });
      await page.waitForTimeout(100);

      await page.screenshot({
        path: path.join(outputDir, `desktop-sidebar-bottom-${theme}.png`),
      });

      await page.locator("#method-search").fill("Method");
      await expect(page.getByRole("listbox", { name: "Search results" })).toBeVisible();
      await page.screenshot({
        path: path.join(outputDir, `palette-${theme}.png`),
      });
    });

    test(`captures mobile drawer evidence (${theme})`, async ({ page }) => {
      fs.mkdirSync(outputDir, { recursive: true });
      await page.setViewportSize({ width: 390, height: 844 });
      await installCatalogueFixture(page);
      await page.goto("/");
      await setTheme(page, theme);
      await page.reload();

      await page.getByRole("button", { name: "Toggle navigation menu" }).click();
      const drawer = page.locator("#mobile-navigation");
      await expect(drawer).toBeVisible();

      const nav = drawer.getByTestId("sidebar-nav");
      await expandEveryChapter(nav);
      await nav.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
      });
      await page.waitForTimeout(100);

      await page.screenshot({
        path: path.join(outputDir, `mobile-drawer-bottom-${theme}.png`),
      });
    });
  }
});
