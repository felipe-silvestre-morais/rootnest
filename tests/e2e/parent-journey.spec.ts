import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { lessonPath } from "../../src/features/catalogue/filters";
import { publishCatalogueFixtures } from "./catalogue-fixtures";

// Each worker publishes its own uniquely named lessons and searches for that tag, so parallel runs never collide.
const tag = randomUUID().slice(0, 8);
const titles = { shapes: `Shape hunt ${tag}`, fractions: `Fractions with strips ${tag}`, climates: `World climates ${tag}` };
let fixtures: Awaited<ReturnType<typeof publishCatalogueFixtures>>;
const path = (title: string) => { const lesson = fixtures.lessons.find(item => item.title === title)!; return lessonPath(lesson.title, lesson.lessonId); };
test.beforeAll(async () => {
  fixtures = await publishCatalogueFixtures([
    { title: titles.shapes, subject: "maths", ageMin: 3, ageMax: 5, minutes: 10, activityType: "hands-on", description: "Find circles and squares at home.", answers: ["Plates and clocks are circles."], tags: ["shapes", "circles"] },
    { title: titles.fractions, subject: "maths", ageMin: 10, ageMax: 13, minutes: 25, activityType: "explain-practise", difficulty: "challenging" },
    { title: titles.climates, subject: "geography", ageMin: 9, ageMax: 12, minutes: 45, activityType: "puzzle" }
  ]);
});
test.afterAll(async () => { await fixtures?.cleanup(); });

const menu = (page: Page, label: string) => page.locator("summary", { hasText: label }).click();
test("parents find published lessons at both ends of the age range and recover from no matches", async ({ page }) => {
  await page.goto(`/explore?q=${tag}`);
  await expect(page.getByRole("link", { name: new RegExp(titles.shapes) })).toBeVisible();
  await menu(page, "All ages");
  await page.getByRole("link", { name: "Age 3", exact: true }).click();
  await expect(page.getByRole("link", { name: "Remove Age 3" })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`q=${tag}&age=3`));
  await expect(page.getByRole("link", { name: new RegExp(titles.shapes) })).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(titles.fractions) })).toHaveCount(0);
  await menu(page, "3 years");
  await page.getByRole("link", { name: "Age 13", exact: true }).click();
  await page.getByRole("link", { name: new RegExp(titles.fractions) }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(titles.fractions);
  await expect(page.locator(".detail-meta").getByText("Ages 10–13", { exact: true })).toBeVisible();
  await page.goto(`/explore?q=${tag}&age=3&subject=science`);
  await expect(page.getByRole("heading", { name: "No lessons match just yet" })).toBeVisible();
  await page.getByRole("link", { name: /Every subject/ }).click();
  await expect(page.getByRole("link", { name: new RegExp(titles.shapes) })).toBeVisible();
});

