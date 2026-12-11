import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { fakeApi } from "./fakeApi";
import { NOW } from "./fakeSellerOrders";
import { fakeSellerPayouts, GCASH, olderPayouts, figmaPayouts, type FakePayout } from "./fakeSellerPayouts";

// F6d-2: Seller Center's payouts (/seller/payouts, Figma "Payouts — Desktop"; decided 2026-12-12: no "released today"
// badge (the API has no such number), cards for the history on phones, statements as a menu of the last 12 months,
// "Request payout" asks in the shared Modal). The fake API follows the backend's rules (fakeSellerPayouts.ts); the clock
// is fixed at Tuesday Nov 17, 3 PM in Manila.

test.use({ timezoneId: "Asia/Manila" });

const phone = (info: { project: { name: string } }) => info.project.name === "phone";
const main = (page: Page) => page.getByRole("main");
const cards = (page: Page) => main(page).getByRole("region", { name: "Your balance" }).locator(":scope > div");
const account = (page: Page) => main(page).getByRole("region", { name: "Payout account" });
const history = (page: Page) => main(page).getByRole("region", { name: "Payout history" });
/** The history as shown: the table's rows on wide screens, the cards on phones. */
const shown = (page: Page, info: { project: { name: string } }) =>
  phone(info) ? history(page).getByRole("list", { name: "Your payouts" }).getByRole("listitem") : history(page).getByRole("table", { name: /^Your payouts/ }).getByRole("row");
const requestButton = (page: Page) => page.getByRole("button", { name: "Request payout" }).filter({ visible: true });

async function open(page: Page, path = "/seller/payouts", options: Parameters<typeof fakeSellerPayouts>[1] = {}) {
  await page.clock.setFixedTime(NOW);
  await fakeApi(page, { signedInAs: "SELLER" });
  const s = await fakeSellerPayouts(page, options);
  await page.goto(path);
  return s;
}

test("the payouts page shows Figma's balance, the account, how payouts work and the history", async ({ page }, info) => {
  const s = await open(page);
  await expect(page).toHaveTitle("Payouts · Seller Center · Vendora");
  await expect(page.getByRole("heading", { level: 1, name: "Payouts" })).toBeVisible();
  if (phone(info)) await expect(requestButton(page)).toBeInViewport(); // beside the page's title on phones
  await expect(requestButton(page)).not.toHaveAttribute("aria-disabled");

  // Figma's three cards ("Available now" without the "released today" badge: the API has no such number).
  await expect(cards(page)).toHaveCount(3);
  await expect(cards(page).nth(0)).toHaveText("Available now₱48,920Ready to pay out");
  await expect(cards(page).nth(1)).toHaveText("Waiting₱31,44014 ordersreleased 7 days after delivery");
  await expect(cards(page).nth(2)).toHaveText("Paid out in November₱194,560+12%vs October");

  await expect(account(page)).toContainText("GCash •••• 0142Verified Nov 3, 2026 · automatic payouts every MondayVerified");
  await expect(account(page).getByRole("link", { name: "Change payout account" })).toHaveAttribute("href", "/seller/store");
  await expect(main(page).getByRole("region", { name: "How payouts work" }).getByRole("listitem")).toHaveText([
    "•Vendora keeps a 5% fee per order (0% in your first 30 days).",
    "•Money is released 7 days after the buyer receives the order.",
    "•Paid every Monday at 9:00 AM from ₱100 (next: Nov 23), or request a payout any time."
  ]);

  // Figma's history: newest first, the transfer's reference under each paid payout.
  if (phone(info)) {
    await expect(shown(page, info)).toHaveCount(3);
    await expect(shown(page, info).nth(0)).toHaveText("PO-2026-1110-7HTMNov 10, 2026 · 18 ordersPaidTransfer ref GCASH 9012 3456 7890Gross sales₱106,200Fees−₱5,310Amount₱100,890");
  } else {
    await expect(shown(page, info)).toHaveCount(4);
    await expect(shown(page, info).nth(0).getByRole("columnheader")).toHaveText(["Date", "Reference", "Orders", "Gross sales", "Fees", "Amount", "Status"]);
    await expect(shown(page, info).nth(1).getByRole("cell")).toHaveText(["Nov 10, 2026", "PO-2026-1110-7HTMTransfer ref GCASH 9012 3456 7890", "18", "₱106,200", "−₱5,310", "₱100,890", "Paid"]);
    await expect(shown(page, info).nth(3).getByRole("cell")).toHaveText(["Oct 27, 2026", "PO-2026-1027-B2NWTransfer ref GCASH 9011 8823 0915", "19", "₱112,000", "−₱5,600", "₱106,400", "Paid"]);
  }
  await expect(history(page).getByText("Showing 1–3 of 3")).toBeVisible();
  await expect(history(page).getByRole("navigation", { name: "Payout history pages" })).toHaveCount(0);
  expect(s.pages).toEqual([1]);
  await expectNoSeriousA11yProblems(page, "the payouts page");
});

