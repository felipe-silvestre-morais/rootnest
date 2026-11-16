import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("visitors learn why Entrello exists and can start exploring", async ({ page }) => {
  await page.goto("/about");
  await expect(page).toHaveTitle("About us | Entrello");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/about$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("We’re here for the time you spend together.");
  const content = page.getByRole("main");
  await expect(content.getByRole("heading", { name: "Our mission", exact: true })).toBeVisible();
  await expect(content.getByText(/To offer, encourage and make it easy for parents to teach their children about life/)).toBeVisible();
  await expect(content.getByRole("heading", { name: "Our vision", exact: true })).toBeVisible();
  await expect(content.getByRole("heading", { name: /teaching and raising children is the parents’ calling/ })).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
  await content.getByRole("link", { name: "Our mission and vision" }).click();
  await expect(page).toHaveURL(/#mission$/);
  await content.getByRole("link", { name: "Explore the lessons" }).last().click();
  await expect(page).toHaveURL(/\/explore$/);
});

test("about page fits a phone and is linked from the footer and welcome menu", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("navigation", { name: "Footer navigation" }).getByRole("link", { name: "About us" }).click();
  await expect(page).toHaveURL(/\/about$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.goto("/");
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "About us", exact: true }).click();
  await expect(page).toHaveURL(/\/about$/);
});
