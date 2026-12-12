import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { fakeAi } from "./fakeAi";
import { NOW } from "./catalogData";
import { json } from "./fakeApi";
import { PRODUCT, type ReviewCall } from "./fakeProduct";
import type { SearchCall } from "./fakeSearch";
import { STORE, fakeStore, type Follow } from "./fakeStore";

// F3d-1: the Store page (Figma "Storefront": desktop 1440, phone 390). The fake API answers like the real one
// (fakeStore.ts): the store, its 37 products through the normal search, its 23 reviews and following it.

const phone = (info: { project: { name: string } }) => info.project.name === "phone";
const main = (page: Page) => page.getByRole("main");
const URL_ = "/stores/soundcraft-audio";
const header = (page: Page) => main(page).getByRole("region", { name: "Store", exact: true });
const cards = (page: Page) => main(page).getByRole("tabpanel").getByRole("listitem").filter({ has: page.getByRole("heading", { level: 3 }) });
const reviewCards = (page: Page) => main(page).getByRole("article").filter({ has: page.getByText("Verified purchase") });
const chip = (page: Page, name: string) => main(page).getByRole("list", { name: "Show" }).getByRole("button", { name, exact: true });
const stats = (page: Page) => header(page).locator("p").filter({ hasText: "98% positive" });
const followButton = (page: Page) => header(page).getByRole("button", { name: /^(Follow|Following)$/ });
const BEST = ["AuraSound Pro Wireless Headphones", "Boom Mini Waterproof Portable Speaker", "AuraSound Studio Over-Ear Headphones", "AuraSound Lite Everyday Headphones"];

test("the store page shows Figma's parts, and every link goes where it says", async ({ page }, info) => {
  const missing: string[] = [];
  page.on("response", (r) => {
    if (r.url().includes("/images/") && r.status() >= 400) missing.push(r.url());
  });
  const searchCalls: SearchCall[] = [];
  await page.clock.setFixedTime(NOW);
  await fakeStore(page, { searchCalls });
  await page.goto(URL_);
  await expect(page).toHaveTitle("SoundCraft Audio · Vendora");
  await expect(page.getByRole("heading", { level: 1, name: "SoundCraft Audio" })).toBeVisible();

  // The header: verified, the stats line (phones: the first three), Ask AI and Follow.
  if (phone(info)) {
    await expect(header(page).getByRole("img", { name: "Verified seller" })).toBeVisible();
    await expect(stats(page)).toHaveText("★ 4.6 · 98% positive · 12.4k followers");
  } else {
    await expect(header(page).getByText("Verified seller", { exact: true })).toBeVisible();
    await expect(stats(page)).toHaveText("★ 4.6 (23 ratings) · 98% positive · 12.4k followers · Ships from Manila · On Vendora since 2023");
  }
  await expect(followButton(page)).toHaveText("Follow");
  // Ask AI opens the panel with questions about this store (nothing is asked yet).
  const ai = await fakeAi(page);
  await header(page).getByRole("button", { name: "Ask AI about this store" }).click();
  const ideas = page.getByRole("dialog", { name: "Vendora AI" }).getByRole("list", { name: "Suggested questions" });
  await expect(ideas.getByRole("button")).toHaveText(["What does SoundCraft Audio sell?", "What's best rated at SoundCraft Audio?", "How much is delivery?"]);
  expect(ai.asked).toEqual([]);
  await page.keyboard.press("Escape");

  // The tabs, Home open; the chips with All chosen.
  await expect(main(page).getByRole("tab")).toHaveText(["Home", "All products (37)", "Reviews (23)", "About"]);
  await expect(main(page).getByRole("tab", { name: "Home" })).toHaveAttribute("aria-selected", "true");
  await expect(main(page).getByRole("list", { name: "Show" }).getByRole("button")).toHaveText(["All", "Headphones", "Speakers", "Deals"]);
  await expect(chip(page, "All")).toHaveAttribute("aria-pressed", "true");
  await expect(chip(page, "Deals")).toHaveAttribute("aria-pressed", "false");

  // Best sellers: the store's four best selling; See all opens All products sorted the same way.
  await expect(main(page).getByRole("heading", { level: 2, name: "Best sellers from this store" })).toBeVisible();
  await expect(cards(page).getByRole("heading", { level: 3 })).toHaveText(BEST);
  expect(searchCalls).toContainEqual({ sort: "best_selling", page: "1", pageSize: "24", store: "soundcraft-audio" });
  await expect(main(page).getByRole("link", { name: "See all 37" })).toHaveAttribute("href", `${URL_}?tab=products&sort=best_selling`);
  await expect(cards(page).first().getByRole("link", { name: BEST[0] })).toHaveAttribute("href", /^\/products\//);

  // The ratings box (Figma's AI summary waits for Vendora AI) and About.
  const reviews = main(page).getByRole("region", { name: "Store reviews" });
  await expect(reviews.getByText("23 store ratings")).toBeVisible();
  await expect(reviews.getByRole("list", { name: "Ratings by stars" }).getByRole("listitem")).toHaveCount(5);
  await expect(reviews.getByRole("button", { name: "See all 23 reviews" })).toBeVisible();
  const about = main(page).getByRole("region", { name: "About SoundCraft Audio" });
  await expect(about.getByText(STORE.description)).toBeVisible();
  await expect(about.getByRole("term")).toHaveText(["Ships within", "Returns"]);
  await expect(about.getByRole("definition")).toHaveText(["24 hours", "30 days"]);

  expect(missing).toEqual([]);
});

test("the chips switch the best sellers and carry over to All products; Back returns", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await fakeStore(page);
  await page.goto(URL_);
  await expect(cards(page)).toHaveCount(4);

  await chip(page, "Speakers").click();
  await expect(page).toHaveURL(`${URL_}?category=speakers`);
  await expect(chip(page, "Speakers")).toHaveAttribute("aria-pressed", "true");
  await expect(main(page).getByRole("heading", { level: 2, name: "Best sellers in Speakers" })).toBeVisible();
  await expect(cards(page).getByRole("heading", { level: 3 })).toHaveText([/^Boom Mini/, /^Boom Mini/, /^Boom Mini/, /^Boom Mini/]);

  await main(page).getByRole("link", { name: "See all 4" }).click();
  await expect(page).toHaveURL(`${URL_}?tab=products&category=speakers&sort=best_selling`);
  await expect(main(page).getByRole("tab", { name: "All products (37)" })).toHaveAttribute("aria-selected", "true");
  await expect(main(page).getByRole("heading", { level: 2, name: "4 products" })).toBeVisible();
  await expect(chip(page, "Speakers")).toHaveAttribute("aria-pressed", "true");
  await expect(main(page).getByRole("button", { name: /Sort(:| by:) Best selling/ })).toBeVisible();

  await page.goBack();
  await expect(main(page).getByRole("tab", { name: "Home" })).toHaveAttribute("aria-selected", "true");
  await expect(chip(page, "Speakers")).toHaveAttribute("aria-pressed", "true");

  await chip(page, "Deals").click();
  await expect(page).toHaveURL(`${URL_}?deal=true`);
  await expect(main(page).getByRole("heading", { level: 2, name: "Deals from this store" })).toBeVisible();
  await expect(main(page).getByRole("link", { name: "See all 9" })).toHaveAttribute("href", `${URL_}?tab=products&deal=true&sort=best_selling`);
});

