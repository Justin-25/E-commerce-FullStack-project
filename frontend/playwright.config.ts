import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests run the PRODUCTION build (vite build + vite preview), at desktop and phone sizes. The API is faked
 * inside the browser with page.route (e2e/fakeApi.ts), so these tests need no backend or database and never write to
 * one (project rule: prefer faked responses). Real-API checks are separate and run by hand.
 */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL: "http://localhost:4173", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "phone", use: { ...devices["Pixel 7"] } }
  ],
  webServer: {
    command: "npm run build && npx vite preview --port 4173 --strictPort",
    url: "http://localhost:4173",
    // Builds the UI kit page (/dev/ui) into this test build only; the real site never has it.
    env: { VITE_SHOW_UI_KIT: "true" },
    reuseExistingServer: !process.env.CI,
    timeout: 180_000
  }
});
