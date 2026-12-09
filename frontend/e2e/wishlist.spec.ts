import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { BEST_SELLERS, DEALS_END, NOW } from "./catalogData";
import { fakeApi, json } from "./fakeApi";
import { BACKPACK, fakeWishlist, gone, LAMP, PERFUME, POUR_OVER, saved, SUNGLASSES, WATCH, YOGA } from "./fakeWishlist";

// F3d-2: the Wishlist page (Figma "Wishlist — Desktop / Mobile") and the full-wishlist Modal. The fake API answers like
// the real one (fakeWishlist.ts): Figma's six saved products (two cheaper than when saved) and one no longer sold.

const phone = (info: { project: { name: string } }) => info.project.name === "phone";
const main = (page: Page) => page.getByRole("main");
const heading = (page: Page) => page.getByRole("heading", { level: 1 });
const cards = (page: Page) => main(page).getByRole("listitem").filter({ has: page.getByRole("article") });
const cardOf = (page: Page, title: string) => cards(page).filter({ has: page.getByRole("heading", { level: 3, name: title }) });
const heart = (page: Page, title: string) => main(page).getByRole("button", { name: `Save to wishlist: ${title}` });
const emailSwitch = (page: Page) => main(page).getByRole("switch", { name: "Price-drop emails" });
const drops = (page: Page) => main(page).getByRole("region", { name: "Price drops" });
const dropsTitle = (page: Page) => drops(page).locator("p").first();
/** Desktop's line under the title (the grid's hidden heading also says "7 items"). */
const subtitle = (page: Page) => main(page).locator("p").filter({ hasText: /^\d+ items?( · we'll tell you when prices drop)?$/ });
const removedNote = (page: Page) => main(page).getByRole("status").filter({ hasText: "removed" });

test("the wishlist shows Figma's parts, and every link goes where it says", async ({ page }, info) => {
  const missing: string[] = [];
  page.on("response", (r) => {
    if (r.url().includes("/images/") && r.status() >= 400) missing.push(r.url());
  });
  await page.clock.setFixedTime(NOW);
  await fakeWishlist(page);
  await page.goto("/wishlist");
  await expect(page).toHaveTitle("Wishlist · Vendora");

  // The title: phones count the items in it and have a way back to Account; desktops say it in the line under it.
  if (phone(info)) {
    await expect(heading(page)).toHaveText("Wishlist (7)", { useInnerText: true });
    await expect(main(page).getByRole("link", { name: "Back to Account" })).toHaveAttribute("href", "/account");
    await expect(subtitle(page)).toBeHidden();
  } else {
    await expect(heading(page)).toHaveText("Wishlist", { useInnerText: true });
    await expect(subtitle(page)).toHaveText("7 items · we'll tell you when prices drop");
    await expect(main(page).getByRole("link", { name: "Back to Account" })).toBeHidden();
  }

  // The email switch, under the title.
  await expect(emailSwitch(page)).toBeChecked();
  await expect(emailSwitch(page)).toHaveAccessibleDescription("An email when something you saved gets cheaper. At most one a day.");

  // The banner names both drops (biggest saving first) with the countdown of the deal that ends first.
  await expect(dropsTitle(page)).toHaveText(phone(info) ? "Price drop on 2 items" : "Price drop on 2 saved items", { useInnerText: true });
  await expect(drops(page).getByRole("listitem")).toHaveText([`${WATCH.title} now ₱6,499 (was ₱8,999)`, `${LAMP.title} now ₱2,699 (was ₱3,599)`]);
  await expect(drops(page).getByText("Deals end in 08h 42m", { exact: true })).toBeVisible();

  // The cards, newest saved first: "Price drop" replaces the deal badge only on the two that dropped.
  await expect(cards(page).getByRole("heading", { level: 3 })).toHaveText([WATCH, LAMP, PERFUME, SUNGLASSES, BACKPACK, YOGA, POUR_OVER].map((c) => c.title));
  for (const c of [WATCH, LAMP]) await expect(cardOf(page, c.title).getByText("Price drop", { exact: true })).toBeVisible();
  await expect(cardOf(page, YOGA.title).getByText("-25%", { exact: true })).toBeVisible();
  await expect(cardOf(page, PERFUME.title).getByText(/Price drop|%/)).toHaveCount(0);
  for (const c of [WATCH, LAMP, PERFUME, SUNGLASSES, BACKPACK, YOGA]) {
    await expect(cardOf(page, c.title).getByRole("link", { name: c.title })).toHaveAttribute("href", `/products/${c.id}`);
    await expect(heart(page, c.title)).toHaveAttribute("aria-pressed", "true");
  }

  // No longer sold: greyed, no link and no heart, only Remove.
  const goneCard = cardOf(page, POUR_OVER.title);
  await expect(goneCard.getByText("No longer available", { exact: true })).toBeVisible();
  await expect(goneCard.getByRole("link")).toHaveCount(0);
  await expect(goneCard.getByRole("button")).toHaveText(["Remove"]);
  await expect(goneCard.getByRole("button", { name: `Remove from wishlist: ${POUR_OVER.title}` })).toBeVisible();

  // Each product still sold can go to the cart from here (F4a); the one no longer sold can only be removed.
  for (const c of [WATCH, LAMP, PERFUME, SUNGLASSES, BACKPACK, YOGA]) await expect(cardOf(page, c.title).getByRole("button", { name: `Add to cart: ${c.title}` })).toBeVisible();

  // Two cards a row on phones, four on desktops; nothing wider than the screen.
  const tops = await cards(page).evaluateAll((els) => els.slice(0, 5).map((el) => Math.round(el.getBoundingClientRect().top)));
  expect(new Set(tops.slice(0, phone(info) ? 2 : 4)).size).toBe(1);
  expect(tops[phone(info) ? 2 : 4]).toBeGreaterThan(tops[0]!);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await expectNoSeriousA11yProblems(page, "wishlist");

  await cardOf(page, WATCH.title).getByRole("link", { name: WATCH.title }).click();
  await expect(page).toHaveURL(new RegExp(`/products/${WATCH.id}$`));
  expect(missing).toEqual([]);
});

test("the banner names the 2 biggest savings, counts the rest, and asks again when a deal ends", async ({ page }) => {
  await page.clock.install({ time: NOW });
  // Newest saved first: the perfume (−₱200) comes before the bigger savings, which the banner names instead.
  const server = await fakeWishlist(page, { items: [saved(PERFUME, 3399), saved(LAMP, 3599), saved(SUNGLASSES), saved(WATCH, 8999)] });
  await page.goto("/wishlist");
  await expect(drops(page).getByRole("listitem")).toHaveText([`${WATCH.title} now ₱6,499 (was ₱8,999)`, `${LAMP.title} now ₱2,699 (was ₱3,599)`, "and 1 more item"]);
  await expect(drops(page).getByText("Deals end in 08h 42m", { exact: true })).toBeVisible();

  // The smartwatch's deal ends: its price goes back up, so the server no longer counts it.
  const asked = server.calls.filter((c) => c === "GET list").length;
  await page.clock.fastForward(Date.parse(DEALS_END) - NOW.getTime() - 30_000);
  await expect(drops(page).getByText("Deals end in under a minute", { exact: true })).toBeVisible();
  server.items = [saved(PERFUME, 3399), saved(LAMP, 3599), saved(SUNGLASSES), saved({ ...WATCH, priceCentavos: 899_900, compareAtCentavos: null, savingsPercent: 0, saleEndsAt: null }, 8999)];
  await page.clock.fastForward(31_000);
  await expect(drops(page).getByText(/end/)).toHaveCount(0);
  await page.clock.fastForward(2_500);
  await expect.poll(() => server.calls.filter((c) => c === "GET list").length).toBe(asked + 1);
  await expect(drops(page).getByRole("listitem")).toHaveText([`${LAMP.title} now ₱2,699 (was ₱3,599)`, `${PERFUME.title} now ₱3,199 (was ₱3,399)`]);
  await expect(drops(page).getByText("Deal ends in 23h 59m", { exact: true })).toBeVisible(); // only the lamp's deal has an end
  await expect(cardOf(page, WATCH.title).getByText("Price drop", { exact: true })).toHaveCount(0);
});

test("the email switch changes at once, the subtitle follows it, and a refusal puts it back and says so", async ({ page }, info) => {
  let release = () => {};
  const server = await fakeWishlist(page, { hold: new Promise<void>((r) => (release = r)) });
  await page.goto("/wishlist");
  await expect(emailSwitch(page)).toBeChecked();

  await emailSwitch(page).click();
  await expect(emailSwitch(page)).not.toBeChecked(); // before the server answers
  if (!phone(info)) await expect(subtitle(page)).toHaveText("7 items");
  release();
  await expect.poll(() => server.priceDrops).toBe(false);
  await page.reload();
  await expect(emailSwitch(page)).not.toBeChecked();

  // Refused: back on the server's setting, with the reason next to the switch.
  server.hold = null;
  server.emailAnswer = "fail";
  await emailSwitch(page).click();
  await expect(main(page).getByRole("alert")).toHaveText("We couldn't change your price-drop emails. Check your connection and try again.");
  await expect(emailSwitch(page)).not.toBeChecked();
  if (!phone(info)) await expect(subtitle(page)).toHaveText("7 items");

  // The keyboard works too, and the message goes once it's done.
  server.emailAnswer = "ok";
  await emailSwitch(page).focus();
  await page.keyboard.press("Space");
  await expect(emailSwitch(page)).toBeChecked();
  await expect(main(page).getByRole("alert")).toHaveCount(0);
  if (!phone(info)) await expect(subtitle(page)).toHaveText("7 items · we'll tell you when prices drop");
  expect(server.emailBodies).toEqual([{ priceDrops: false }, { priceDrops: true }, { priceDrops: true }]);
  expect(server.priceDrops).toBe(true);
});

test("a heart takes its card off at once, focus moves to the next card, and a refused removal brings it back", async ({ page }, info) => {
  await page.clock.setFixedTime(NOW); // the lamp's deal (a day after the watch's) is still on
  let release = () => {};
  const server = await fakeWishlist(page, { hold: new Promise<void>((r) => (release = r)) });
  await page.goto("/wishlist");
  await expect(cards(page)).toHaveCount(7);

  await heart(page, WATCH.title).focus();
  await page.keyboard.press("Enter");
  // Gone before the server answers; the banner, the count and focus follow.
  await expect(cards(page)).toHaveCount(6);
  await expect(heart(page, LAMP.title)).toBeFocused();
  await expect(removedNote(page)).toHaveText(`${WATCH.title} was removed from your wishlist.`);
  await expect(dropsTitle(page)).toHaveText(phone(info) ? "Price drop on 1 item" : "Price drop on 1 saved item", { useInnerText: true });
  await expect(drops(page).getByRole("listitem")).toHaveText([`${LAMP.title} now ₱2,699 (was ₱3,599)`]);
  await expect(drops(page).getByText("Deal ends in", { exact: false })).toBeVisible(); // now the lamp's deal (a day later)
  if (phone(info)) await expect(heading(page)).toHaveText("Wishlist (6)", { useInnerText: true });
  else await expect(subtitle(page)).toHaveText("6 items · we'll tell you when prices drop");
  expect(server.items).toHaveLength(7);
  release();
  await expect.poll(() => server.items.length).toBe(6);
  await expect(cards(page)).toHaveCount(6);

  // Refused while the connection is down (asking again fails too): only the page's own undo can bring the card back.
  server.hold = null;
  server.down = true;
  const asked = server.calls.filter((c) => c === "GET list").length;
  await heart(page, LAMP.title).click();
  await expect.poll(() => server.calls.filter((c) => c === `DELETE ${LAMP.id}`).length).toBe(1);
  await expect(cards(page)).toHaveCount(6);
  await expect(heart(page, LAMP.title)).toHaveAttribute("aria-pressed", "true");
  await expect(drops(page).getByRole("listitem")).toHaveText([`${LAMP.title} now ₱2,699 (was ₱3,599)`]);
  // Asking again fails 3 times (two retries for an outage): the list it has stays, with no "couldn't load" over it.
  await expect.poll(() => server.calls.filter((c) => c === "GET list").length, { timeout: 10_000 }).toBe(asked + 3);
  await page.waitForTimeout(500); // the last failure is recorded just after its answer
  await expect(main(page).getByText(/We couldn't load/)).toHaveCount(0);
  await expect(cards(page)).toHaveCount(6);
});

test("a product no longer sold: Remove takes it off; the last one leaves the empty wishlist, whose text follows the switch", async ({ page }) => {
  const server = await fakeWishlist(page, { items: [saved(BACKPACK), gone(POUR_OVER)] });
  await page.goto("/wishlist");
  await expect(drops(page)).toHaveCount(0); // nothing got cheaper

  // The last card goes: focus moves back to the card before it.
  await cardOf(page, POUR_OVER.title).getByRole("button", { name: `Remove from wishlist: ${POUR_OVER.title}` }).click();
  await expect(cards(page)).toHaveCount(1);
  await expect(heart(page, BACKPACK.title)).toBeFocused();
  await expect.poll(() => server.calls).toContain(`DELETE ${POUR_OVER.id}`);

  // The last item goes: the empty wishlist, with focus on the title.
  await heart(page, BACKPACK.title).click();
  await expect(main(page).getByRole("heading", { level: 2, name: "Your wishlist is empty" })).toBeVisible();
  await expect(heading(page)).toBeFocused();
  await expect(heading(page)).toHaveText("Wishlist", { useInnerText: true });
  await expect(subtitle(page)).toHaveCount(0);
  const text = main(page).getByText(/^Tap the heart/);
  await expect(text).toHaveText("Tap the heart on any product to save it here. We'll email you when it gets cheaper.");
  await expectNoSeriousA11yProblems(page, "empty wishlist");

  // The switch stays, and the promise goes with the emails.
  await emailSwitch(page).click();
  await expect(text).toHaveText("Tap the heart on any product to save it here.");
  await main(page).getByRole("link", { name: "Start shopping" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("a full wishlist: a heart anywhere explains it in the Modal, which can open the wishlist", async ({ page }) => {
  const server = await fakeWishlist(page, { saveAnswer: "full" });
  await page.goto("/");
  const homeHeart = page.getByRole("button", { name: `Save to wishlist: ${BEST_SELLERS[0]!.title}` }).filter({ visible: true }).first();
  await expect(homeHeart).toHaveAttribute("aria-pressed", "false");
  await homeHeart.click();
  const dialog = page.getByRole("dialog", { name: "Your wishlist is full" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAccessibleDescription("It holds up to 200 items. Remove something you no longer want, then save this one.");
  await expectNoSeriousA11yProblems(page, "full wishlist modal");
  await dialog.getByRole("button", { name: "Not now" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(homeHeart).toHaveAttribute("aria-pressed", "false"); // not saved
  await expect(homeHeart).toBeFocused(); // back where it was

  const idsAsked = server.calls.filter((c) => c === "GET ids").length;
  await homeHeart.click();
  await expect(dialog).toBeVisible();
  await expect.poll(() => server.calls.filter((c) => c === "GET ids").length).toBe(idsAsked + 1); // asked again after the refusal
  // Then something is saved in another tab: the wishlist shows it, though this tab's hearts learnt the saved ids a
  // moment ago (they're kept a minute).
  server.items = [saved(BEST_SELLERS[1]!), ...server.items];
  await dialog.getByRole("button", { name: "Open wishlist" }).click();
  await expect(page).toHaveURL(/\/wishlist$/);
  await expect(cards(page)).toHaveCount(8);
  await expect(heart(page, BEST_SELLERS[1]!.title)).toHaveAttribute("aria-pressed", "true");
  expect(server.calls.filter((c) => c.startsWith("PUT"))).toHaveLength(2);
});

test("signed out, the wishlist asks to sign in first and comes back to it", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/wishlist");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fwishlist$/);
});

test("the list or the email setting can't load: each says so, and Try again loads it", async ({ page }) => {
  let broken = true;
  const failed = { error: { code: "INTERNAL", message: "Something went wrong. Please try again." } };
  await fakeWishlist(page);
  await page.route("**/api/v1/wishlist", (r) => (broken ? json(r, 500, failed) : r.fallback()));
  await page.route("**/api/v1/notifications/preferences", (r) => (broken ? json(r, 500, failed) : r.fallback()));
  await page.goto("/wishlist");
  // After the automatic retries (outages get two).
  await expect(main(page).getByText("We couldn't load your wishlist")).toBeVisible({ timeout: 15_000 });
  await expect(main(page).getByText("We couldn't load this setting.")).toBeVisible({ timeout: 15_000 });
  await expect(emailSwitch(page)).toHaveCount(0);
  const retries = main(page).getByRole("button", { name: "Try again" });
  await expect(retries).toHaveCount(2);
  await expect(retries.first()).toHaveAccessibleDescription("We couldn't load this setting.");
  broken = false;
  await retries.first().click();
  await expect(emailSwitch(page)).toBeChecked();
  await main(page).getByRole("button", { name: "Try again" }).click();
  await expect(cards(page)).toHaveCount(7);
  await expect(main(page).getByText(/We couldn't load/)).toHaveCount(0);
});