test("the tabs: the keyboard moves between them, Enter opens one, each has its address and Back", async ({ page }) => {
  await fakeStore(page);
  await page.goto(URL_);
  await main(page).getByRole("tab", { name: "Home" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(main(page).getByRole("tab", { name: "All products (37)" })).toBeFocused();
  await expect(page).toHaveURL(URL_); // the arrow only moves the focus
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${URL_}?tab=products`);
  await expect(main(page).getByRole("heading", { level: 2, name: "37 products" })).toBeVisible();
  // (Radix moves the focus a moment after the key, so each step waits for it, as a person would.)
  await page.keyboard.press("ArrowRight");
  await expect(main(page).getByRole("tab", { name: "Reviews (23)" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(main(page).getByRole("tab", { name: "About" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${URL_}?tab=about`);
  await expect(main(page).getByRole("region", { name: "About SoundCraft Audio" }).getByRole("term")).toHaveText(["Ships from", "On Vendora since", "Products", "Followers", "Ships within", "Returns"]);
  await page.goBack();
  await expect(main(page).getByRole("tab", { name: "All products (37)" })).toHaveAttribute("aria-selected", "true");
  await page.goBack();
  await expect(main(page).getByRole("tab", { name: "Home" })).toHaveAttribute("aria-selected", "true");
});

test("All products: Sort, then page numbers (tablets and up) or Load more (phones)", async ({ page }, info) => {
  const searchCalls: SearchCall[] = [];
  await page.clock.setFixedTime(NOW);
  await fakeStore(page, { searchCalls });
  await page.goto(`${URL_}?tab=products`);
  await expect(main(page).getByRole("heading", { level: 2, name: "37 products" })).toBeVisible();
  await expect(cards(page)).toHaveCount(24);

  await main(page)
    .getByRole("button", { name: phone(info) ? "Sort: Featured" : "Sort by: Featured" })
    .click();
  await page.getByRole("menuitemradio", { name: "Price: low to high" }).click();
  await expect(main(page).getByRole("button", { name: phone(info) ? "Sort: Price: low to high" : "Sort by: Price: low to high" })).toBeFocused(); // the menu has closed
  await expect(page).toHaveURL(`${URL_}?tab=products&sort=price_asc`);
  await expect(cards(page).first().getByRole("heading")).toHaveText("AuraSound Buds Wireless Earbuds · Color 1");
  expect(searchCalls.at(-1)).toEqual({ sort: "price_asc", page: "1", pageSize: "24", store: "soundcraft-audio" });

  if (phone(info)) {
    await main(page).getByRole("button", { name: "Load more" }).click();
    await expect(cards(page)).toHaveCount(37);
    await expect(page).toHaveURL(`${URL_}?tab=products&sort=price_asc&page=2`);
    await expect(main(page).getByText("Showing 37 of 37")).toBeVisible();
    await expect(main(page).getByRole("button", { name: "Load more" })).toHaveCount(0);
    return;
  }
  const pages = main(page).getByRole("navigation", { name: "Pages" });
  await expect(pages.getByRole("link")).toHaveText(["1", "2", "Next"]);
  await pages.getByRole("link", { name: "Page 2" }).click();
  await expect(page).toHaveURL(`${URL_}?tab=products&sort=price_asc&page=2`);
  await expect(cards(page)).toHaveCount(13);
  // The keyboard and the screen continue from the products' heading, not the top of the store.
  await expect(main(page).getByRole("heading", { level: 2, name: "37 products" })).toBeFocused();
  await expect(main(page).getByRole("heading", { level: 2, name: "37 products" })).toBeInViewport();

  // A page past the end (an old link): the last page instead of an empty one.
  await page.goto(`${URL_}?tab=products&page=9`);
  await expect(page).toHaveURL(`${URL_}?tab=products&page=2`);
  await expect(cards(page)).toHaveCount(13);
});

test("Reviews: each names its product, the stars and pages are in the address", async ({ page }, info) => {
  const reviewCalls: ReviewCall[] = [];
  await fakeStore(page, { reviewCalls });
  await page.goto(URL_);
  await main(page).getByRole("button", { name: "See all 23 reviews" }).click();
  await expect(page).toHaveURL(`${URL_}?tab=reviews`);
  await expect(main(page).getByRole("tab", { name: "Reviews (23)" })).toBeFocused();
  await expect(main(page).getByText("23 store ratings")).toBeVisible();
  await expect(reviewCards(page)).toHaveCount(10);

  // A store's review names the product: a link while its page exists, plain text once it's gone.
  await expect(reviewCards(page).first().getByRole("link", { name: PRODUCT.title })).toHaveAttribute("href", `/products/${PRODUCT.id}`);
  await expect(reviewCards(page).nth(2)).toContainText("AuraSound Classic Wired Headphones (Midnight Black)");
  await expect(reviewCards(page).nth(2).getByRole("link")).toHaveCount(0);

  const bars = main(page).getByRole("list", { name: "Show reviews with" });
  await bars.getByRole("button", { name: /^1 star/ }).click();
  await expect(page).toHaveURL(`${URL_}?tab=reviews&rating=1`);
  await expect(main(page).getByRole("heading", { name: "1 1-star review" })).toBeVisible();
  expect(reviewCalls.at(-1)).toEqual({ sort: "newest", page: "1", rating: "1" });
  await page.reload();
  await expect(main(page).getByRole("heading", { name: "1 1-star review" })).toBeVisible();
  await page.goBack();
  await expect(main(page).getByRole("heading", { name: "23 reviews" })).toBeVisible();

  if (phone(info)) {
    await main(page).getByRole("button", { name: "Show more reviews" }).click();
    await expect(reviewCards(page)).toHaveCount(20);
    await expect(page).toHaveURL(`${URL_}?tab=reviews&page=2`);
    return;
  }
  await main(page).getByRole("button", { name: /Sort by: Newest/ }).click();
  await page.getByRole("menuitemradio", { name: "Lowest rated" }).click();
  await expect(main(page).getByRole("button", { name: /Sort by: Lowest rated/ })).toBeFocused(); // the menu has closed
  await expect(page).toHaveURL(`${URL_}?tab=reviews&sort=lowest`);
  await main(page).getByRole("navigation", { name: "Review pages" }).getByRole("button", { name: "Page 3" }).click();
  await expect(page).toHaveURL(`${URL_}?tab=reviews&sort=lowest&page=3`);
  await expect(reviewCards(page)).toHaveCount(3);
  await expect(main(page).getByRole("heading", { name: "23 reviews" })).toBeFocused();
  expect(reviewCalls.at(-1)).toEqual({ sort: "lowest", page: "3" });
});

test("Follow, signed out: opens sign in and comes back to the store", async ({ page }) => {
  const calls = await fakeStore(page);
  await page.goto(`${URL_}?tab=about`);
  await followButton(page).click();
  await expect(page).toHaveURL(`/sign-in?next=${encodeURIComponent(`${URL_}?tab=about`)}`);
  expect(calls.filter((c) => c.includes("/follow"))).toEqual([]); // signed out, the page never asks
});

test("Follow, signed in: follows and unfollows at once, before the server answers", async ({ page }, info) => {
  let release = () => {};
  const follow: Follow = { following: false, followerCount: 999 };
  const calls: string[] = [];
  await fakeStore(page, { signedInAs: "CUSTOMER", follow, calls, hold: new Promise<void>((r) => (release = r)) });
  await page.goto(URL_);
  await expect(stats(page)).toContainText("999 followers");

  await followButton(page).click();
  await expect(followButton(page)).toHaveText("Following"); // the server hasn't answered yet
  await expect(stats(page)).toContainText("1k followers");
  await expect.poll(() => calls).toEqual(["PUT follow"]);
  release();
  await expect.poll(() => follow.following).toBe(true);

  await followButton(page).click();
  await expect(followButton(page)).toHaveText("Follow"); // unfollowing needs no confirmation (agreed)
  await expect(stats(page)).toContainText("999 followers");
  await expect.poll(() => calls).toEqual(["PUT follow", "DELETE follow"]);
  await expect.poll(() => follow).toEqual({ following: false, followerCount: 999 });
  await expectNoSeriousA11yProblems(page, `store header (${info.project.name})`);
});

test("Follow refused: the button changes back; your own store says why in the Modal", async ({ page }) => {
  await fakeStore(page, { signedInAs: "CUSTOMER", followAnswer: "fail" });
  await page.goto(URL_);
  await followButton(page).click();
  await expect(followButton(page)).toHaveText("Follow");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // A newer fake answers instead (Playwright tries the last added route first).
  await fakeStore(page, { signedInAs: "CUSTOMER", followAnswer: "own" });
  await page.reload();
  await followButton(page).click();
  const dialog = page.getByRole("dialog", { name: "That's your store" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "OK" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(followButton(page)).toHaveText("Follow");
  await expect(followButton(page)).toBeFocused();
});

test("a renamed store's old address opens the store under its new one", async ({ page }) => {
  // The API answers the old address with a 301 and the browser follows it, so the page receives the store with its new
  // slug. (Playwright can't fake the request after a faked redirect, so the fake gives that final answer directly.)
  await fakeStore(page, { extra: { "GET /api/v1/stores/soundcraft": (r) => json(r, 200, { store: STORE }) } });
  await page.goto("/stores/soundcraft?tab=about");
  await expect(page).toHaveURL(`${URL_}?tab=about`);
  await expect(page.getByRole("heading", { level: 1, name: "SoundCraft Audio" })).toBeVisible();
  await expect(main(page).getByRole("tab", { name: "About" })).toHaveAttribute("aria-selected", "true");
});

test("a missing store or a broken address is a 404; a failed load can be tried again", async ({ page }) => {
  const calls = await fakeStore(page);
  await page.goto("/stores/closed-store");
  await expect(page.getByRole("heading", { level: 1, name: "We couldn't find that store" })).toBeVisible();
  await expect(page).toHaveTitle("Store not found · Vendora");
  await page.goto("/stores/Sol_Co");
  await expect(page.getByRole("heading", { level: 1, name: "We couldn't find that store" })).toBeVisible();
  expect(calls.filter((c) => c.startsWith("GET /api/v1/stores/"))).toEqual(["GET /api/v1/stores/closed-store"]); // no request for a slug the API refuses

  let fail = true;
  await fakeStore(page, { extra: { [`GET /api/v1/${URL_.slice(1)}`]: (r) => (fail ? json(r, 500, { error: { code: "INTERNAL", message: "Oops" } }) : json(r, 200, { store: STORE })) } });
  await page.goto(URL_);
  await expect(main(page).getByText("We couldn't load this store")).toBeVisible();
  fail = false;
  await main(page).getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "SoundCraft Audio" })).toBeVisible();
});

test("every tab: no serious accessibility problems", async ({ page }, info) => {
  await page.clock.setFixedTime(NOW);
  await fakeStore(page);
  for (const tab of ["", "?tab=products", "?tab=reviews", "?tab=about"]) {
    await page.goto(`${URL_}${tab}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(main(page).getByRole("tabpanel").getByRole("heading", { level: 2 }).first()).toBeVisible();
    await expect(main(page).locator("[aria-busy='true']")).toHaveCount(0);
    await expectNoSeriousA11yProblems(page, `store ${tab || "home"} (${info.project.name})`);
  }
});
