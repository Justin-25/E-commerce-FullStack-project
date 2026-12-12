import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { fakeModeration, figmaListings, listing, listingId, shopOf } from "./fakeModeration";

// F7d: Product moderation (/admin/moderation, Figma "Product Moderation — Desktop" and "Product Moderation AI Flags —
// Desktop"), Moderation only. Wide screens show the queue beside one listing; phones show one at a time. The fake API
// follows the backend's rules (fakeModeration.ts); the clock is fixed at Tuesday Nov 17, 3 PM in Manila.

test.use({ timezoneId: "Asia/Manila" });

type Info = { project: { name: string } };
const phone = (info: Info) => info.project.name === "phone";
const main = (page: Page) => page.getByRole("main");
const queue = (page: Page) => main(page).getByRole("region", { name: "Listings" });
const names = (page: Page) => queue(page).getByRole("listitem").locator(".truncate.type-label-m");
const detail = (page: Page) => main(page).getByRole("article");
const heading = (page: Page) => detail(page).getByRole("heading", { level: 2 });
const button = (page: Page, name: string) => detail(page).getByRole("button", { name, exact: true });
const reason = (page: Page) => detail(page).getByRole("textbox", { name: "Reason (the seller sees it)" });
const warn = (page: Page) => detail(page).getByRole("checkbox", { name: "Warn the seller" });
const ok = (page: Page, name: string) => page.getByRole("dialog", { name }).getByRole("button", { name: "OK" }).click();
const noSideways = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
const at = (n: number, query = "") => `/admin/moderation/${listingId(n)}${query}`;
const WATCH = "Smart Watch Ultra 49mm Titanium — Original";

