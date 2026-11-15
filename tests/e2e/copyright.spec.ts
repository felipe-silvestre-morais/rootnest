import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("the copyright page explains ownership, allowed use and what is not allowed", async ({ page }) => {
  await page.goto("/copyright");
  await expect(page).toHaveTitle("Copyright and use | Rootnest");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/copyright$/);
  const content = page.getByRole("main");
  for (const heading of ["1. What belongs to Rootnest", "2. What parents own", "3. How you may use Rootnest lessons", "4. What is not allowed"])
    await expect(content.getByRole("heading", { name: heading, exact: true })).toBeVisible();
  await expect(content.getByText(/All rights reserved/)).toBeVisible();
  await expect(content.getByText(/Article 4\(3\) of EU Directive 2019\/790/)).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
  await content.getByRole("link", { name: "Sharing your lessons" }).click();
  await expect(page).toHaveURL(/\/contribution-terms$/);
  await expect(page.getByRole("main")).toContainText("You keep the copyright");
});

test("the copyright page is linked from the footer and fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("navigation", { name: "Footer navigation" }).getByRole("link", { name: "Copyright" }).click();
  await expect(page).toHaveURL(/\/copyright$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
