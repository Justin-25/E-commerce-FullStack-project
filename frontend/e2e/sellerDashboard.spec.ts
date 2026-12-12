import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { fakeApi } from "./fakeApi";
import { fakeSellerDashboard } from "./fakeSellerDashboard";
import { NOW, orderId } from "./fakeSellerOrders";

// F6d-1: Seller Center's dashboard (/seller, Figma "Seller Dashboard — Desktop" and "— Mobile"; decided 2026-12-12:
// one period switch kept in the address, no Recent orders on phones; "Ask your data": askData.spec.ts). The fake API
// follows the backend's rules (fakeSellerDashboard.ts); the clock is fixed at Tuesday Nov 17, 3 PM in Manila.

test.use({ timezoneId: "Asia/Manila" });

const phone = (info: { project: { name: string } }) => info.project.name === "phone";
const main = (page: Page) => page.getByRole("main");
const stats = (page: Page) => main(page).getByRole("region", { name: "Your numbers" });
const chart = (page: Page) => main(page).getByRole("region", { name: /^Sales in the last/ });
const recent = (page: Page) => main(page).getByRole("region", { name: "Recent orders" });
const tasks = (page: Page) => main(page).getByRole("region", { name: "Needs attention" });
/** The bars' day labels as drawn (the chart itself is hidden from screen readers, which get the table). */
const dayLabels = (page: Page) => chart(page).locator("[aria-hidden] > div > span:last-child").allInnerTexts();

async function open(page: Page, path = "/seller", options: Parameters<typeof fakeSellerDashboard>[1] = {}) {
  await page.clock.setFixedTime(NOW);
  await fakeApi(page, { signedInAs: "SELLER" });
  const s = await fakeSellerDashboard(page, options);
  await page.goto(path);
  return s;
}

test("the dashboard shows Figma's numbers, the week's sales, the latest orders and what needs attention", async ({ page }, info) => {
  const s = await open(page);
  await expect(page).toHaveTitle("Dashboard · Seller Center · Vendora");
  await expect(main(page).getByText("Good afternoon, SoundCraft Audio")).toBeVisible();
  await expect(main(page).getByText("Here's how your store did in the last 7 days.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Add product" }).filter({ visible: true })).toHaveAttribute("href", "/seller/products/new");
  expect(s.periods).toEqual(["7d"]);

  // Figma's four cards: the value, the change badge and the note.
  const cards = stats(page).locator(":scope > div");
  await expect(cards).toHaveCount(4);
  await expect(cards.nth(0)).toHaveText("Sales₱184,250+12.4%vs last week");
  await expect(cards.nth(1)).toHaveText("Orders96+8.1% vs last week,3 to ship today");
  await expect(cards.nth(2)).toHaveText("Store visits8,412−3.2%vs last week");
  await expect(cards.nth(3)).toHaveText("Rating4.9 out of 5+0.1 stars vs last week,12,841 ratings");

  await expect(chart(page)).toContainText("₱184,250 total · best day Monday");
  expect(await dayLabels(page)).toEqual(["Wed", "Thu", "Fri", "Sat", "Sun", "Mon", "Tue"]);
  // Screen readers get the numbers as a table.
  const rows = chart(page).getByRole("table", { name: "Sales per day" }).getByRole("row");
  await expect(rows).toHaveCount(8);
  await expect(rows.nth(6)).toHaveText("Monday, Nov 16₱33,600");
  await expect(rows.nth(7)).toHaveText("Today, Tuesday, Nov 17₱24,500");
  // The amounts above the bars: on wider screens only (Figma's phone frame leaves them out).
  const amount = chart(page).getByText("₱33.6k", { exact: true });
  if (phone(info)) await expect(amount).toBeHidden();
  else await expect(amount).toBeVisible();

  // Needs attention: the API's words, and the button that fixes each.
  const list = tasks(page).getByRole("listitem");
  await expect(list).toHaveCount(3);
  await expect(list.nth(0)).toContainText("1 order is lateShip or cancel: not shipped by Nov 19, 6:00 PM, they're cancelled automatically.");
  await expect(list.nth(0).getByRole("link", { name: "Open the late orders" })).toHaveAttribute("href", "/seller/orders");
  await expect(list.nth(1).getByRole("link", { name: "Ship now the orders due today" })).toHaveAttribute("href", "/seller/orders");
  await expect(list.nth(2).getByRole("link", { name: "Restock the items running low" })).toHaveAttribute("href", "/seller/products");

  if (phone(info)) {
    // Figma's phone frame has no Recent orders: Orders is in the ☰ menu.
    await expect(recent(page)).toBeHidden();
  } else {
    const table = recent(page).getByRole("table", { name: "The 5 latest orders" });
    await expect(table.getByRole("row")).toHaveCount(6);
    await expect(table.getByRole("row").nth(1).getByRole("cell")).toHaveText(["#VD-21458", "Maria S.Manila", "2 items", "₱9,998", "To ship"]);
    await expect(table.getByRole("row").nth(4).getByRole("cell")).toHaveText(["#VD-21439", "Lara M.Taguig City", "2 items", "₱4,998", "Late"]);
    await expect(table.getByRole("link", { name: "#VD-21420" })).toHaveAttribute("href", `/seller/orders/${orderId(4)}`);
    await expect(recent(page).getByRole("link", { name: "View all orders" })).toHaveAttribute("href", "/seller/orders?tab=all");
  }
  await expectNoSeriousA11yProblems(page, "the seller dashboard");
});