test("the queue: most reports first, three tabs with counts; wide screens open the first listing", async ({ page }, info) => {
  await fakeModeration(page);
  await page.goto("/admin/moderation");
  await expect(page).toHaveTitle("Product moderation · Admin · Vendora");
  await expect(main(page).getByRole("navigation", { name: "Listings by status" }).getByRole("link")).toHaveText(["Open (4)", "AI flags (3)", "Decided (1)"]);
  await expect(names(page)).toHaveText([WATCH, "Rose Veil EDP 100ml", "Whitening Serum 50ml", "Designer-style Aviators"]);
  await expect(queue(page).getByRole("listitem").first()).toHaveText(`${WATCH}GadgetHub Manila · 3 reportsCounterfeit or fake +1`);
  await expect(queue(page).getByRole("listitem").nth(2)).toContainText("Glowup Manila · 1 reportMissing permit");
  if (phone(info)) {
    await expect(detail(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/admin\/moderation$/);
    await noSideways(page);
    await queue(page).getByRole("link", { name: /Smart Watch/ }).click();
    await expect(queue(page)).toHaveCount(0);
  } else {
    await expect(page.getByText("4 listings reported", { exact: true })).toBeVisible();
    await expect(page.getByText("3 AI flags", { exact: true })).toBeVisible();
  }
  await expect(page).toHaveURL(new RegExp(`${at(1)}$`));
  await expect(heading(page)).toHaveText(WATCH);
  if (phone(info)) {
    await main(page).getByRole("link", { name: "Open reports" }).click();
    await expect(names(page)).toHaveCount(4);
  } else {
    await expect(queue(page).locator("[aria-current]")).toHaveText(/Smart Watch/);
    await queue(page).getByRole("link", { name: /Rose Veil/ }).click();
    await expect(heading(page)).toHaveText("Rose Veil EDP 100ml");
    await expect(detail(page)).toContainText("Vendora AI check · waitingIts first check is on its way.");
  }
});

test("a reported listing: its store, who reported it and what Vendora AI said, as in Figma", async ({ page }) => {
  await fakeModeration(page);
  await page.goto(at(1));
  const card = detail(page).getByRole("region", { name: "The listing" });
  await expect(card).toContainText("GadgetHub Manila · seller since Sep 2026");
  await expect(card).toContainText("1 warning in the last 90 days · Nov 2: “Photos of another brand's watch.”");
  await expect(card).toContainText("₱1,299");
  await expect(card).toContainText("Live: shoppers can see it");
  await expect(card.getByRole("link", { name: "Open listing as shoppers see it (opens in a new tab)" })).toHaveAttribute("href", `/products/${listingId(1)}`);
  await expect(detail(page).getByRole("list", { name: "Vendora AI check" })).toHaveText("Vendora AI check · risk 88 · Counterfeit or fake“Original” on a ₱1,299 titanium Ultra-style watch · Checked Nov 12, 10:00 AM with the cover photoAI");
  const reports = detail(page).getByRole("region", { name: "3 open reports · 2 from buyers" });
  await expect(reports.getByRole("listitem")).toHaveText([
    "Counterfeit or fake · “Box says a different brand and the strap broke after a day.”Maria S. · bought it (order VD-21288) · Nov 16",
    "Counterfeit or fake · “Not the watch in the photos.”Paolo R. · bought it (order VD-21243) · Nov 15",
    "Photos or description don't matchAndrea L. · Nov 15"
  ]);
  await expect(reports.getByRole("link", { name: "Open its audit log" })).toHaveAttribute("href", `/admin/audit?target=${listingId(1)}`);
  await expect(warn(page)).toHaveAccessibleDescription("A 2nd warning within 90 days suspends the store for 7 days.");
  await expectNoSeriousA11yProblems(page, "a reported listing");
  await noSideways(page);
});

test("the AI flags tab: riskiest first (what it couldn't read before them), with its note and the listing's words", async ({ page }, info) => {
  await fakeModeration(page);
  await page.goto("/admin/moderation?tab=ai");
  await expect(main(page)).toContainText("The ones it flags stay live until you decide here; sellers are never told about AI checks.");
  await expect(queue(page).getByRole("listitem")).toHaveText([
    "Pheromone Spray Extra StrongScent & Co. · Vendora AI couldn't check itNo score",
    "Ray-Ban Aviator Class A 1:1 · Mirror QualitySol Deals PH · Counterfeit or fakeRisk 94",
    "Whitening Serum 50ml · No Side EffectsGlowup Manila · Missing permitRisk 81"
  ]);
  await queue(page).getByRole("link", { name: /Ray-Ban/ }).click();
  await expect(page).toHaveURL(new RegExp(`${listingId(5)}\\?tab=ai$`));
  const ai = detail(page).getByRole("region", { name: "Vendora AI check" });
  await expect(ai).toContainText("Risk 94 / 100Counterfeit or fake");
  await expect(ai).toContainText("₱899 is far below the price of a genuine pair.");
  await expect(ai.getByRole("listitem")).toHaveText(["“Class A 1:1”", "“mirror quality”", "“same as original”"]);
  await expect(ai).toContainText("Checked Nov 16, 2:14 PM with the cover photo · Vendora AI can make mistakes: a person decides.");
  await expect(detail(page).getByRole("region", { name: "1 open flag · from Vendora AI" }).getByRole("listitem")).toHaveText("Counterfeit or fake · risk 94Vendora AI · Nov 16 · the listing stays live until you decide");
  await expect(detail(page)).toContainText("Sol Deals PH · seller since Oct 2026 · no warnings");
  await expectNoSeriousA11yProblems(page, "an AI flag");
  await noSideways(page);

  // Changed since it was checked: the panel says the words it judged are the old ones.
  if (phone(info)) await main(page).getByRole("link", { name: "AI flags", exact: true }).click();
  await queue(page).getByRole("link", { name: /No Side Effects/ }).click();
  await expect(detail(page).getByRole("region", { name: "Vendora AI check" })).toContainText("The listing changed since then; a new check is on its way.");
});

test("remove needs a reason the seller sees; a 2nd warning says the store goes down, and it does", async ({ page }, info) => {
  const s = await fakeModeration(page);
  await page.goto(at(1));
  await button(page, "Remove listing").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(reason(page)).toBeFocused();
  await expect(reason(page)).toHaveAccessibleDescription("Say why it's removed (10 characters or more; the seller is told)");
  await reason(page).fill("  Counterfeit: the brand owner confirmed it isn't theirs.  ");
  await expect(reason(page)).toHaveAccessibleDescription(/^Needed to remove it/);
  await warn(page).check();
  await button(page, "Remove listing").click();
  const ask = page.getByRole("dialog", { name: "Remove this listing?" });
  await expect(ask).toContainText("is hidden from shoppers, and the seller can't change it. Orders already placed aren't affected.");
  await expect(ask).toContainText("It's a second warning within 90 days, so GadgetHub Manila is suspended for 7 days, starting now.");
  await expect(ask).toContainText("Your reasonCounterfeit: the brand owner confirmed it isn't theirs.");
  await expectNoSeriousA11yProblems(page, "the Remove Modal");
  // "Go back" changes nothing and keeps the words.
  await ask.getByRole("button", { name: "Go back" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(s.decisions).toEqual([]);
  await button(page, "Remove listing").click();
  s.fail[`POST /admin/moderation/${listingId(1)}/remove`] = [500];
  await ask.getByRole("button", { name: "Remove listing" }).click();
  await expect(ask.getByRole("alert")).toContainText("Something went wrong on our side");
  await ask.getByRole("button", { name: "Remove listing" }).click();
  await expect(page.getByRole("dialog", { name: "The listing is removed" })).toContainText("Shoppers can't see it any more, and the seller was emailed your reason. GadgetHub Manila is suspended until Nov 24.");
  expect(s.decisions).toEqual([["remove", WATCH, "Counterfeit: the brand owner confirmed it isn't theirs.", true]]);
  await ok(page, "The listing is removed");

  // It left the queue: the next one opens on wide screens, phones show what's left.
  await expect(names(page)).toHaveText(["Rose Veil EDP 100ml", "Whitening Serum 50ml", "Designer-style Aviators"]);
  if (!phone(info)) {
    await expect(heading(page)).toHaveText("Rose Veil EDP 100ml");
    await expect(reason(page)).toHaveValue("");
    await expect(warn(page)).not.toBeChecked();
  }
});

test("keep closes the reports without telling the seller, or warns them with a reason", async ({ page }) => {
  const s = await fakeModeration(page);
  await page.goto(at(3));
  await expect(detail(page)).toContainText("Missing permit (e.g. FDA registration) · “No FDA number anywhere.”A closed account · Nov 12");
  await expect(detail(page)).toContainText("Vendora AI check · not checked yet");
  await reason(page).fill("The permit number is in the photos.");
  await button(page, "Keep listing").click();
  const ask = page.getByRole("dialog", { name: "Keep this listing?" });
  await expect(ask).toContainText("The seller isn't told. Your reason isn't sent: that needs “Warn the seller”.");
  await ask.getByRole("button", { name: "Keep listing" }).click();
  await expect(page.getByRole("dialog", { name: "The listing stays" })).toContainText("Its reports are closed.");
  await ok(page, "The listing stays");
  await expect(names(page)).toHaveText([WATCH, "Rose Veil EDP 100ml", "Designer-style Aviators"]);

  // A warning needs the reason.
  await page.goto(at(4));
  await warn(page).check();
  await button(page, "Keep listing").click();
  await expect(reason(page)).toHaveAccessibleDescription("Say why you're warning the seller (10 characters or more; the seller is told)");
  await reason(page).fill("Say clearly that these aren't a brand's glasses.");
  await button(page, "Keep listing").click();
  await expect(ask).toContainText("The seller gets an email with your reason.");
  await expect(ask).toContainText("Sol Deals PH also gets a warning.");
  await ask.getByRole("button", { name: "Keep listing" }).click();
  await expect(page.getByRole("dialog", { name: "The listing stays" })).toContainText("Sol Deals PH was emailed the warning.");
  await ok(page, "The listing stays");
  expect(s.decisions).toEqual([
    ["keep", "Whitening Serum 50ml", null],
    ["keep", "Designer-style Aviators", "Say clearly that these aren't a brand's glasses."]
  ]);
  await main(page).getByRole("link", { name: "Decided (3)" }).click();
  await expect(queue(page).getByRole("listitem").filter({ hasText: "Designer-style" })).toContainText("decided Nov 17Live");
});

test("a reason only the API refuses goes back to its field", async ({ page }) => {
  const s = await fakeModeration(page);
  await page.goto(at(4));
  await reason(page).fill("xxxxxxxxxxxx"); // long enough for the page; the fake API refuses it
  await button(page, "Remove listing").click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove listing" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(reason(page)).toHaveAccessibleDescription("Say why it's removed (10 characters or more; the seller is told)");
  expect(s.decisions).toEqual([]);
});

test("a removed listing says who and why; restoring it can take back its warning, and the suspension with it", async ({ page }) => {
  const s = await fakeModeration(page);
  await page.goto(at(1));
  await reason(page).fill("Counterfeit: not the brand's own.");
  await warn(page).check();
  await button(page, "Remove listing").click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove listing" }).click();
  await ok(page, "The listing is removed");

  await main(page).getByRole("link", { name: "Decided (2)" }).click();
  await queue(page).getByRole("link", { name: /Smart Watch/ }).click();
  await expect(page).toHaveURL(new RegExp(`${listingId(1)}\\?tab=resolved$`));
  await expect(detail(page)).toContainText("Removed by Ops Admin on Nov 17Counterfeit: not the brand's own.Shoppers can't see it, and the seller can't change it.");
  const card = detail(page).getByRole("region", { name: "The listing" });
  await expect(card).toContainText("Removed: shoppers can't see it");
  await expect(card).toContainText("2 warnings in the last 90 days · the latest Nov 17: “Counterfeit: not the brand's own.”");
  await expect(card).toContainText("The store is suspended for its warnings until Nov 24");
  await expect(card.getByRole("link", { name: /Open listing/ })).toHaveCount(0);
  await expect(card).toContainText(`${WATCH}. Ships the next day.`); // its words, since nobody can open it
  await expect(detail(page).getByRole("region", { name: "Decided before" }).getByRole("listitem").first()).toContainText("removed by Ops Admin on Nov 17");
  await expect(button(page, "Remove listing")).toHaveCount(0);
  await expectNoSeriousA11yProblems(page, "a removed listing");

  await button(page, "Restore listing").click();
  const ask = page.getByRole("dialog", { name: "Restore this listing?" });
  await expect(ask).toContainText("comes back as inactive: the seller turns it on in Seller Center.");
  const undo = ask.getByRole("checkbox", { name: "Take back the warning given for it" });
  await expect(undo).toHaveAccessibleDescription("“Counterfeit: not the brand's own.” If that leaves fewer than two within 90 days, the store is live again at once.");
  await undo.check();
  await ask.getByRole("button", { name: "Restore listing" }).click();
  await expect(page.getByRole("dialog", { name: "The listing is back" })).toContainText("It's inactive until the seller turns it on; they were emailed. The warning no longer counts. GadgetHub Manila is live again.");
  await ok(page, "The listing is back");
  expect(s.decisions.at(-1)).toEqual(["restore", WATCH, true]);
  // It stays open: it wasn't waiting for anything.
  await expect(heading(page)).toHaveText(WATCH);
  await expect(card).toContainText("Inactive: shoppers can't see it");
  await expect(card).toContainText("1 warning in the last 90 days");
  await expect(button(page, "Keep listing")).toHaveCount(0);
  await expect(reason(page)).toHaveAccessibleDescription("Needed to remove it.");
});

test("another moderator was faster: the Modal says so, and the page shows how it is now", async ({ page }) => {
  const s = await fakeModeration(page);
  await page.goto(at(1));
  await reason(page).fill("Counterfeit: not the brand's own.");
  await button(page, "Remove listing").click();
  const p = s.listings[0]!;
  Object.assign(p, { status: "REMOVED", removed: { at: "2026-11-17T06:59:00.000Z", reason: "The brand asked us to.", by: "Mo Moderator" } });
  p.flags.forEach((f) => Object.assign(f, { status: "REMOVED", decidedAt: "2026-11-17T06:59:00.000Z", decidedBy: "Mo Moderator" }));
  await page.getByRole("dialog").getByRole("button", { name: "Remove listing" }).click();
  await expect(page.getByRole("dialog", { name: "This listing has moved on" })).toContainText("This listing is already removed.");
  await ok(page, "This listing has moved on");
  await expect(detail(page)).toContainText("Removed by Mo Moderator on Nov 17The brand asked us to.");
  expect(s.decisions).toEqual([]);
});

test("searching, pages, and nothing found", async ({ page }) => {
  const shop = shopOf(9, "Bulk Store");
  const open = figmaListings()[3]!.flags[0]!;
  const many = Array.from({ length: 22 }, (_, i) => listing(200 + i, `Bulk listing ${i + 1}`, shop, null, { flags: [{ ...open, id: listingId(700 + i), at: `2026-11-01T00:00:${String(10 + i)}.000Z` }] }));
  const s = await fakeModeration(page, { listings: [...figmaListings(), ...many] });
  await page.goto("/admin/moderation");
  await expect(queue(page)).toContainText("Showing 1–20 of 26");
  await queue(page).getByRole("link", { name: "Next" }).click();
  await expect(names(page)).toHaveCount(6);
  const box = queue(page).getByRole("searchbox", { name: "Search listing or store" });
  await box.fill("glowup");
  await box.press("Enter");
  await expect(names(page)).toHaveText(["Whitening Serum 50ml"]);
  await expect(queue(page).getByRole("status").filter({ hasText: "1 listing found" })).toHaveCount(1);
  await queue(page).getByRole("searchbox").fill("nothing like it");
  await queue(page).getByRole("searchbox").press("Enter");
  await expect(queue(page).getByRole("heading", { name: "No listings match “nothing like it”" })).toBeVisible();
  await queue(page).getByRole("link", { name: "Clear the search" }).click();
  await expect(names(page)).toHaveCount(20);
  await page.goto("/admin/moderation?page=9");
  await queue(page).getByRole("link", { name: "Go to page 1" }).click();
  await expect(names(page)).toHaveCount(20);
  expect(s.lists).toEqual(expect.arrayContaining(["open page=2", "open q=glowup", "open q=nothing like it", "open page=9"]));
});

test("an empty queue, a wrong link, no Moderation role, and failed loads", async ({ page }, info) => {
  const s = await fakeModeration(page, { listings: [] });
  await page.goto("/admin/moderation");
  await expect(queue(page).getByRole("heading", { name: "No open reports" })).toBeVisible();
  await expect(detail(page)).toHaveCount(0);
  await page.goto("/admin/moderation/not-an-id");
  await expect(main(page).getByRole("heading", { name: "We couldn't find this listing" })).toBeVisible();
  s.listings = figmaListings();
  s.fail[`GET /admin/moderation/${listingId(1)}`] = [500, 500, 500];
  await page.goto(at(1));
  await expect(main(page)).toContainText("We couldn't load this listing", { timeout: 15_000 });
  if (!phone(info)) await expect(names(page)).toHaveCount(4); // the queue still works
  await main(page).getByRole("button", { name: "Try again" }).click();
  await expect(heading(page)).toHaveText(WATCH);
  s.roles = ["FINANCE"];
  await page.goto("/admin/moderation");
  await expect(main(page).getByRole("heading", { name: "This page needs the Moderation role" })).toBeVisible();
});

test("the store's name opens its page for Support, and is only text for the others", async ({ page }) => {
  const s = await fakeModeration(page);
  await page.goto(at(1));
  await expect(detail(page).getByRole("link", { name: "GadgetHub Manila" })).toHaveAttribute("href", `/admin/stores/${listingId(5001)}`);
  s.roles = ["MODERATION"];
  await page.reload();
  await expect(heading(page)).toHaveText(WATCH);
  await expect(detail(page).getByRole("link", { name: "GadgetHub Manila" })).toHaveCount(0);
});
