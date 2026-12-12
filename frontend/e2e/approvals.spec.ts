import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { applicationId, fakeApprovals, figmaApplications } from "./fakeApprovals";

// F7a: Seller approvals (/admin/approvals, Figma "Seller Approvals — Desktop", "Reject Application Modal" and "Payout
// Account Changes"). Wide screens show the queue beside one application; phones show one at a time. The fake API follows
// the backend's rules (fakeApprovals.ts); the clock is fixed at Tuesday Nov 17, 3 PM in Manila.

test.use({ timezoneId: "Asia/Manila" });

const phone = (info: { project: { name: string } }) => info.project.name === "phone";
const main = (page: Page) => page.getByRole("main");
const queue = (page: Page) => main(page).getByRole("region", { name: "Applications" });
const detail = (page: Page) => main(page).getByRole("article");
const card = (page: Page, name: string) => detail(page).getByRole("region", { name, exact: true });
const names = (page: Page) => queue(page).getByRole("listitem").locator(".truncate.type-label-m");
const button = (page: Page, name: string) => detail(page).getByRole("button", { name, exact: true });
const LUMEN = `/admin/approvals/${applicationId(1)}`;

/** "Confirm it's you" with the authenticator app's code. */
async function confirmItsMe(page: Page, why: string) {
  const dialog = page.getByRole("dialog", { name: "Confirm it's you" });
  await expect(dialog).toContainText(`To ${why}, enter the 6-digit code from your authenticator app.`);
  await dialog.getByRole("textbox").first().pressSequentially("123456");
  await dialog.getByRole("button", { name: "Confirm" }).click();
}

