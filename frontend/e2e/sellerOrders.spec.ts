import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { fakeApi } from "./fakeApi";
import { fakeSellerOrders, NOW, orderId } from "./fakeSellerOrders";

// F6c-1: Seller Center's orders list (/seller/orders, Figma "Seller Orders — Desktop"; phones and narrow windows get a
// card per order, decided 2026-12-11). The fake list follows the API's rules (fakeSellerOrders.ts); the clock is fixed
// at Tuesday Nov 17, 3 PM in Manila, where sellers are.

test.use({ timezoneId: "Asia/Manila" });

const phone = (info: { project: { name: string } }) => info.project.name === "phone";
const main = (page: Page) => page.getByRole("main");
const tabs = (page: Page) => main(page).getByRole("navigation", { name: "Order status" });
const table = (page: Page) => main(page).getByRole("table", { name: /^Your orders/ });
const cards = (page: Page) => main(page).locator("li.relative");
/** The orders shown, as their numbers: the table's on desktops, the cards' on phones. */
async function shownNumbers(page: Page, isPhone: boolean): Promise<string[]> {
  if (!isPhone) return table(page).locator("tbody tr td:first-child").allInnerTexts();
  return cards(page).evaluateAll((items) => items.map((li) => li.querySelector("a")?.textContent ?? ""));
}

async function open(page: Page, path = "/seller/orders", options: Parameters<typeof fakeSellerOrders>[1] = {}) {
  await page.clock.setFixedTime(NOW);
  await fakeApi(page, { signedInAs: "SELLER" });
  const s = await fakeSellerOrders(page, options);
  await page.goto(path);
  return s;
}

test("the list opens on To ship, the most urgent first, with Figma's columns and the due-today warning", async ({ page }, info) => {
  const s = await open(page);
  await expect(page).toHaveTitle("Orders · Seller Center · Vendora");
  await expect(tabs(page).getByRole("link")).toHaveText(["To ship (23)", "Shipped (1)", "Delivered (1)", "All"]);
  await expect(tabs(page).getByRole("link", { name: /^To ship/ })).toHaveAttribute("aria-current", "page");
  const warning = main(page).getByText("2 orders are due to ship today by 6:00 PM · 1 is late");
  await expect(warning).toBeVisible();
  await expect(main(page).getByText("Orders not shipped 3 days after their ship-by date are cancelled automatically, and the buyer is refunded.")).toBeVisible();

  if (phone(info)) {
    await expect(table(page)).toBeHidden();
    await expect(cards(page)).toHaveCount(20);
    // The late one first, then today's (the earlier order first).
    const late = cards(page).nth(0);
    await expect(late).toContainText("#VD-21439");
    await expect(late).toContainText("Placed Nov 14, 9:12 PM");
    await expect(late).toContainText("Late");
    await expect(late).toContainText("Boom Mini Portable Speaker × 2");
    await expect(late).toContainText("₱4,998");
    await expect(late).toContainText("Lara M. · Taguig City");
    await expect(late).toContainText("Ship by Nov 16, 6 PM");
    await expect(late.getByRole("link", { name: "#VD-21439", exact: true })).toHaveAttribute("href", `/seller/orders/${orderId(3)}`);
    await expect(late.getByRole("link", { name: "Ship order #VD-21439" })).toHaveAttribute("href", `/seller/orders/${orderId(3)}#ship`);
    await expect(cards(page).nth(2)).toContainText("AuraSound Pro Wireless Headphones + 1 more");
    await expect(cards(page).nth(2)).toContainText("Ship by Today, 6 PM");
  } else {
    await expect(table(page).getByRole("columnheader")).toHaveText(["Order", "Placed", "Customer", "Items", "Total", "Ship by", "Status", "Action"]);
    const rows = table(page).locator("tbody tr");
    await expect(rows).toHaveCount(20);
    await expect(rows.nth(0).getByRole("cell")).toHaveText(["#VD-21439", "Nov 14, 9:12 PM", "Lara M.Taguig City", "Boom Mini Portable Speaker × 22 items", "₱4,998", "Nov 16, 6 PM", "Late", "Ship order #VD-21439"]);
    await expect(rows.nth(1).getByRole("cell")).toHaveText(["#VD-21447", "Nov 17, 11:05 AM", "Paolo R.Cebu City", "AuraSound Pro Wireless Headphones · Sand1 item", "₱7,499", "Today, 6 PM", "To ship", "Ship order #VD-21447"]);
    await expect(rows.nth(2).getByRole("cell")).toHaveText(["#VD-21458", "Nov 17, 2:41 PM", "Maria S.Manila", "AuraSound Pro Wireless Headphones + 1 more2 items", "₱9,998", "Today, 6 PM", "To ship", "Ship order #VD-21458"]);
    await expect(rows.nth(3).getByRole("cell").nth(5)).toHaveText("Tomorrow, 6 PM");
    await expect(table(page).getByRole("link", { name: "#VD-21458", exact: true })).toHaveAttribute("href", `/seller/orders/${orderId(1)}`);
    await expect(table(page).getByRole("link", { name: "Ship order #VD-21458" })).toHaveAttribute("href", `/seller/orders/${orderId(1)}#ship`);
    // Figma's order: the tabs, the warning, then the table.
    expect((await warning.boundingBox())!.y).toBeLessThan((await table(page).boundingBox())!.y);
  }
  await expect(main(page).getByText("Showing 1–20 of 23")).toBeVisible();
  await expectNoSeriousA11yProblems(page, "seller orders list");

  // Page 2: its own address.
  const pages = main(page).getByRole("navigation", { name: "Order pages" });
  await expect(pages.getByText("Previous")).toHaveAttribute("aria-disabled", "true");
  await pages.getByRole("link", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/seller\/orders\?page=2$/);
  await expect(main(page).getByText("Showing 21–23 of 23")).toBeVisible();
  await expect.poll(() => shownNumbers(page, phone(info))).toEqual(["#VD-21317", "#VD-21318", "#VD-21319"]);
  expect(s.requests.at(-1)?.toString()).toBe("tab=to_ship&page=2");
});

