import { test, expect } from "@playwright/test";

test("visitors understand Rootnest and can start exploring", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Their next big discovery starts with you.");
  await expect(page.getByRole("heading", { name: "A little guidance. A world of possibility." })).toBeVisible();
  const content = page.getByRole("main");
  await expect(content.getByText("Illustrative parent perspectives, not collected customer reviews.")).toBeVisible();
  const question = content.locator("summary").filter({ hasText: "Do I need teaching experience?" });
  await question.click();
  await expect(content.getByText(/No. Each lesson includes guidance/)).toBeVisible();
  await page.getByRole("link", { name: "Find your first lesson", exact: true }).click();
  await expect(page).toHaveURL(/\/explore$/);
  await expect(page.getByRole("heading", { name: "Lessons you can lead, moments they’ll remember." })).toBeVisible();
});

test("welcome page fits a phone and its navigation works", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "For teachers", exact: true }).click();
  await expect(page).toHaveURL(/#for-teachers$/);
  await expect(page.getByRole("button", { name: "Open menu" })).toHaveAttribute("aria-expanded", "false");
});
