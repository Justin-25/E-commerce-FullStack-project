import { expect, test, type Page, type Route } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { json } from "./fakeApi";
import { dashboardData, err, fakeAdmin } from "./fakeAdmin";

// F7a: Admin's dashboard (/admin, Figma "Admin Dashboard — Desktop") and the menu by admin role. The fake API answers
// like the backend (fakeAdmin.ts); the clock is fixed at Tuesday Nov 17, 3 PM in Manila.

test.use({ timezoneId: "Asia/Manila" });

const phone = (info: { project: { name: string } }) => info.project.name === "phone";
const main = (page: Page) => page.getByRole("main");
const region = (page: Page, name: string) => main(page).getByRole("region", { name, exact: true });

test("the dashboard shows Figma's numbers, orders per day, what waits and the two queues", async ({ page }, info) => {
  await fakeAdmin(page);
  await page.goto("/admin");
  await expect(page).toHaveTitle("Marketplace overview · Admin · Vendora");
  await expect(page.getByRole("heading", { level: 1, name: "Marketplace overview" })).toBeVisible();
  await expect(page.getByText("November 1–17", { exact: true })).toBeVisible();

  await expect(region(page, "This month").locator(":scope > div")).toHaveText([
    "Sales this month (GMV)₱12.4M+9.8%vs Oct 1–17",
    "Orders8,214+6.1%vs Oct 1–17",
    "Seller applications123 asked to changeoldest waiting 2 days",
    "Refunds needing a person24 retryingPayMongo refused 3 days"
  ]);

  const chart = region(page, "Orders per day");
  await expect(chart).toContainText("November 4–17 · today highlighted");
  await expect(chart.getByRole("table", { name: "Orders per day, the last 14 days" }).getByRole("row")).toHaveCount(15);
  await expect(chart.getByRole("row", { name: "Today, Tuesday, Nov 17 641 orders" })).toBeAttached();

  await expect(region(page, "Waiting for a person").getByRole("listitem")).toHaveText([
    "12 seller applicationsThe oldest has waited 2 daysReview the seller applications",
    "3 payout accounts to checkChanged by approved sellers; payouts wait until verifiedCheck the payout accounts",
    "2 refunds need a personPayMongo refused them for 3 daysOpen the refunds",
    "41 payouts in progress₱1,284,600 on its way to sellersView the payouts"
  ]);

  const applications = region(page, "Seller applications");
  if (phone(info)) {
    await expect(applications.getByRole("listitem")).toHaveCount(4);
    await expect(applications.getByRole("listitem").first()).toHaveText("LSLumen Home StudioHome & Kitchen · 2 days agoReview Lumen Home Studio");
  } else {
    await expect(applications.getByRole("row")).toHaveCount(5);
    await expect(applications.getByRole("row").nth(1).getByRole("cell")).toHaveText(["LSLumen Home StudioRegistered business", "Home & Kitchen", "2 days ago", "Review Lumen Home Studio"]);
  }
  await expect(applications.getByRole("link", { name: "Review Lumen Home Studio" })).toHaveAttribute("href", "/admin/approvals/0193b2c4-0000-7000-a000-000000000001");

  const flagged = region(page, "Flagged listings");
  await expect(flagged.getByText("23 open")).toBeVisible();
  await expect(flagged.getByRole("listitem")).toHaveText([
    "Smart Watch Ultra 49mmGadgetHub Manila · buyer report: counterfeitReview Smart Watch Ultra 49mm",
    "Rose Veil EDP 100mlScent & Co. · Vendora AI: misleadingReview Rose Veil EDP 100ml",
    "Whitening Serum 50mlGlowup Manila · buyer report: missing permitReview Whitening Serum 50ml"
  ]);
  await expect(flagged.getByRole("link").first()).toHaveAttribute("href", "/admin/moderation/0193b2c4-0000-7000-a000-000000000801");
  // An AI flag opens with its own queue beside it.
  await expect(flagged.getByRole("link").nth(1)).toHaveAttribute("href", "/admin/moderation/0193b2c4-0000-7000-a000-000000000802?tab=ai");
  await expectNoSeriousA11yProblems(page, "the admin dashboard");
});

test("each admin sees the menu, and the buttons, their roles open", async ({ page }, info) => {
  await fakeAdmin(page, { roles: ["FINANCE"] });
  await page.goto("/admin");
  await expect(region(page, "Waiting for a person").getByRole("link")).toHaveText(["Open the refunds", "View the payouts"]);
  await expect(region(page, "Waiting for a person").getByRole("listitem")).toHaveCount(4); // still told what waits
  await expect(region(page, "Seller applications").getByRole("link")).toHaveCount(0);
  await expect(region(page, "Flagged listings").getByRole("link")).toHaveCount(0);
  if (phone(info)) await page.getByRole("button", { name: "Menu" }).click();
  const nav = page.getByRole("navigation", { name: "Admin" });
  await expect(nav.getByRole("link")).toHaveText(["Dashboard", "Payouts & refunds", "Audit log"]);
  await expect(page.getByRole("link", { name: "Your account: Ops Admin Finance" })).toBeVisible();
});

