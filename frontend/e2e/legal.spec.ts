import { expect, test } from "@playwright/test";
import { CONTACT_EMAIL } from "../src/pages/legal/legalInfo";
import { expectNoSeriousA11yProblems } from "./a11y";
import { fakeApi } from "./fakeApi";

// The privacy policy and terms (F2a): real pages, because Google publishes "Continue with Google" only for apps that
// link both. The other footer topics stay "not part of the demo".

test.beforeEach(async ({ page }) => {
  await fakeApi(page);
});

test("the footer's Privacy policy opens the real policy", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "on phones the footer links sit in fold-out sections");
  await page.goto("/");
  await page.getByRole("contentinfo").getByRole("link", { name: "Privacy policy" }).click();
  await expect(page).toHaveURL(/\/info\/privacy$/);
  await expect(page.getByRole("heading", { level: 1, name: "Privacy policy" })).toBeVisible();
  // Figma: one 720px reading column on desktop.
  expect((await page.locator("article").boundingBox())?.width).toBe(720);
});

test("privacy policy: title, date, demo notice, every section, a working contact, no serious accessibility problems", async ({ page }) => {
  await page.goto("/info/privacy");
  await expect(page).toHaveTitle("Privacy policy · Vendora");
  await expect(page.getByRole("heading", { level: 1, name: "Privacy policy" })).toBeVisible();
  await expect(page.getByText(/^Last updated /)).toBeVisible();
  await expect(page.getByText("Vendora is a portfolio project", { exact: true })).toBeVisible();
  const sections = ["Who runs Vendora", "What we keep", "How we use it", "Who can see it", "Cookies", "How long we keep it", "Your rights", "Keeping it safe", "Google sign-in", "Children", "Changes"];
  await expect(page.locator("article").getByRole("heading", { level: 2 })).toHaveText(sections); // not the footer's
  await expect(page.getByRole("link", { name: CONTACT_EMAIL }).first()).toHaveAttribute("href", `mailto:${CONTACT_EMAIL}`);
  // Links to other sites open in a new tab without telling them where the visitor came from.
  const google = page.getByRole("link", { name: "Google API Services User Data Policy" });
  await expect(google).toHaveAttribute("target", "_blank");
  await expect(google).toHaveAttribute("rel", "noreferrer");
  await expectNoSeriousA11yProblems(page, "privacy policy");
});

test("terms of service: every section, and its link to the privacy policy works", async ({ page }) => {
  await page.goto("/info/terms");
  await expect(page).toHaveTitle("Terms of service · Vendora");
  const sections = ["A demo, not a real shop", "Your account", "Using Vendora fairly", "Selling on Vendora", "Vendora AI", "Availability and changes", "Responsibility", "Suspending or closing accounts", "Law", "Changes and contact"];
  await expect(page.locator("article").getByRole("heading", { level: 2 })).toHaveText(sections); // not the footer's
  await expectNoSeriousA11yProblems(page, "terms of service");
  await page.getByRole("main").getByRole("link", { name: "Privacy policy" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Privacy policy" })).toBeVisible();
});

test("the other footer topics are still honest placeholders", async ({ page }) => {
  await page.goto("/info/careers");
  await expect(page.getByRole("heading", { level: 1, name: "Careers" })).toBeVisible();
  await expect(page.getByText("isn't part of the demo")).toBeVisible();
});