test("Shipped, Delivered and All show Details instead of Ship; tabs and search live in the address", async ({ page }, info) => {
  const s = await open(page);
  await tabs(page).getByRole("link", { name: /^Shipped/ }).click();
  await expect(page).toHaveURL(/\?tab=shipped$/);
  await expect.poll(() => shownNumbers(page, phone(info))).toEqual(["#VD-21420"]);
  const details = main(page).getByRole("link", { name: "Details of order #VD-21420" });
  if (!phone(info)) {
    await expect(details).toHaveAttribute("href", `/seller/orders/${orderId(4)}`);
    await expect(table(page).locator("tbody tr").first().getByRole("cell")).toHaveText(["#VD-21420", "Nov 16, 4:30 PM", "Andrea L.Davao City", "Boom Mini Portable Speaker · Dusty Blue1 item", "₱2,499", "—", "Shipped", "Details of order #VD-21420"]);
  } else {
    // Phones: the card itself opens the order (no Ship button once it's shipped).
    await expect(details).toHaveCount(0);
    await expect(cards(page).first()).toContainText("Shipped");
  }
  // The warning is about the whole store, whatever the tab.
  await expect(main(page).getByText("2 orders are due to ship today by 6:00 PM · 1 is late")).toBeVisible();

  await tabs(page).getByRole("link", { name: "All" }).click();
  await expect(page).toHaveURL(/\?tab=all$/);
  await expect(main(page).getByText("Showing 1–20 of 26")).toBeVisible();
  await expect.poll(async () => (await shownNumbers(page, phone(info))).slice(0, 2)).toEqual(["#VD-21458", "#VD-21447"]);

  // Search by order number, in the tab.
  const search = main(page).getByRole("searchbox", { name: "Search your orders" });
  await search.fill("#21377");
  await search.press("Enter");
  await expect(page).toHaveURL(/\?tab=all&q=%2321377$/);
  await expect.poll(() => shownNumbers(page, phone(info))).toEqual(["#VD-21377"]);
  await expect(main(page).getByRole("status").filter({ hasText: "found" })).toHaveText("1 order found");
  await expect(main(page).getByText("Cancelled", { exact: true }).filter({ visible: true })).toBeVisible();

  // Words from a product's name; nothing found says so and offers to clear the search.
  await search.fill("quietwave");
  await search.press("Enter");
  await expect.poll(() => shownNumbers(page, phone(info))).toEqual(["#VD-21398"]);
  await search.fill("teapot");
  await search.press("Enter");
  await expect(main(page).getByRole("heading", { name: "No orders match “teapot”" })).toBeVisible();
  await page.goBack();
  await expect(search).toHaveValue("quietwave");
  await page.goForward();
  await main(page).getByRole("link", { name: "Clear search" }).click();
  await expect(page).toHaveURL(/\?tab=all$/);
  expect(s.requests.map((q) => q.toString())).toContain("tab=all&q=%2321377&page=1");

  // A page past the end (an old link): say so, with the way back.
  await page.goto("/seller/orders?page=4");
  await expect(main(page).getByRole("heading", { name: "There's nothing on page 4" })).toBeVisible();
  await main(page).getByRole("link", { name: "Go to page 1" }).click();
  await expect(page).toHaveURL(/\/seller\/orders$/);
  await expect(main(page).getByText("Showing 1–20 of 23")).toBeVisible();
});