test("an address that needs another role says which one", async ({ page }) => {
  const s = await fakeAdmin(page, { roles: ["FINANCE", "MODERATION"] });
  await s.on("GET", /^\/(applications|payout-accounts)/, { role: "SUPPORT" }, () => undefined);
  await page.goto("/admin/approvals");
  await expect(main(page).getByRole("heading", { level: 2, name: "This page needs the Support role" })).toBeVisible();
  await expect(main(page).getByRole("button", { name: "Try again" })).toHaveCount(0);
  await expectNoSeriousA11yProblems(page, "a page without the role");
  await main(page).getByRole("link", { name: "Back to the dashboard" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Marketplace overview" })).toBeVisible();
});

test("an admin without two-step verification is told to turn it on, and the page loads when they come back", async ({ page }) => {
  // Made an admin while signed in: sign-in's two-step set-up never ran, so the API refuses every admin page.
  const s = await fakeAdmin(page);
  let twoStepOn = false;
  const refuse = (r: Route) =>
    twoStepOn ? r.fallback() : json(r, 403, err("FORBIDDEN", "Turn on two-step verification to use the admin pages.", { details: { reason: "two_factor_required" } }));
  await s.on("GET", /^\/dashboard$/, {}, refuse);
  await s.on("GET", /^\/users$/, {}, refuse);
  await page.goto("/admin");
  await expect(region(page, "Turn on two-step verification first").getByRole("heading", { level: 2 })).toBeVisible();
  await expect(main(page).getByText(/^Admin pages open only with a code from your authenticator app/)).toBeVisible();
  await expect(main(page).getByRole("button", { name: "Try again" })).toHaveCount(0);
  const setUp = main(page).getByRole("link", { name: "Set up two-step verification" });
  await expect(setUp).toHaveAttribute("href", "/account/security/two-step?next=%2Fadmin");
  await expectNoSeriousA11yProblems(page, "an admin page without two-step verification");

  // Every admin page says the same, and the set-up comes back to that page.
  await page.goto("/admin/users?q=maria");
  await expect(main(page).getByRole("link", { name: "Set up two-step verification" })).toHaveAttribute("href", "/account/security/two-step?next=%2Fadmin%2Fusers%3Fq%3Dmaria");

  // Set up, then back: the page asks again and loads.
  await page.goto("/admin");
  await setUp.click();
  await expect(page).toHaveURL("/account/security/two-step?next=%2Fadmin");
  // Wait for the set-up page itself: its code loads on first visit, and until then the dashboard stays on screen.
  await expect(page.getByRole("heading", { level: 1, name: "Set up two-step verification" })).toBeVisible();
  twoStepOn = true;
  await page.goBack();
  await expect(region(page, "This month").locator(":scope > div")).toHaveCount(4);
  await expect(main(page).getByRole("heading", { name: "Turn on two-step verification first" })).toHaveCount(0);
});

test("an account that isn't an admin any more is told so, not to check its connection", async ({ page }) => {
  const s = await fakeAdmin(page);
  await s.on("GET", /^\/dashboard$/, {}, (r) => json(r, 403, err("FORBIDDEN", "This page is for Vendora admins.", { details: { reason: "not_an_admin" } })));
  await page.goto("/admin");
  await expect(main(page).getByRole("heading", { level: 2, name: "This page is for Vendora admins" })).toBeVisible();
  await expect(main(page).getByRole("button", { name: "Try again" })).toHaveCount(0);
  await expect(main(page).getByRole("link", { name: "Back to shopping" })).toHaveAttribute("href", "/");
});

test("a quiet marketplace: nothing waits, nothing to compare with", async ({ page }) => {
  const data = dashboardData();
  await fakeAdmin(page, {
    dashboard: {
      ...data,
      sales: { gmvCentavos: 0, previousCentavos: 0, change: null },
      orders: { count: 0, previous: 0, change: null },
      waiting: { applications: 0, oldestApplicationAt: null, changesRequested: 0, payoutAccountsToCheck: 0, flaggedListings: 0, refundsNeedingAPerson: 0, refundsRetrying: 0, payoutsInProgress: 0, payoutsInProgressCentavos: 0 },
      ordersPerDay: data.ordersPerDay.map((d) => ({ ...d, orders: 0 })),
      queues: { applications: [], flaggedListings: [] }
    }
  });
  await page.goto("/admin");
  await expect(region(page, "This month").locator(":scope > div").first()).toHaveText("Sales this month (GMV)₱0No sales on Oct 1–17");
  await expect(region(page, "Waiting for a person")).toContainText("Nothing is waiting");
  await expect(region(page, "Seller applications")).toContainText("No one is waiting");
  await expect(region(page, "Flagged listings")).toContainText("No open reports");
});

test("a failed load can be tried again", async ({ page }) => {
  const s = await fakeAdmin(page);
  s.fail["GET /admin/dashboard"] = [500, 500, 500];
  await page.goto("/admin");
  await expect(main(page).getByText("We couldn't load the dashboard")).toBeVisible({ timeout: 15_000 });
  await main(page).getByRole("button", { name: "Try again" }).click();
  await expect(region(page, "Waiting for a person")).toContainText("12 seller applications");
});

test("on phones: no sideways scrolling, and no note spills out of its card", async ({ page }, info) => {
  test.skip(!phone(info), "phones only");
  await fakeAdmin(page);
  await page.goto("/admin");
  await expect(region(page, "Flagged listings")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  for (const card of await region(page, "This month").locator(":scope > div").all()) {
    expect(await card.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  }
});
