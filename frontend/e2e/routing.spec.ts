import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { fakeApi } from "./fakeApi";

test.describe("routes and guards (F1a)", () => {
  test("signed out: an account page sends you to sign in, then remembers where you were going", async ({ page }) => {
    await fakeApi(page);
    await page.goto("/orders?tab=to-ship");
    await expect(page).toHaveURL(/\/sign-in\?next=%2Forders%3Ftab%3Dto-ship$/);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  });

  test("a shopper reaches their account pages but not Seller Center or admin", async ({ page }) => {
    await fakeApi(page, { signedInAs: "CUSTOMER" });
    await page.goto("/orders");
    await expect(page.getByRole("heading", { name: "Your orders" })).toBeVisible();
    await page.goto("/seller/products");
    await expect(page).toHaveURL(/\/$/);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/$/);
    // …but may start a store.
    await page.goto("/seller/onboarding");
    await expect(page.getByRole("heading", { name: "Open your store" })).toBeVisible();
  });

  test("sellers reach Seller Center, admins the admin pages", async ({ page }) => {
    await fakeApi(page, { signedInAs: "SELLER" });
    await page.goto("/seller/orders/0193b2c4-0000-7000-8000-00000000abcd");
    await expect(page.getByRole("heading", { name: "Order" })).toBeVisible();
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await fakeApi(page, { signedInAs: "ADMIN" });
    await page.goto("/admin/moderation");
    await expect(page.getByRole("heading", { name: "Product moderation" })).toBeVisible();
  });

  test("the links the API sends in emails and AI answers all open a page", async ({ page }) => {
    await fakeApi(page, { signedInAs: "ADMIN" });
    for (const [path, heading] of [
      ["/products/0193b2c4-0000-7000-8000-000000000123", "Product"],
      ["/orders/VD-21458", "Order"],
      ["/reset-password", "Reset password"],
      ["/checkout/payment", "Payment"],
      ["/admin/approvals/0193b2c4-0000-7000-8000-000000000777", "Application"],
      ["/admin/money/refunds", "Refunds"]
    ]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: heading, exact: true }), path).toBeVisible();
    }
  });

  test("an unknown address shows Page not found", async ({ page }) => {
    await fakeApi(page);
    await page.goto("/no/such/page");
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  });

  test("no serious accessibility problems (axe)", async ({ page }) => {
    await fakeApi(page);
    await page.goto("/search");
    await expect(page.getByRole("heading", { name: "Search" })).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