test("Last 30 days: a bar a day with weekly dates, kept in the address; back to 7 days", async ({ page }) => {
  const s = await open(page);
  await expect(chart(page)).toContainText("best day Monday");
  await page.getByRole("button", { name: "Period: Last 7 days" }).click();
  await page.getByRole("menuitemradio", { name: "Last 30 days" }).click();
  await expect(page).toHaveURL("/seller?period=30d");
  await expect(main(page).getByText("Here's how your store did in the last 30 days.")).toBeVisible();
  await expect(chart(page).getByRole("heading")).toHaveText("Sales in the last 30 days");
  await expect(chart(page)).toContainText("best day Oct 25");
  const weekly: Record<number, string> = { 1: "Oct 20", 8: "Oct 27", 15: "Nov 3", 22: "Nov 10", 29: "Nov 17" };
  expect(await dayLabels(page)).toEqual(Array.from({ length: 30 }, (_, i) => weekly[i] ?? ""));
  await expect(chart(page).getByRole("table").getByRole("row")).toHaveCount(31);
  // Nothing sold the 30 days before: no badge, a note instead.
  await expect(stats(page).locator(":scope > div").nth(0)).toHaveText("Sales₱524,500No sales the 30 days before");
  await expect(stats(page).locator(":scope > div").nth(2)).toHaveText("Store visits30,115No visits the 30 days before");

  // A reload keeps the period; Back returns to the 7 days.
  await page.reload();
  await expect(page.getByRole("button", { name: "Period: Last 30 days" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL("/seller");
  await expect(chart(page).getByRole("heading")).toHaveText("Sales in the last 7 days");
  expect(s.periods).toContain("30d");
  expect(s.periods.filter((p) => p !== "7d" && p !== "30d")).toEqual([]);
});

test("a new store: nothing sold, no ratings, no orders; it's being reviewed and needs a payout account", async ({ page }, info) => {
  await open(page, "/seller", {
    change: (d) => {
      d.store.status = "PENDING";
      d.stats = {
        sales: { centavos: 0, previousCentavos: 0, change: null },
        orders: { count: 0, previous: 0, change: null, toShipToday: 0 },
        visits: { count: 0, previous: 0, change: null },
        rating: { average: 0, count: 0, change: null }
      };
      d.chart = { days: d.chart.days.map((x) => ({ ...x, salesCentavos: 0 })), totalCentavos: 0, bestDay: null };
      d.recentOrders = [];
      d.tasks = [
        { kind: "store_review", count: 1, title: "Your store is being reviewed", detail: "Your products go live once it's approved (1–2 business days)." },
        { kind: "payout_account", count: 1, title: "Add a payout account", detail: "We need it to send you your sales." }
      ];
    }
  });
  const cards = stats(page).locator(":scope > div");
  await expect(cards.nth(0)).toHaveText("Sales₱0No sales the week before");
  await expect(cards.nth(1)).toHaveText("Orders0Nothing to ship today");
  await expect(cards.nth(3)).toHaveText("Rating—No ratings yet");
  await expect(chart(page)).toContainText("No sales in the last 7 days yet.");
  if (!phone(info)) await expect(recent(page)).toContainText("No orders yetOrders show here as soon as buyers place them.");
  const list = tasks(page).getByRole("listitem");
  await expect(list.nth(0)).toHaveText("Your store is being reviewedYour products go live once it's approved (1–2 business days).");
  await expect(list.nth(0).getByRole("link")).toHaveCount(0);
  await expect(list.nth(1).getByRole("link", { name: "View your payout account" })).toHaveAttribute("href", "/seller/store");
  await expectNoSeriousA11yProblems(page, "a new store's dashboard");
});

test("nothing to do says so", async ({ page }) => {
  await open(page, "/seller", { change: (d) => void (d.tasks = []) });
  await expect(tasks(page).getByRole("listitem")).toHaveText(["You're all caught upNothing needs your attention right now."]);
});

test("a failed load can be tried again; an expired sign-in is refreshed", async ({ page }) => {
  // TanStack Query tries twice more before giving up.
  const s = await open(page, "/seller", { answers: ["fail", "fail", "fail"] });
  await expect(main(page).getByText("We couldn't load your dashboard")).toBeVisible();
  await main(page).getByRole("button", { name: "Try again" }).click();
  await expect(main(page).getByText("Good afternoon, SoundCraft Audio")).toBeVisible();
  expect(s.periods).toHaveLength(4);

  const t = await open(page, "/seller", { answers: ["expired"] });
  await expect(stats(page)).toContainText("₱184,250");
  expect(t.refreshes).toBe(1);
});

test("it's fetched again each time it opens, so shipping an order shows at once", async ({ page }) => {
  const s = await open(page);
  await expect(stats(page)).toContainText("3 to ship today");
  // Within the app (no page load): the Needs attention button, then Back.
  await tasks(page).getByRole("link", { name: "Ship now the orders due today" }).click();
  await expect(page).toHaveURL("/seller/orders");
  await page.goBack();
  await expect(stats(page)).toContainText("3 to ship today");
  await expect.poll(() => s.periods.length).toBe(2);
});

test("on phones: two cards a row and no sideways scrolling", async ({ page }, info) => {
  test.skip(!phone(info), "Phone layout");
  await open(page);
  const cards = stats(page).locator(":scope > div");
  await expect(cards).toHaveCount(4);
  const boxes = await Promise.all([0, 1, 2].map((k) => cards.nth(k).boundingBox()));
  expect(boxes[0] && boxes[1] && Math.abs(boxes[0].y - boxes[1].y) < 1).toBe(true);
  expect(boxes[0] && boxes[2] && boxes[2].y > boxes[0].y).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // "Add product" sits beside the title on phones.
  await expect(page.getByRole("link", { name: "Add product" }).filter({ visible: true })).toBeVisible();
});

test.describe("a seller in the Americas", () => {
  test.use({ timezoneId: "America/New_York" });
  test("the chart keeps Philippine days: the same names as in Manila", async ({ page }) => {
    await open(page);
    await expect(chart(page)).toContainText("₱184,250 total · best day Monday");
    expect(await dayLabels(page)).toEqual(["Wed", "Thu", "Fri", "Sat", "Sun", "Mon", "Tue"]);
    await expect(chart(page).getByRole("table", { name: "Sales per day" }).getByRole("row").nth(7)).toHaveText("Today, Tuesday, Nov 17₱24,500");
  });
});