test("the queue: oldest first, five tabs with counts; wide screens open the first application", async ({ page }, info) => {
  const s = await fakeApprovals(page);
  await page.goto("/admin/approvals");
  await expect(page).toHaveTitle("Seller approvals · Admin · Vendora");
  await expect(page.getByText("5 waiting", { exact: true })).toBeVisible();
  await expect(main(page).getByRole("navigation", { name: "Applications by status" }).getByRole("link")).toHaveText(["Waiting (5)", "Changes requested (1)", "Rejected (1)", "Approved (1)", "Payout account changes (3)"]);
  await expect(names(page)).toHaveText(["Lumen Home Studio", "Kalye Kicks", "Mabuhay Snacks Co.", "TechPinoy Gadgets", "Anahaw Crafts"]);
  await expect(queue(page).getByRole("listitem").first()).toHaveText("LSLumen Home StudioRegistered business · Home & KitchenSubmitted 2 days ago5 of 5 checks passed");
  await expect(queue(page).getByRole("listitem").nth(2)).toContainText("3 of 5");
  if (phone(info)) {
    await expect(detail(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/admin\/approvals$/);
    await queue(page).getByRole("link", { name: /Lumen Home Studio/ }).click();
  }
  await expect(page).toHaveURL(new RegExp(`${LUMEN}$`));
  await expect(detail(page).getByRole("heading", { level: 2, name: "Lumen Home Studio" })).toBeVisible();
  if (!phone(info)) await expect(queue(page).locator("[aria-current]")).toHaveText(/Lumen Home Studio/);
  expect(s.lists[0]).toBe("pending");
});

test("one application: the facts, checks and documents as in Figma", async ({ page }, info) => {
  await fakeApprovals(page);
  await page.goto(LUMEN);
  const applicant = card(page, "The applicant");
  await expect(applicant).toContainText("Registered business · Home & Kitchen · ships from Quezon City · submitted Nov 15, 12:40 PM");
  await expect(applicant).toContainText("Warm lighting and small furniture for city homes.");
  await expect(applicant.getByRole("term")).toHaveText(["Registered name", "SEC registration", "Owner", "Email", "Account", "Payout account"]);
  await expect(applicant.getByRole("definition")).toHaveText(["Lumen Home Studio OPC", "2024110093", "Rina dela Paz", "rina@lumenhome.example · verified", "Two-step on · joined Nov 2, 2026", "BPI •••• 2291 · Lumen Home Studio OPC"]);
  await expect(card(page, "Checks")).toContainText("5 of 5 passed");
  await expect(card(page, "Documents").getByRole("listitem")).toHaveText(["Government IDJPG · 1.2 MB · uploaded Nov 14Open Government ID in a new tab", "SEC certificatePDF · 840 KB · uploaded Nov 14Open SEC certificate in a new tab"]);
  await expect(card(page, "History")).toContainText("Nothing yet");
  await expectNoSeriousA11yProblems(page, "an application");

  if (phone(info)) {
    // On its own, with a way back to the queue.
    await expect(queue(page)).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await main(page).getByRole("link", { name: "Waiting applications" }).click();
    await expect(names(page)).toHaveCount(5);
  } else {
    await queue(page).getByRole("link", { name: /Mabuhay Snacks Co\./ }).click();
    await expect(detail(page).getByRole("heading", { level: 2, name: "Mabuhay Snacks Co." })).toBeVisible();
    await expect(card(page, "Checks").getByRole("listitem").nth(2)).toHaveText("Government IDMissing");
    await expect(card(page, "Documents")).toContainText("No documents");
  }
});

test("Show TIN and Open ask the API each time, and both land in the history", async ({ page }) => {
  const s = await fakeApprovals(page);
  await page.context().route("https://files.example/**", (r) => r.fulfill({ contentType: "text/html", body: "<title>the ID</title>" }));
  await page.goto(LUMEN);
  await expect(card(page, "The applicant")).toContainText("•••-•••-•••-000");
  s.fail[`POST ${LUMEN.replace("approvals", "applications")}/tin`] = [500];
  await button(page, "Show TIN").click();
  await expect(card(page, "The applicant").getByRole("alert")).toContainText("We couldn't show the TIN.");
  await button(page, "Show TIN").click();
  await expect(card(page, "The applicant")).toContainText("123-456-789-000");
  await expect(card(page, "The applicant").getByRole("alert")).toHaveCount(0);
  await expect(card(page, "History").getByRole("listitem")).toHaveText(["Viewed the full TINOps Admin · Today, 3:00 PM"]);
  await button(page, "Hide TIN").click();
  await expect(card(page, "The applicant")).toContainText("•••-•••-•••-000");

  const popup = page.waitForEvent("popup");
  await card(page, "Documents").getByRole("button", { name: "Open Government ID in a new tab" }).click();
  const tab = await popup;
  await expect(tab).toHaveURL("https://files.example/private/GOV_ID.jpg");
  expect(await tab.evaluate(() => window.opener)).toBeNull();
  await tab.close();
  await expect(card(page, "History").getByRole("listitem").first()).toHaveText("Opened Government IDOps Admin · Today, 3:00 PM");

  // A link that can't be made: the empty tab closes again, and the page says why.
  s.fail[`POST ${LUMEN.replace("approvals", "applications")}/documents/${applicationId(5101)}/link`] = [503];
  await card(page, "Documents").getByRole("button", { name: "Open SEC certificate in a new tab" }).click();
  await expect(card(page, "Documents").getByRole("alert")).toHaveText(/We couldn't open SEC certificate.*Something went wrong on our side/);
  await expect.poll(() => page.context().pages().length).toBe(1);
});

test("Approve asks first, then who you are, then opens the store; the next application follows", async ({ page }, info) => {
  const s = await fakeApprovals(page);
  await page.goto(LUMEN);
  await button(page, "Approve seller").click();
  const ask = page.getByRole("dialog", { name: "Approve Lumen Home Studio?" });
  await expect(ask).toContainText("The store opens to shoppers right away, and payouts go to BPI •••• 2291 (Lumen Home Studio OPC). The seller gets an email.");
  await expectNoSeriousA11yProblems(page, "the Approve Modal");
  await ask.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(button(page, "Approve seller")).toBeFocused();
  expect(s.decisions).toEqual([]);

  // With a note this time; a wrong code changes nothing.
  await detail(page).getByRole("textbox", { name: "Note to the seller" }).fill("Welcome to Vendora!");
  await button(page, "Approve seller").click();
  await expect(ask).toContainText("Your noteWelcome to Vendora!");
  await ask.getByRole("button", { name: "Approve seller" }).click();
  const who = page.getByRole("dialog", { name: "Confirm it's you" });
  await who.getByRole("textbox").first().pressSequentially("000000");
  await who.getByRole("button", { name: "Confirm" }).click();
  await expect(who).toContainText("That code isn't right, or it has expired.");
  expect(s.decisions).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await button(page, "Approve seller").click();
  await ask.getByRole("button", { name: "Approve seller" }).click();
  await confirmItsMe(page, "approve this seller");
  const done = page.getByRole("dialog", { name: "Lumen Home Studio is open" });
  await expect(done).toContainText("The seller was emailed, and shoppers can find the store now.");
  expect(s.decisions).toEqual([["approve", "Welcome to Vendora!"]]);
  await done.getByRole("button", { name: "OK" }).click();

  await expect(names(page)).toHaveText(["Kalye Kicks", "Mabuhay Snacks Co.", "TechPinoy Gadgets", "Anahaw Crafts"]);
  await expect(page.getByText("4 waiting", { exact: true })).toBeVisible();
  if (!phone(info)) await expect(detail(page).getByRole("heading", { level: 2, name: "Kalye Kicks" })).toBeVisible();
  // The confirmation lasts: the next one isn't asked for a code again.
  await page.goto(`/admin/approvals/${applicationId(2)}`);
  await button(page, "Approve seller").click();
  await page.getByRole("dialog").getByRole("button", { name: "Approve seller" }).click();
  await expect(page.getByRole("dialog", { name: "Kalye Kicks is open" })).toBeVisible();
  expect(s.codes).toEqual(["000000", "123456"]);
});

test("Ask for changes needs a note; the seller gets it and the application moves to its tab", async ({ page }) => {
  const s = await fakeApprovals(page);
  await page.goto(LUMEN);
  const note = detail(page).getByRole("textbox", { name: "Note to the seller" });
  await button(page, "Ask for changes").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(note).toBeFocused();
  await expect(note).toHaveAccessibleDescription("Tell the seller why (10 characters or more)");
  await note.fill("Please upload a clearer photo of your ID.");
  await expect(note).toHaveAccessibleDescription(/^Needed to ask for changes/);
  await button(page, "Ask for changes").click();
  const ask = page.getByRole("dialog", { name: "Ask Lumen Home Studio for changes?" });
  await expect(ask).toContainText("Your notePlease upload a clearer photo of your ID.");
  // A failure stays in the Modal; trying again works.
  s.fail[`POST ${LUMEN.replace("approvals", "applications")}/request-changes`] = [500];
  await ask.getByRole("button", { name: "Ask for changes" }).click();
  await expect(ask.getByRole("alert")).toContainText("Something went wrong on our side");
  await ask.getByRole("button", { name: "Ask for changes" }).click();
  const done = page.getByRole("dialog", { name: "Changes requested" });
  await expect(done).toContainText("Lumen Home Studio was emailed your note.");
  await done.getByRole("button", { name: "OK" }).click();
  expect(s.decisions).toEqual([["request-changes", "Please upload a clearer photo of your ID."]]);

  await main(page).getByRole("link", { name: "Changes requested (2)" }).click();
  await expect(names(page)).toHaveText(["Lumen Home Studio", "Baguio Knits"]);
  await page.goto(`/admin/approvals/${applicationId(6)}?tab=changes_requested`);
  await expect(detail(page)).toContainText("Changes were requested by Ops Admin on Nov 15. It comes back to Waiting once the seller submits again.");
  await expect(detail(page)).toContainText("Note to the seller: “Please upload a clearer photo of your ID.”");
  await expect(button(page, "Approve seller")).toHaveCount(0);
});

test("Reject is final: it asks in the Modal, with the note", async ({ page }) => {
  const s = await fakeApprovals(page);
  await page.goto(LUMEN);
  await button(page, "Reject").click();
  const ask = page.getByRole("dialog", { name: "Reject Lumen Home Studio?" });
  await expect(ask).toContainText("This is final: the seller can't edit or submit this store again.");
  await expectNoSeriousA11yProblems(page, "the Reject Modal");
  const note = ask.getByRole("textbox", { name: "Note to the seller" });
  await note.fill("No");
  await ask.getByRole("button", { name: "Reject application" }).click();
  await expect(note).toHaveAccessibleDescription("Tell the seller why (10 characters or more)");
  expect(s.decisions).toEqual([]);
  // "Go back" keeps what was typed.
  await note.fill("We couldn't verify this business with the SEC.");
  await ask.getByRole("button", { name: "Go back" }).click();
  await expect(detail(page).getByRole("textbox", { name: "Note to the seller" })).toHaveValue("We couldn't verify this business with the SEC.");
  await button(page, "Reject").click();
  await ask.getByRole("button", { name: "Reject application" }).click();
  await expect(page.getByRole("dialog", { name: "Application rejected" })).toContainText("Lumen Home Studio was emailed your note.");
  expect(s.decisions).toEqual([["reject", "We couldn't verify this business with the SEC."]]);
});

test("another admin was faster: the Modal says so and the page shows how things are now", async ({ page }) => {
  const s = await fakeApprovals(page, { confirmed: true });
  await page.goto(LUMEN);
  await button(page, "Approve seller").click();
  const a = s.applications[0]!;
  a.status = "REJECTED";
  a.review = { by: "Another Admin", at: "2026-11-17T06:50:00.000Z", note: "A copy of another store." };
  await page.getByRole("dialog").getByRole("button", { name: "Approve seller" }).click();
  const dialog = page.getByRole("dialog", { name: "That application has moved on" });
  await expect(dialog).toContainText("This application isn't waiting for review any more.");
  await dialog.getByRole("button", { name: "OK" }).click();
  await expect(detail(page)).toContainText("Rejected by Another Admin on Nov 17. This is final.");
  await expect(button(page, "Approve seller")).toHaveCount(0);
});

test("search, tabs and pages live in the address; empty results say so", async ({ page }, info) => {
  const many = [...figmaApplications(), ...Array.from({ length: 18 }, (_, i) => ({ ...figmaApplications()[1]!, storeId: applicationId(100 + i), name: `Store ${i + 1}`, submittedAt: `2026-11-17T0${Math.floor(i / 10)}:${10 + i}:00.000Z` }))];
  const s = await fakeApprovals(page, { applications: many });
  await page.goto("/admin/approvals");
  await expect(names(page)).toHaveCount(20);
  await expect(queue(page)).toContainText("Showing 1–20 of 23");
  await queue(page).getByRole("link", { name: "Next" }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect.poll(() => names(page).count()).toBe(3);

  const box = queue(page).getByRole("searchbox", { name: "Search store name or email" });
  await box.fill("kalye");
  await box.press("Enter");
  await expect(page).toHaveURL(phone(info) ? /\/admin\/approvals\?q=kalye$/ : /\/admin\/approvals\/[^?]+\?q=kalye$/);
  await expect.poll(() => names(page).allTextContents()).toEqual(["Kalye Kicks"]);
  await box.fill("nobody here");
  await box.press("Enter");
  await expect(queue(page).getByRole("heading", { name: "No applications match “nobody here”" })).toBeVisible();
  await queue(page).getByRole("link", { name: "Clear the search" }).click();
  await expect(names(page)).toHaveCount(20);
  expect(s.lists).toContain("pending q=kalye");

  await main(page).getByRole("link", { name: "Rejected (1)" }).click();
  await expect(page).toHaveURL(/tab=rejected/);
  await expect.poll(() => names(page).allTextContents()).toEqual(["Copy Kings"]);
  await expect(queue(page)).toContainText("Newest first");
});

test("an application that isn't there, and a failed load", async ({ page }) => {
  const s = await fakeApprovals(page);
  await page.goto(`/admin/approvals/${applicationId(777)}`);
  await expect(main(page).getByRole("heading", { name: "We couldn't find this application" })).toBeVisible();
  s.fail[`GET /admin/applications/${applicationId(1)}`] = [500, 500, 500];
  await page.goto(LUMEN);
  await expect(main(page).getByText("We couldn't load this application")).toBeVisible({ timeout: 15_000 });
  await main(page).getByRole("button", { name: "Try again" }).click();
  await expect(detail(page).getByRole("heading", { level: 2, name: "Lumen Home Studio" })).toBeVisible();
});

const accounts = (page: Page) => main(page).getByRole("region", { name: "Payout accounts to check" });
/** An account as shown: a table row on wide screens, a card on phones. */
const account = (page: Page, info: { project: { name: string } }, name: string) => accounts(page).getByRole(phone(info) ? "listitem" : "row").filter({ hasText: name });

test("payout account changes: check the number, confirm it's you, verify", async ({ page }, info) => {
  const s = await fakeApprovals(page);
  await page.goto("/admin/approvals?tab=payout_accounts");
  const tab = main(page).getByRole("link", { name: "Payout account changes (3)" });
  await expect(tab).toHaveAttribute("aria-current", "page");
  await expect(tab).toBeInViewport({ ratio: 0.9 }); // the fifth tab: phones scroll the row to it
  await expect(page.getByText("3 to check", { exact: true })).toBeVisible();
  const sound = account(page, info, "SoundCraft Audio");
  await expect(sound).toContainText("BPI •••• 7890");
  await expect(sound).toContainText("Carlo M. Reyes");
  await expect(sound).toContainText(/[Tt]oday, 9:12 AM/);
  await expectNoSeriousA11yProblems(page, "payout account changes");

  await sound.getByRole("button", { name: "Show number of SoundCraft Audio" }).click();
  await expect(sound).toContainText("BPI 1234567890");
  await sound.getByRole("button", { name: "Hide number of SoundCraft Audio" }).click();
  await expect(sound).toContainText("BPI •••• 7890");

  await sound.getByRole("button", { name: "Verify SoundCraft Audio" }).click();
  const ask = page.getByRole("dialog", { name: "Verify SoundCraft Audio's new account?" });
  await expect(ask).toContainText("Payouts go to BPI •••• 7890 (Carlo M. Reyes) from now on, starting with the next one. The seller gets an email.");
  await ask.getByRole("button", { name: "Verify account" }).click();
  await confirmItsMe(page, "verify this payout account");
  const done = page.getByRole("dialog", { name: "Account verified" });
  await expect(done).toContainText("SoundCraft Audio's payouts go to BPI •••• 7890 from now on. The seller was emailed.");
  await done.getByRole("button", { name: "OK" }).click();
  expect(s.verified).toEqual([applicationId(20)]);
  await expect(sound).toHaveCount(0);
  await expect(main(page).getByRole("link", { name: "Payout account changes (2)" })).toBeVisible();
});

test("an account the seller changed again isn't verified unseen", async ({ page }, info) => {
  const s = await fakeApprovals(page, { confirmed: true });
  await page.goto("/admin/approvals?tab=payout_accounts");
  const glow = account(page, info, "Glow Lab");
  await glow.getByRole("button", { name: "Show number of Glow Lab" }).click();
  await expect(glow).toContainText("GCash 09171234417");
  Object.assign(s.accounts[1]!, { number: "09998887777", changedAt: "2026-11-17T06:59:00.000Z" });
  await glow.getByRole("button", { name: "Verify Glow Lab" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Verify account" }).click();
  const refused = page.getByRole("dialog", { name: "We didn't verify it" });
  await expect(refused).toContainText("The seller changed this payout account after you opened it. Check the new one first.");
  await refused.getByRole("button", { name: "OK" }).click();
  expect(s.verified).toEqual([]);
  // The new account, masked again.
  await expect(glow).toContainText("GCash •••• 7777");
});

test("no payout accounts to check says so", async ({ page }) => {
  await fakeApprovals(page, { accounts: [] });
  await page.goto("/admin/approvals?tab=payout_accounts");
  await expect(accounts(page).getByRole("heading", { name: "No payout accounts to check" })).toBeVisible();
});