test("Request payout asks first, then says where the money went; the page updates without loading again", async ({ page }, info) => {
  const s = await open(page, "/seller/payouts", { requests: ["fail"] });
  await requestButton(page).click();
  const dialog = page.getByRole("dialog", { name: "Request a payout of ₱48,920?" });
  await expect(dialog).toContainText("We'll send everything available now to GCash •••• 0142. It usually arrives within 1–2 business days.");
  await expectNoSeriousA11yProblems(page, "the Request payout Modal");

  // "Not now" sends nothing.
  await dialog.getByRole("button", { name: "Not now" }).click();
  await expect(dialog).toHaveCount(0);
  expect(s.requested).toBe(0);

  // A failure says why in the Modal, which stays open to try again.
  await requestButton(page).click();
  await dialog.getByRole("button", { name: "Request payout" }).click();
  await expect(dialog.getByRole("alert")).toHaveText(/We couldn't request the payout.*Something went wrong on our side/);
  await dialog.getByRole("button", { name: "Request payout" }).click();

  const done = page.getByRole("dialog", { name: "₱48,920 is on its way" });
  await expect(done).toContainText("Payout PO-2026-1117-K4Q2 is going to GCash •••• 0142. We've emailed you the details, and its status updates here once it's paid.");
  await done.getByRole("button", { name: "OK" }).click();
  await expect(done).toHaveCount(0);
  // Focus goes back to the button (still focusable while it's off), which now says why it's off.
  await expect(requestButton(page)).toBeFocused();
  await expect(requestButton(page)).toHaveAttribute("aria-disabled", "true");
  await expect(requestButton(page)).toHaveAccessibleDescription("A payout is already on its way. You can request the next one once it's paid.");
  await expect(cards(page).nth(0)).toHaveText("Available now₱0A payout is already on its way. You can request the next one once it's paid.");

  // The new payout is first: on its way, from the API's answer (page 1 wasn't fetched again).
  const first = shown(page, info).nth(phone(info) ? 0 : 1);
  if (phone(info)) await expect(first).toContainText("PO-2026-1117-K4Q2Nov 17, 2026 · 9 ordersProcessingOn its way to GCash •••• 0142");
  else await expect(first.getByRole("cell")).toHaveText(["Nov 17, 2026", "PO-2026-1117-K4Q2On its way to GCash •••• 0142", "9", "₱51,500", "−₱2,580", "₱48,920", "Processing"]);
  expect(s.requested).toBe(2);
  expect(s.pages).toEqual([1]);

  // Off means off, from the keyboard too.
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(s.requested).toBe(2);
});

test("a payout that can't start (another tab got there first): the API's reason, then the page as it is now", async ({ page }, info) => {
  const s = await open(page, "/seller/payouts", { meanwhile: true });
  await requestButton(page).click();
  await page.getByRole("dialog").getByRole("button", { name: "Request payout" }).click();
  const refused = page.getByRole("dialog", { name: "We couldn't start the payout" });
  await expect(refused).toContainText("A payout is already on its way. You can request the next one once it's paid.");
  await refused.getByRole("button", { name: "OK" }).click();
  // Fetched again: the other tab's payout is on its way, and Request payout is off.
  await expect(shown(page, info).nth(phone(info) ? 0 : 1)).toContainText("PO-2026-1117-X7RQ");
  await expect(requestButton(page)).toHaveAttribute("aria-disabled", "true");
  await expect(cards(page).nth(0)).toContainText("₱0");
  expect(s.pages).toEqual([1, 1]);
  expect(s.requested).toBe(1);
});

test("Request payout is off, with the reason under Available now, until a payout can be made", async ({ page }) => {
  const s = await open(page, "/seller/payouts", { account: null });
  const why = "Add a payout account first.";
  await expect(cards(page).nth(0)).toHaveText(`Available now₱48,920${why}`);
  await expect(requestButton(page)).toHaveAttribute("aria-disabled", "true");
  await expect(requestButton(page)).toHaveAccessibleDescription(why);
  await expect(account(page)).toContainText("No payout account yetAdd your GCash or bank account to get paid.");
  await expect(account(page).getByRole("link", { name: "Add account" })).toHaveAttribute("href", "/seller/store");
  await requestButton(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expectNoSeriousA11yProblems(page, "payouts without an account");

  // A bank account being checked.
  s.account = { ...GCASH, method: "BANK", bankName: "BDO Unibank", last4: "7890", verified: false, verifiedAt: null };
  await page.reload();
  await expect(account(page)).toContainText("BDO Unibank •••• 7890We're checking this account. Payouts start once it's verified.Being checked");
  await expect(requestButton(page)).toHaveAccessibleDescription("Your payout account is being checked. Payouts start once it's verified.");

  // Verified, but under ₱100 (and nothing at all).
  s.account = GCASH;
  s.available = 5_000;
  await page.reload();
  await expect(cards(page).nth(0)).toHaveText("Available now₱50Payouts start from ₱100 available.");
  s.available = 0;
  await page.reload();
  await expect(cards(page).nth(0)).toHaveText("Available now₱0Nothing to pay out yet");
  await expect(requestButton(page)).toHaveAttribute("aria-disabled", "true");
  expect(s.requested).toBe(0);
});

test("Download statements: the last 12 months; the API's file, and why when it can't", async ({ page }) => {
  const s = await open(page, "/seller/payouts", { statements: ["fail", "expired"] });
  const button = history(page).getByRole("button", { name: "Download statements" });
  await button.click();
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem")).toHaveCount(12);
  await expect(menu.getByRole("menuitem").first()).toHaveText("November 2026 (so far)");
  await expect(menu.getByRole("menuitem").last()).toHaveText("December 2025");
  await expectNoSeriousA11yProblems(page, "the statements menu");

  // A failure: the API's message, and Try again.
  await menu.getByRole("menuitem", { name: "October 2026" }).click();
  const alert = history(page).getByRole("alert").filter({ hasText: "We couldn't download your October 2026 statement" });
  await expect(alert).toContainText("Something went wrong on our side. Please try again.");

  // Then an expired sign-in: refreshed, sent again, and saved under the API's name, byte for byte (the BOM for Excel).
  const download = page.waitForEvent("download");
  await alert.getByRole("button", { name: "Try again" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("vendora-statement-2026-10.csv");
  const bytes = await readFile((await file.path())!);
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  expect(bytes.toString("utf8").split("\n")[1]).toBe("2026-10-05 14:02,Sale,VD-21301,AuraSound Pro × 1,4999,2026-10-15 09:00,,");
  await expect(alert).toHaveCount(0);
  await expect(history(page).getByRole("status")).toHaveText("Downloaded vendora-statement-2026-10.csv");
  expect(s.refreshes).toBe(1);
  expect(s.months).toEqual(["2026-10", "2026-10", "2026-10"]);

  // This month, from the keyboard.
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(menu.getByRole("menuitem").first()).toBeFocused();
  const second = page.waitForEvent("download");
  await page.keyboard.press("Enter");
  expect((await second).suggestedFilename()).toBe("vendora-statement-2026-11.csv");
  await expect(history(page).getByRole("status")).toHaveText("Downloaded vendora-statement-2026-11.csv");
});

test("the history's pages: Previous and Next kept in the address, and a page past the end", async ({ page }, info) => {
  const s = await open(page, "/seller/payouts", { payouts: [...figmaPayouts(), ...olderPayouts(22)] });
  const pages = history(page).getByRole("navigation", { name: "Payout history pages" });
  await expect(history(page).getByText("Showing 1–20 of 25")).toBeVisible();
  await expect(pages.getByText("Previous")).toHaveAttribute("aria-disabled", "true");
  await pages.getByRole("link", { name: "Next" }).click();
  await expect(page).toHaveURL("/seller/payouts?page=2");
  await expect(history(page).getByText("Showing 21–25 of 25")).toBeVisible();
  await expect(shown(page, info)).toHaveCount(phone(info) ? 5 : 6);
  await expect(shown(page, info).last()).toContainText("PO-OLD-0022");
  await expect(pages.getByText("Next")).toHaveAttribute("aria-disabled", "true");
  // The balance is the same on every page.
  await expect(cards(page).nth(0)).toContainText("₱48,920");
  await page.goBack();
  await expect(page).toHaveURL("/seller/payouts");
  await expect(history(page).getByText("Showing 1–20 of 25")).toBeVisible();
  expect(s.pages).toContain(2);

  await page.goto("/seller/payouts?page=9");
  await expect(history(page).getByRole("heading", { name: "There's nothing on page 9" })).toBeVisible();
  await history(page).getByRole("link", { name: "Go to page 1" }).click();
  await expect(page).toHaveURL("/seller/payouts");
  await expect(history(page).getByText("Showing 1–20 of 25")).toBeVisible();
});

test("a failed payout says why and that the money is back; a new store has no payouts yet", async ({ page }, info) => {
  const failed: FakePayout = { ...figmaPayouts()[0]!, reference: "PO-2026-1110-F41L", status: "FAILED", paidAt: null, transferReference: null, failureReason: "GCash rejected the transfer: the number isn't registered." };
  await open(page, "/seller/payouts", { payouts: [failed] });
  const row = shown(page, info).nth(phone(info) ? 0 : 1);
  await expect(row).toContainText("GCash rejected the transfer: the number isn't registered. The money is back in your balance.");
  await expect(row).toContainText("Failed");

  await page.unrouteAll({ behavior: "ignoreErrors" });
  await open(page, "/seller/payouts", { payouts: [], available: 0, waiting: { centavos: 0, orders: 0 }, previousMonthCentavos: 0 });
  await expect(cards(page).nth(1)).toHaveText("Waiting₱0No orders waiting");
  await expect(cards(page).nth(2)).toHaveText("Paid out in November₱0Nothing paid out in October");
  await expect(history(page).getByRole("heading", { name: "No payouts yet" })).toBeVisible();
  await expect(history(page)).toContainText("Money from delivered orders is paid out every Monday from ₱100, or when you request it.");
  await expectNoSeriousA11yProblems(page, "a new store's payouts");
});

test("a page that didn't load, and an expired sign-in", async ({ page }) => {
  // Three failures: the page is tried three times (two retries) before it says so.
  const s = await open(page, "/seller/payouts", { answers: ["fail", "fail", "fail"] });
  await expect(main(page).getByText("We couldn't load your payouts")).toBeVisible();
  await expect(requestButton(page)).toHaveAttribute("aria-disabled", "true");
  await main(page).getByRole("button", { name: "Try again" }).click();
  await expect(cards(page).nth(0)).toContainText("₱48,920");
  expect(s.pages).toEqual([1, 1, 1, 1]);

  await page.unrouteAll({ behavior: "ignoreErrors" });
  const again = await open(page, "/seller/payouts", { answers: ["expired"] });
  await expect(cards(page).nth(0)).toContainText("₱48,920");
  expect(again.refreshes).toBe(1);
  expect(again.pages).toEqual([1, 1]);
});
