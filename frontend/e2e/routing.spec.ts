import { expect, test } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { fakeApi } from "./fakeApi";

test.describe("routes and guards (F1a)", () => {
  test("signed out: an account page sends you to sign in, then remembers where you were going", async ({ page }) => {
    await fakeApi(page);
    await page.goto("/orders?tab=to-ship");
    await expect(page).toHaveURL(/\/sign-in\?next=%2Forders%3Ftab%3Dto-ship$/);
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  });

  test("a shopper reaches their account pages but not Seller Center or admin", async ({ page }) => {
    await fakeApi(page, { signedInAs: "CUSTOMER" });
    await page.goto("/orders");
    await expect(page.getByRole("heading", { name: "Your orders" })).toBeVisible();
    await page.goto("/seller/products");
    await expect(page).toHaveURL(/\/$/);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/$/);
    // …but may start a store (two-step verification first).
    await page.goto("/seller/onboarding");
    await expect(page).toHaveTitle("Open your store · Vendora");
    await expect(page.getByRole("heading", { level: 1, name: "Turn on two-step verification first" })).toBeVisible();
  });

  test("sellers reach Seller Center, admins the admin pages", async ({ page }) => {
    await fakeApi(page, { signedInAs: "SELLER" });
    // The fake API has no orders: Seller Center's title, then "This order isn't in your store".
    await page.goto("/seller/orders/0193b2c4-0000-7000-8000-00000000abcd");
    await expect(page.getByRole("heading", { level: 1, name: "Order", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "This order isn't in your store" })).toBeVisible();
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await fakeApi(page, { signedInAs: "ADMIN" });
    await page.goto("/admin/moderation");
    await expect(page.getByRole("heading", { name: "Product moderation" })).toBeVisible();
  });

  test("the links the API sends in emails and AI answers all open a page", async ({ page }) => {
    await fakeApi(page, { signedInAs: "ADMIN" });
    for (const [path, heading] of [
      ["/products/0193b2c4-0000-7000-8000-000000000123", "We couldn't find that product"], // the fake API has no such product
      ["/orders/VD-21458", "We couldn't find this order"], // the fake API has no orders
      ["/reset-password", "Create a new password"],
      ["/checkout/payment", "We couldn't find this order"], // the link without its order
      ["/admin/approvals/0193b2c4-0000-7000-8000-000000000777", "Seller approvals"], // the fake API has no applications
      ["/admin/money/refunds", "Payouts & refunds"]
    ]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: heading, exact: true }), path).toBeVisible();
    }
  });

  test("an unknown address shows Page not found", async ({ page }) => {
    await fakeApi(page);
    await page.goto("/no/such/page");
    await expect(page.getByRole("heading", { level: 1, name: "We couldn't find that page" })).toBeVisible();
    await expect(page).toHaveTitle("Page not found · Vendora");
  });

  test("no serious accessibility problems on a page still to come (axe)", async ({ page }) => {
    await fakeApi(page, { signedInAs: "ADMIN" });
    await page.goto("/admin/moderation");
    await expect(page.getByRole("heading", { level: 1, name: "Product moderation" })).toBeVisible();
    await expectNoSeriousA11yProblems(page, "Admin placeholder");
  });
});