test("age, subject, time, type and search choices sit in one compact bar and combine", async ({ page }) => {
  await page.goto("/explore");
  await expect(page.getByRole("combobox")).toHaveCount(0);
  await menu(page, "All ages");
  for (let age = 3; age <= 13; age++) await expect(page.getByRole("link", { name: `Age ${age}`, exact: true })).toBeVisible();
  await menu(page, "All subjects");
  for (const subject of ["All subjects", "Maths", "Geography", "Science", "History", "Art", "Bible", "Music"]) await expect(page.getByRole("link", { name: subject, exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByLabel("Search", { exact: true }).fill(tag);
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(new RegExp(`q=${tag}`));
  await expect(page.getByText("3 lessons", { exact: true })).toBeVisible();
  await menu(page, "All subjects");
  await page.getByRole("link", { name: "Maths", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`q=${tag}&subject=maths`));
  await menu(page, "More filters");
  await expect(page.getByRole("group", { name: "Topics in Maths" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("link", { name: new RegExp(titles.climates) })).toHaveCount(0);
  await page.getByRole("link", { name: "Remove Maths" }).click();
  await expect(page).not.toHaveURL(/subject=/);
  await menu(page, "More filters");
  await page.getByRole("group", { name: "Time" }).getByRole("link", { name: "Over 30 min" }).click();
  await expect(page.getByRole("link", { name: new RegExp(titles.climates) })).toBeVisible();
  await expect(page.getByText("1 lesson", { exact: true })).toBeVisible();
  await menu(page, "More filters");
  await page.getByRole("group", { name: "Type" }).getByRole("link", { name: "Quick quiz" }).click();
  await expect(page.getByRole("heading", { name: "No lessons match just yet" })).toBeVisible();
  await page.getByRole("link", { name: "Clear all choices" }).click();
  await expect(page).toHaveURL(/\/explore#lessons$/);
});

test("a lesson page shows previews, guidance, hidden answers, printing help and a working download", async ({ page, context }) => {
  await page.goto(`/explore?q=${tag}&age=4`);
  await page.getByRole("link", { name: new RegExp(titles.shapes) }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(titles.shapes);
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText("Maths");
  await expect(page.getByRole("img", { name: /Page 1: A lesson page/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "How to teach it" })).toBeVisible();
  // Sharing copies the lesson's public address.
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate(() => Object.defineProperty(navigator, "share", { value: undefined, configurable: true }));
  await page.getByRole("button", { name: "Share this lesson" }).click();
  await expect(page.getByRole("button", { name: "Link copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
  await expect(page.getByRole("heading", { name: "Answers and discussion notes" })).toBeVisible();
  await expect(page.getByText("Plates and clocks are circles.")).toBeVisible();
  await expect(page.getByText("Open the PDF and print on A4")).toBeHidden();
  await page.getByText("Printing tips").click();
  await expect(page.getByText(/Open the PDF and print on A4/)).toBeVisible();
  await expect(page.locator(".lesson-counts")).toContainText("Printed");
  // The page opens full size; zoom and close work from the keyboard and buttons.
  await page.getByRole("button", { name: /full size/ }).first().click();
  const viewer = page.getByRole("dialog");
  await expect(viewer.getByRole("img")).toBeVisible();
  await expect.poll(() => viewer.getByRole("img").evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(1000);
  await viewer.getByRole("button", { name: "Zoom in" }).click();
  await expect(viewer.getByText("125%")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(viewer).toBeHidden();
  await page.locator(".lesson-tags a").first().click();
  await expect(page).toHaveURL(/explore\?tag=/);
  await expect(page.locator(".active-tag")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "You might also like" })).toBeVisible();
  await expect(page.locator(".lesson-more .lesson-card").first()).toBeVisible();
  await expect(page.getByText(/Checked by a Rootnest editor on/)).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download PDF" }).click();
  expect((await download).suggestedFilename()).toMatch(/^shape-hunt-.*-rootnest\.pdf$/);
  await expect(page.getByRole("status").filter({ hasText: "Download PDF downloaded" })).toBeVisible();
  const canonical = path(titles.shapes);
  await page.goto(canonical.replace("shape-hunt", "an-older-title"));
  await expect(page).toHaveURL(new RegExp(`${canonical}$`));
});

test("navigation protects the personal library and reaches the future plan state", async ({ page, isMobile }) => {
  await page.goto("/explore");
  if (isMobile) await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "My Library" }).click();
  await expect(page).toHaveURL(/sign-in/);
  await expect(page.getByRole("heading", { name: "Welcome back, explorer." })).toBeVisible();
  if (isMobile) await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "My Plan" }).click();
  await expect(page.getByRole("heading", { name: "My Plan", level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "Explore lessons" }).click();
  await expect(page).toHaveURL(/\/explore$/);
});

test("core screens have no automated WCAG A/AA violations or horizontal overflow", async ({ page }, testInfo) => {
  for (const target of ["/explore", `/explore?q=${tag}&subject=maths`, "/library", "/plan", path(titles.shapes), "/help", "/design-system"]) {
    await page.goto(target);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(results.violations, `${target} accessibility`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${target} overflow`).toBe(true);
  }
  await page.goto(`/explore?q=${tag}`);
  await expect(page.getByRole("link", { name: new RegExp(titles.shapes) })).toBeVisible();
  await expect(page.locator(".lesson-thumb img").first()).toHaveJSProperty("complete", true);
  await page.screenshot({ path: `artifacts/spec-11/explore-${testInfo.project.name}.png`, fullPage: true });
  await page.goto(path(titles.shapes));
  await expect(page.getByRole("img", { name: /Page 1: A lesson page/ })).toBeVisible();
  await page.screenshot({ path: `artifacts/spec-11/lesson-${testInfo.project.name}.png`, fullPage: true });
});

test("health is minimal and missing lessons have a helpful recovery route", async ({ page, request }) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
  await page.goto("/lessons/not-a-real-lesson");
  await expect(page.getByRole("heading", { name: "Let's find your next lesson" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to Explore" })).toBeVisible();
});

test("keyboard users can skip navigation and dismiss the mobile menu", async ({ page, isMobile }) => {
  await page.goto("/explore");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
  if (isMobile) {
    const menu = page.getByRole("button", { name: "Open menu" });
    await menu.click();
    await expect(page.getByRole("button", { name: "Close menu" })).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(menu).toHaveAttribute("aria-expanded", "false");
    await expect(menu).toBeFocused();
  }
});
