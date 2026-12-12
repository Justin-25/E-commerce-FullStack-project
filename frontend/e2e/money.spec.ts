import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { confirmItsMe } from "./fakeAdmin";
import { fakeMoney, figmaPayouts, payout, payoutId, refundId, UNRECORDED_ID } from "./fakeMoney";

// F7b: Payouts & refunds (/admin/money/…, Figma "Admin Payouts — Desktop", "Mark Payout Paid Modal", "Admin Refunds —
// Desktop" and "Mark Refunded Modal"), Finance only. The fake API follows the backend's rules (fakeMoney.ts); the clock
// is fixed at Tuesday Nov 17, 3 PM in Manila.

test.use({ timezoneId: "Asia/Manila" });

type Info = { project: { name: string } };
const phone = (info: Info) => info.project.name === "phone";
const main = (page: Page) => page.getByRole("main");
const PAYOUTS = "/admin/money/payouts";
const REFUNDS = "/admin/money/refunds";
/** The payouts or refunds as shown: table rows on wide screens, cards on phones. */
const rows = (page: Page, info: Info) => (phone(info) ? main(page).getByRole("list", { name: /payouts|refunds/i }).last().getByRole("listitem") : main(page).getByRole("table").locator("tbody tr"));
const row = (page: Page, info: Info, text: string) => rows(page, info).filter({ hasText: text });
const ok = (page: Page, name: string) => page.getByRole("dialog", { name }).getByRole("button", { name: "OK" }).click();

