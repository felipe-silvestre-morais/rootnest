import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 2,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL: "http://127.0.0.1:3000", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" } }
  ],
  webServer: {
    command: "npm run start",
    // The AI pilot runs offline with the deterministic fake provider; no paid calls in tests.
    env: { PORT: "3000", HOSTNAME: "127.0.0.1", AI_PILOT_ENABLED: "true", AI_PROVIDER: "fake" },
    // Wait for the actual frontend route before starting browser interactions.
    // Liveness can succeed before the standalone server has initialised page assets.
    url: "http://127.0.0.1:3000/explore",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000
  }
});