test("the top bar's search finds orders on the orders pages, and order numbers from anywhere", async ({ page }, info) => {
  test.skip(phone(info), "The top bar's search is on desktops (phones search on the page).");
  await open(page, "/seller/products");
  const top = page.getByRole("banner").getByRole("searchbox", { name: "Search orders, products" });
  await top.fill("VD-21458");
  await top.press("Enter");
  await expect(page).toHaveURL(/\/seller\/orders\?tab=all&q=VD-21458$/);
  await expect.poll(() => shownNumbers(page, false)).toEqual(["#VD-21458"]);
  await top.fill("speaker");
  await top.press("Enter");
  await expect(page).toHaveURL(/\/seller\/orders\?tab=all&q=speaker$/);
  await expect(main(page).getByText("Showing 1–5 of 5")).toBeVisible();
  await expect.poll(() => shownNumbers(page, false)).toEqual(["#VD-21458", "#VD-21420", "#VD-21439", "#VD-21398", "#VD-21377"]);
});

test("Export CSV downloads the tab and search as the API's file, and says why when it can't", async ({ page }, info) => {
  const s = await open(page, "/seller/orders?q=speaker", { csv: ["fail", "expired"] });
  const button = page.getByRole("button", { name: "Export CSV" });
  await expect(main(page).getByText("Showing 1–2 of 2")).toBeVisible(); // to ship, with a speaker
  if (phone(info)) await expect(button).toBeInViewport(); // beside the page's title on phones

  // A failure: the API's message, and Try again.
  await button.click();
  const alert = main(page).getByRole("alert").filter({ hasText: "We couldn't export your orders" });
  await expect(alert).toContainText("Something went wrong on our side. Please try again.");

  // Then an expired sign-in: refreshed, sent again, and saved under the API's name, byte for byte (the BOM for Excel).
  const download = page.waitForEvent("download");
  await alert.getByRole("button", { name: "Try again" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("vendora-orders-2026-11-17.csv");
  const bytes = await readFile((await file.path())!);
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  expect(bytes.toString("utf8").split("\n").slice(1, 3)).toEqual(["VD-21458,Maria S.,PREPARING,9998.00", "VD-21439,Lara M.,PREPARING,4998.00"]);
  await expect(alert).toHaveCount(0);
  await expect(main(page).getByRole("status").filter({ hasText: "Downloaded" })).toHaveText("Downloaded vendora-orders-2026-11-17.csv");
  expect(s.refreshes).toBe(1);
  expect(s.exports.map((q) => q.toString())).toEqual(["tab=to_ship&q=speaker", "tab=to_ship&q=speaker", "tab=to_ship&q=speaker"]);
});

test("an empty store, an empty tab and a list that didn't load", async ({ page }) => {
  // Three failures: the list is tried three times (two retries) before it says so.
  await open(page, "/seller/orders", { orders: [], list: ["fail", "fail", "fail"] });
  await expect(main(page).getByText("We couldn't load your orders")).toBeVisible();
  await main(page).getByRole("button", { name: "Try again" }).click();
  await expect(main(page).getByRole("heading", { name: "Nothing to ship" })).toBeVisible();
  await expect(main(page).getByText(/due to ship today|is late/)).toHaveCount(0); // nothing waiting: no warning
  await expect(tabs(page).getByRole("link")).toHaveText(["To ship (0)", "Shipped (0)", "Delivered (0)", "All"]);
  await main(page).getByRole("link", { name: "See all orders" }).click();
  await expect(page).toHaveURL(/\?tab=all$/);
  await expect(main(page).getByRole("heading", { name: "No orders yet" })).toBeVisible();
  await expect(main(page).getByRole("link", { name: "See all orders" })).toHaveCount(0);
  await expectNoSeriousA11yProblems(page, "no orders yet");
});