test("payouts to transfer: the three cards, the tabs and each payout as in Figma", async ({ page }, info) => {
  const s = await fakeMoney(page);
  await page.goto("/admin/money");
  await expect(page).toHaveURL(new RegExp(`${PAYOUTS}$`));
  await expect(page).toHaveTitle("Payouts & refunds · Admin · Vendora");
  await expect(page.getByText("Finance", { exact: true }).filter({ visible: true }).first()).toBeVisible();
  const numbers = main(page).getByRole("region", { name: "Payouts in numbers" });
  await expect(numbers).toContainText("To transfer₱422,9404 payoutsoldest made Nov 16, 9:00 AM");
  await expect(numbers).toContainText("Paid this week₱0+6.4%vs the same days last week");
  await expect(numbers).toContainText("Failed this month1Their money is back with the sellers");
  await expect(main(page).getByRole("navigation", { name: "Payouts and refunds" }).getByRole("link")).toHaveText(["Payouts", "Refunds (2 need a person)"]);
  await expect(main(page).getByRole("navigation", { name: "Payouts by status" }).getByRole("link")).toHaveText(["In progress (4)", "Failed (1)", "Paid (1)"]);
  await expect(rows(page, info)).toHaveCount(4);
  const sound = row(page, info, "SoundCraft Audio");
  await expect(sound).toContainText("PO-2026-1116-K4Q2");
  await expect(sound).toContainText("Nov 16, 9:00 AM");
  await expect(sound).toContainText("GCash •••• 4567");
  await expect(sound).toContainText("₱121,980");
  await expect(row(page, info, "Glow Lab")).toContainText("Bank •••• 2291");
  if (!phone(info)) {
    await expect(page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Payouts & refunds" })).toHaveAttribute("aria-current", "page");
  }
  await expectNoSeriousA11yProblems(page, "Payouts");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect(s.lists).toEqual(expect.arrayContaining(["payouts in_progress", "refunds needs_person"]));
});

test("show account, copy the number, send it, mark it paid with the receipt's reference", async ({ page, context }, info) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const s = await fakeMoney(page);
  await page.goto(PAYOUTS);
  const sound = row(page, info, "SoundCraft Audio");
  // A failure says which payout; the number isn't on the page until it's asked for.
  s.fail[`POST /admin/payouts/${payoutId(1)}/account`] = [500];
  await sound.getByRole("button", { name: "Show account PO-2026-1116-K4Q2" }).click();
  await expect(main(page).getByRole("alert")).toContainText("PO-2026-1116-K4Q2: Something went wrong on our side");
  await expect(main(page)).not.toContainText("+63");
  await sound.getByRole("button", { name: "Show account PO-2026-1116-K4Q2" }).click();
  await expect(sound).toContainText("+63 917 123 4567GCash · Carlo M. Reyes");
  await expect(sound).toContainText("Carlo M. Reyes");
  await expect(main(page).getByRole("alert")).toHaveCount(0);
  await sound.getByRole("button", { name: "Copy the account number of SoundCraft Audio" }).click();
  await expect(sound).toContainText("Account number copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("+639171234567");

  await sound.getByRole("button", { name: "Mark paid PO-2026-1116-K4Q2" }).click();
  const ask = page.getByRole("dialog", { name: "Mark PO-2026-1116-K4Q2 as paid" });
  await expect(ask).toContainText("₱121,980 to SoundCraft Audio. Mark it paid only after the money was sent.");
  await expect(ask.getByRole("definition")).toHaveText(["GCash", "Carlo M. Reyes", /^\+63 917 123 4567/]);
  await expectNoSeriousA11yProblems(page, "the Mark paid Modal");
  const reference = ask.getByRole("textbox", { name: "Transfer reference" });
  await expect(reference).toHaveAccessibleDescription("From the bank or GCash receipt. The seller sees it in their payout history.");
  await ask.getByRole("button", { name: "Mark paid" }).click();
  await expect(reference).toHaveAccessibleDescription("Enter the transfer's reference number (4 characters or more)");
  expect(s.calls.filter((c) => c.endsWith("/paid"))).toEqual([]);
  await reference.fill("GCASH 9012 3456 7890");
  await ask.getByRole("button", { name: "Mark paid" }).click();
  await confirmItsMe(page, "mark this payout paid");
  await expect(page.getByRole("dialog", { name: "PO-2026-1116-K4Q2 is marked paid" })).toContainText("SoundCraft Audio was emailed, and the reference shows in their payout history.");
  await ok(page, "PO-2026-1116-K4Q2 is marked paid");
  expect(s.decisions).toEqual([["paid", "PO-2026-1116-K4Q2", "GCASH 9012 3456 7890"]]);

  await expect(rows(page, info)).toHaveCount(3);
  await expect(main(page).getByRole("region", { name: "Payouts in numbers" })).toContainText("Paid this week₱121,980");
  await main(page).getByRole("link", { name: "Paid (2)" }).click();
  const paid = row(page, info, "PO-2026-1116-K4Q2");
  await expect(paid).toContainText("GCASH 9012 3456 7890");
  await expect(paid).toContainText("Today, 3:00 PM · by Ops Admin");
  await expect(paid.getByRole("button")).toHaveCount(0);
});

test("mark failed: a reason for the seller, and the money goes back", async ({ page }, info) => {
  const s = await fakeMoney(page, { confirmed: true });
  await page.goto(PAYOUTS);
  await row(page, info, "Glow Lab").getByRole("button", { name: "Failed PO-2026-1116-7HTM" }).click();
  const ask = page.getByRole("dialog", { name: "Mark PO-2026-1116-7HTM as failed?" });
  await expect(ask).toContainText("Only if the money wasn't sent, or came back. The ₱100,890 goes back to Glow Lab's balance. It's paid again with their next payout.");
  const reason = ask.getByRole("textbox", { name: "Why it failed" });
  await reason.fill("closed");
  await ask.getByRole("button", { name: "Mark failed" }).click();
  await expect(reason).toHaveAccessibleDescription("Say why the transfer failed (10 characters or more)");
  await reason.fill("BPI says this account is closed.");
  await ask.getByRole("button", { name: "Mark failed" }).click();
  await ok(page, "PO-2026-1116-7HTM is marked failed");
  expect(s.decisions).toEqual([["failed", "PO-2026-1116-7HTM", "BPI says this account is closed."]]);
  await main(page).getByRole("link", { name: "Failed (2)" }).click();
  await expect(row(page, info, "Glow Lab")).toContainText("BPI says this account is closed.");
  await expect(row(page, info, "Glow Lab")).toContainText("Marked by Ops Admin · money back with the seller");
});

test("the seller changed their account: no number, mark it failed (or already sent)", async ({ page }, info) => {
  const s = await fakeMoney(page, { confirmed: true });
  await page.goto(PAYOUTS);
  const hearth = row(page, info, "Hearth & Home");
  await expect(hearth).toContainText("Account changed");
  await expect(hearth.getByRole("button")).toHaveText([/^Already sent/, /^Mark failed/]);
  await expect(main(page)).toContainText("Don't transfer: mark it failed, and it's paid again to the new account once Support has checked it.");

  // Sent before the change: it must not be paid twice, so it can still be marked paid.
  await hearth.getByRole("button", { name: /^Already sent/ }).click();
  const sent = page.getByRole("dialog", { name: "Mark PO-2026-1116-XR8C as paid" });
  await expect(sent).toContainText("Mark it paid only if you already sent the ₱93,670 to Hearth & Home's old account (GCash •••• 0032).");
  await sent.getByRole("button", { name: "Cancel" }).click();

  await hearth.getByRole("button", { name: /^Mark failed/ }).click();
  const ask = page.getByRole("dialog", { name: "Mark PO-2026-1116-XR8C as failed?" });
  await expect(ask).toContainText("It's paid again to the new account once Support has checked it.");
  await expect(ask.getByRole("textbox", { name: "Why it failed" })).toHaveValue("Your payout account changed after this payout was made, so we didn't send it.");
  await ask.getByRole("button", { name: "Mark failed" }).click();
  await ok(page, "PO-2026-1116-XR8C is marked failed");
  expect(s.decisions).toHaveLength(1);

  // Changed a moment ago, after this page loaded: the API refuses to show the number, and the row says why.
  s.payouts[0]!.accountChanged = true;
  await row(page, info, "SoundCraft Audio").getByRole("button", { name: /^Show account/ }).click();
  await expect(main(page).getByRole("alert")).toContainText("The seller changed their payout account after this payout was made.");
  await expect(row(page, info, "SoundCraft Audio")).toContainText("Account changed");
  await expect(main(page)).not.toContainText("+63");
});

test("another Finance admin was faster: the Modal says so and the list is fetched again", async ({ page }, info) => {
  const s = await fakeMoney(page, { confirmed: true });
  await page.goto(PAYOUTS);
  await row(page, info, "Peak Outdoors").getByRole("button", { name: /^Mark paid/ }).click();
  Object.assign(s.payouts[3]!, { status: "PAID", paidAt: "2026-11-17T06:59:00.000Z", transferReference: "GCASH 1", handledBy: "Fe Finance" });
  const ask = page.getByRole("dialog");
  await ask.getByRole("textbox", { name: "Transfer reference" }).fill("GCASH 2222");
  await ask.getByRole("button", { name: "Mark paid" }).click();
  await expect(page.getByRole("dialog", { name: "We didn't mark it paid" })).toContainText("This payout isn't in progress any more");
  await ok(page, "We didn't mark it paid");
  await expect(row(page, info, "Peak Outdoors")).toHaveCount(0);
  expect(s.decisions).toEqual([]);
});

test("search, tabs and pages live in the address; empty results say so", async ({ page }, info) => {
  const many = [...figmaPayouts(), ...Array.from({ length: 22 }, (_, i) => payout(100 + i, `Store ${i + 1}`, `PO-2026-1117-X${String(i).padStart(3, "0")}`, 100_000, { createdAt: `2026-11-17T0${Math.floor(i / 10)}:${10 + i}:00.000Z` }))];
  const s = await fakeMoney(page, { payouts: many });
  await page.goto(PAYOUTS);
  await expect(main(page)).toContainText("Showing 1–20 of 26");
  await main(page).getByRole("link", { name: "Next" }).click();
  await expect(page).toHaveURL(/page=2$/);
  await expect(rows(page, info)).toHaveCount(6);
  const box = main(page).getByRole("searchbox", { name: "Search reference or store" });
  await box.fill("glow");
  await box.press("Enter");
  await expect(page).toHaveURL(new RegExp(`${PAYOUTS}\\?q=glow$`));
  await expect(rows(page, info)).toHaveCount(1);
  // The search stays when the tab changes.
  await main(page).getByRole("link", { name: "Paid (1)" }).click();
  await expect(main(page).getByRole("heading", { name: "No payouts match “glow”" })).toBeVisible();
  await expect(main(page)).toContainText("Searched references and store names in Paid.");
  await main(page).getByRole("link", { name: "Clear the search" }).click();
  await expect(row(page, info, "SoundCraft Audio")).toContainText("Nov 9, 2:20 PM · by Fe Finance");
  expect(s.lists).toEqual(expect.arrayContaining(["payouts in_progress page=2", "payouts in_progress q=glow", "payouts paid q=glow", "payouts paid"]));
  await page.goto(`${PAYOUTS}?page=9`);
  await expect(main(page).getByRole("heading", { name: "There's nothing on page 9" })).toBeVisible();
});

test("refunds that need a person, as in Figma", async ({ page }, info) => {
  await fakeMoney(page);
  await page.goto(PAYOUTS);
  await main(page).getByRole("link", { name: "Refunds (2 need a person)" }).click();
  await expect(page).toHaveURL(new RegExp(`${REFUNDS}$`));
  await expect(main(page)).toContainText("2 refunds need a personPayMongo refused them for 3 days, and the buyers were told our team is sending the refund by hand.");
  await expect(main(page).getByRole("navigation", { name: "Refunds by status" }).getByRole("link")).toHaveText(["Needs a person (2)", "Retrying (1)", "Sent (3)"]);
  const maria = row(page, info, "VD-21458");
  await expect(maria).toContainText("Cancelled Nov 13");
  await expect(maria).toContainText("maria.santos@example.com");
  await expect(maria).toContainText("Sol & Co. · GCash");
  await expect(maria).toContainText("₱549");
  await expect(maria).toContainText("Insufficient balance72 tries");
  await expect(maria.getByRole("button")).toHaveText(["Try again now VD-21458", "Mark as refunded VD-21458"]);
  // PayMongo already shows a refund for this one: trying again would pay the buyer twice.
  const paolo = row(page, info, "VD-21447");
  await expect(paolo).toContainText("Whole payment · Maya");
  await expect(paolo).toContainText(`PayMongo shows a refund we didn't record${UNRECORDED_ID}`);
  await expect(paolo.getByRole("button")).toHaveText(["Mark as refunded VD-21447"]);
  await expectNoSeriousA11yProblems(page, "Refunds");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  await main(page).getByRole("link", { name: "Retrying (1)" }).click();
  await expect(row(page, info, "VD-21502")).toContainText("4 tries · next try today, 3:40 PM");
  await expect(row(page, info, "VD-21502").getByRole("button")).toHaveText(["Try again now VD-21502"]);
  await main(page).getByRole("link", { name: "Sent (3)" }).click();
  await expect(row(page, info, "VD-21300")).toContainText("By PayMongo");
  await expect(row(page, info, "VD-21299")).toContainText("In PayMongo's dashboard · ref_dash123456");
  await expect(row(page, info, "VD-21298")).toContainText("Another transfer · GCASH 5566");
  await expect(rows(page, info).getByRole("button")).toHaveCount(0);
});

test("try again now: refused again, then sent; the count goes down", async ({ page }, info) => {
  const s = await fakeMoney(page);
  s.refusal = "Insufficient balance";
  await page.goto(REFUNDS);
  const maria = row(page, info, "VD-21458");
  await maria.getByRole("button", { name: /^Try again now/ }).click();
  const ask = page.getByRole("dialog", { name: "Try VD-21458's refund again now?" });
  await expect(ask).toContainText("PayMongo is asked once more to send ₱549 back to Maria Santos (GCash).");
  await ask.getByRole("button", { name: "Try again now" }).click();
  await confirmItsMe(page, "try this refund again");
  await expect(page.getByRole("dialog", { name: "PayMongo refused it again" })).toContainText("It said: “Insufficient balance”. The refund still needs a person");
  await ok(page, "PayMongo refused it again");
  await expect(maria).toContainText("73 tries");

  s.refusal = null;
  await maria.getByRole("button", { name: /^Try again now/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Try again now" }).click();
  await expect(page.getByRole("dialog", { name: "The refund is sent" })).toContainText("₱549 is on its way back to Maria Santos, who was emailed.");
  await ok(page, "The refund is sent");
  await expect(main(page)).toContainText("1 refund needs a person");
  await expect(maria).toHaveCount(0);
  expect(s.decisions).toEqual([["retry", "VD-21458"], ["retry", "VD-21458"]]);
});

test("mark as refunded: PayMongo's id is checked, or another transfer's reference", async ({ page }, info) => {
  const s = await fakeMoney(page, { confirmed: true });
  await page.goto(REFUNDS);
  // The refund PayMongo shows: its id is filled in already.
  await row(page, info, "VD-21447").getByRole("button", { name: /^Mark as refunded/ }).click();
  const paolo = page.getByRole("dialog", { name: "Mark VD-21447's refund as refunded" });
  await expect(paolo).toContainText("₱7,548 to Paolo Reyes (paid with Maya). They get an email that it's sent.");
  await expect(paolo.getByRole("radio", { name: /In PayMongo's dashboard/ })).toBeChecked();
  await expect(paolo.getByRole("textbox", { name: "PayMongo refund id" })).toHaveValue(UNRECORDED_ID);
  await expectNoSeriousA11yProblems(page, "the Mark as refunded Modal");
  await paolo.getByRole("button", { name: "Mark as refunded" }).click();
  await expect(page.getByRole("dialog", { name: "Marked as refunded" })).toContainText("Paolo Reyes was emailed that the ₱7,548 for VD-21447 is sent.");
  await ok(page, "Marked as refunded");

  // An id that isn't one, then one PayMongo doesn't have, then another amount: each next to the field.
  await row(page, info, "VD-21458").getByRole("button", { name: /^Mark as refunded/ }).click();
  const maria = page.getByRole("dialog", { name: "Mark VD-21458's refund as refunded" });
  const id = maria.getByRole("textbox", { name: "PayMongo refund id" });
  const mark = maria.getByRole("button", { name: "Mark as refunded" });
  await expect(id).toHaveValue("");
  await id.fill("pay_12345678");
  await mark.click();
  await expect(id).toHaveAccessibleDescription("PayMongo refund ids look like ref_ followed by letters and numbers");
  await id.fill("ref_unknown123");
  await mark.click();
  await expect(id).toHaveAccessibleDescription("PayMongo has no refund ref_unknown123 on this order's payment.");
  s.atPayMongo.ref_smaller123 = 50_000;
  await id.fill("ref_smaller123");
  await mark.click();
  await expect(id).toHaveAccessibleDescription("That refund is ₱500; this one is ₱549.");

  // Another transfer instead.
  await maria.getByRole("radio", { name: /Another transfer/ }).check();
  const reference = maria.getByRole("textbox", { name: "Transfer reference" });
  await mark.click();
  await expect(reference).toHaveAccessibleDescription("Enter the transfer's reference number (4 characters or more)");
  await reference.fill("GCASH 5501 2233");
  await maria.getByRole("textbox", { name: "Note (optional)" }).fill("Sent to their own GCash.");
  await mark.click();
  await ok(page, "Marked as refunded");
  expect(s.decisions).toEqual([
    ["refunded", "VD-21447", { via: "PAYMONGO_DASHBOARD", providerRefundId: UNRECORDED_ID }],
    ["refunded", "VD-21458", { via: "OTHER_TRANSFER", reference: "GCASH 5501 2233", note: "Sent to their own GCash." }]
  ]);
  await expect(main(page).getByRole("heading", { name: "No refund needs a person" })).toBeVisible();
  await expect(main(page).getByRole("navigation", { name: "Payouts and refunds" }).getByRole("link")).toHaveText(["Payouts", "Refunds"]);
  await expect(main(page)).not.toContainText("PayMongo refused");
});

test("a refund PayMongo already shows isn't tried again; PayMongo not answering keeps the Modal open", async ({ page }, info) => {
  const s = await fakeMoney(page, { confirmed: true });
  await page.goto(REFUNDS);
  s.atPayMongo[UNRECORDED_ID] = 54_900; // made in PayMongo's dashboard after this page loaded
  await row(page, info, "VD-21458").getByRole("button", { name: /^Try again now/ }).click();
  const ask = page.getByRole("dialog", { name: "Try VD-21458's refund again now?" });
  s.fail[`POST /admin/refunds/${refundId(1)}/retry`] = [503];
  await ask.getByRole("button", { name: "Try again now" }).click();
  await expect(ask.getByRole("alert")).toContainText("That didn't work");
  await ask.getByRole("button", { name: "Try again now" }).click();
  await expect(page.getByRole("dialog", { name: "We didn't try it" })).toContainText("PayMongo shows a refund on this payment that we never recorded");
  await ok(page, "We didn't try it");
  expect(s.decisions).toEqual([]);
});

test("searching refunds by order number or email", async ({ page }, info) => {
  const s = await fakeMoney(page);
  await page.goto(REFUNDS);
  const box = main(page).getByRole("searchbox", { name: "Search order number or email" });
  await box.fill("21458");
  await box.press("Enter");
  await expect(rows(page, info)).toHaveCount(1);
  await expect(rows(page, info)).toContainText("Maria Santos");
  await box.fill("paolo");
  await box.press("Enter");
  await expect(page).toHaveURL(/q=paolo$/);
  await expect(rows(page, info)).toHaveCount(1);
  await expect(rows(page, info)).toContainText("Paolo Reyes");
  expect(s.lists).toEqual(expect.arrayContaining(["refunds needs_person q=21458", "refunds needs_person q=paolo"]));
});

test("without the Finance role the page says so; a failed load can be tried again", async ({ page }) => {
  const s = await fakeMoney(page, { roles: ["SUPPORT"] });
  for (const path of [PAYOUTS, REFUNDS]) {
    await page.goto(path);
    await expect(main(page).getByRole("heading", { name: "This page needs the Finance role" })).toBeVisible();
  }
  s.roles = ["FINANCE"];
  s.fail["GET /admin/payouts"] = [500, 500, 500];
  await page.goto(PAYOUTS);
  await expect(main(page).getByText("We couldn't load the payouts")).toBeVisible({ timeout: 15_000 });
  await main(page).getByRole("button", { name: "Try again" }).click();
  await expect(main(page)).toContainText("SoundCraft Audio");
});
