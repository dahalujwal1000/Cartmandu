import { defineConfig, devices } from "@playwright/test";

/**
 * The buy flow runs against a stack that is already up (`make e2e` locally, the e2e job in CI):
 * the web app on E2E_BASE_URL, proxying /api to the API, with the demo catalogue seeded.
 */
export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0, // a flaky release gate hides real bugs; fix the test instead
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:5173",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "phone", use: { ...devices["Pixel 7"] } }],
});
