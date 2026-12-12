import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { BEST_SELLERS, DEALS, HOME, NOW, PHOTOS } from "./catalogData";
import { expectCardsLinedUp } from "./cardRows";
import { fakeApi, json } from "./fakeApi";
import { moveClockUntil } from "./pausedClock";

// F3a: Home (Figma "Home": desktop 1440, tablet 768, phone 390), the product card and the 404 page. The fake API answers
// GET /home like the real one (catalogData.ts).

const phone = (info: { project: { name: string } }) => info.project.name === "phone";
const main = (page: Page) => page.getByRole("main");
const section = (page: Page, name: string) => main(page).getByRole("region", { name });
const visibleCards = (page: Page, name: string) => section(page, name).getByRole("article").filter({ visible: true });

test("Home shows the API's sections with Figma's content, and every link goes where it says", async ({ page }, info) => {
  const missing: string[] = [];
  page.on("response", (r) => {
    if (r.url().includes("/images/") && r.status() >= 400) missing.push(r.url());
  });
  // The page's clock stands still at NOW (timers only run when the test moves it), so the countdown is exact.
  await page.clock.install({ time: new Date(NOW.getTime() - 60_000) });
  await page.clock.pauseAt(NOW);
  await fakeApi(page);
  await page.goto("/");
  await moveClockUntil(page, section(page, "Today's deals").getByText("Ends in 08h 42m 19s"));
  await expect(page).toHaveTitle("Vendora · Great finds from sellers you trust");
  await expect(page.getByRole("heading", { level: 1, name: "Great finds from sellers you trust." })).toBeVisible();
  await expect(main(page).getByRole("link", { name: /Shop (today's )?deals/ })).toHaveAttribute("href", "/search?deal=true");

  // Shop by category: the six tiles, with photos the website keeps (the API sends none).
  const tiles = section(page, "Shop by category").getByRole("link").filter({ visible: true });
  if (!phone(info)) await expect(section(page, "Shop by category").getByRole("link", { name: "All categories" })).toHaveAttribute("href", "/search");
  await expect(section(page, "Shop by category").getByRole("listitem")).toHaveCount(6);
  await expect(tiles.filter({ hasText: phone(info) ? "Bags" : "Bags & Travel" })).toHaveAttribute("href", "/search?category=bags-travel");

  // Today's deals: the soonest countdown, ticking; desktop shows five cards, phones scroll through all of them.
  const deals = section(page, "Today's deals");
  await expect(deals.getByText("Ends in 08h 42m 19s")).toBeVisible();
  await page.clock.runFor(2000);
  await expect(deals.getByText("Ends in 08h 42m 17s")).toBeVisible();
  await page.clock.resume(); // from here time runs normally (the accessibility check needs timers too)
  await expect(visibleCards(page, "Today's deals")).toHaveCount(phone(info) ? DEALS.length : 5);
  const first = visibleCards(page, "Today's deals").first();
  await expect(first.getByRole("link", { name: DEALS[0]!.title, exact: true })).toHaveAttribute("href", `/products/${DEALS[0]!.id}`);
  // Its cart button (F4a): several options, so it opens the product to choose one.
  await expect(first.getByRole("link", { name: `Choose options: ${DEALS[0]!.title}` })).toHaveAttribute("href", `/products/${DEALS[0]!.id}`);
  await expect(first.getByText("-25%")).toBeVisible();
  await expect(first.getByText("SoundCraft Audio")).toBeVisible();
  await expect(first.getByRole("img", { name: "Rated 4.7 out of 5, 2,341 ratings" })).toBeVisible();
  await expect(first.getByText("₱7,499")).toBeVisible();
  await expect(first.getByText("₱9,999")).toBeVisible();
  if (!phone(info)) await expect(first.getByText("Free delivery")).toBeVisible(); // phones: the compact card has no delivery line
  await expect(first.getByRole("button", { name: /add to cart/i })).toHaveCount(0); // with the cart, in F4

  // Best sellers: the first says #1.
  await expect(visibleCards(page, "Best sellers")).toHaveCount(phone(info) ? 4 : 5);
  await expect(visibleCards(page, "Best sellers").first().getByText("#1 Best seller")).toBeVisible();
  await expect(visibleCards(page, "Best sellers").nth(4 % (phone(info) ? 4 : 5))).toBeVisible();

  // Top-rated stores: name, category and rating, three of its best sellers, Visit store.
  const stores = section(page, "Top-rated stores");
  await expect(stores.getByRole("article")).toHaveCount(4);
  const sound = stores.getByRole("article").first();
  await expect(sound.getByText("Electronics · ★ 4.9")).toBeVisible();
  await expect(sound.getByRole("link", { name: DEALS[0]!.title })).toHaveAttribute("href", `/products/${DEALS[0]!.id}`);
  await expect(sound.getByRole("link", { name: "Visit store: SoundCraft Audio" })).toHaveAttribute("href", "/stores/soundcraft-audio");

  // The seller band keeps the design's numbers (decided 2026-12-05) and opens store set-up.
  const sell = section(page, phone(info) ? "Reach millions of shoppers." : "Reach millions of shoppers. Keep more of every sale.");
  await expect(sell.getByRole("link", { name: "Start selling — it's free" })).toHaveAttribute("href", "/seller/onboarding");

  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await expectNoSeriousA11yProblems(page, "home");
  expect(missing).toEqual([]);
});

test("tablets (768): three cards a row, the six categories in one row, and no store section (Figma)", async ({ page }, info) => {
  test.skip(phone(info), "a tablet-sized window on the desktop project");
  await page.setViewportSize({ width: 768, height: 1024 });
  await fakeApi(page);
  await page.goto("/");
  await expect(visibleCards(page, "Today's deals")).toHaveCount(3);
  await expect(visibleCards(page, "Best sellers")).toHaveCount(6);
  await expect(section(page, "Top-rated stores")).toBeHidden();
  const tiles = section(page, "Shop by category").getByRole("listitem");
  const tops = await tiles.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("the heart: signed out it asks to sign in and comes back; signed in it saves and removes at once, and undoes a failed save", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/");
  const heart = () => visibleCards(page, "Best sellers").first().getByRole("button", { name: `Save to wishlist: ${BEST_SELLERS[0]!.title}` });
  await heart().click();
  await expect(page).toHaveURL(/\/sign-in$/); // from Home: sign in comes back to Home anyway, so no ?next=

  // The fake server remembers what's saved, like the real one (the page asks again after each change).
  const calls: string[] = [];
  const saved = new Set<string>();
  let fail = false;
  // The newest fake answers first, so the signed-in one takes over without a gap where a request could reach the
  // real API (removing the old one first let the sign-in page's requests slip through to the proxy).
  await fakeApi(page, {
    signedInAs: "CUSTOMER",
    extra: {
      // Down: the save and asking again both fail, so only the page's own undo can put the heart back.
      "GET /api/v1/wishlist/ids": (r) => (fail ? r.abort("connectionrefused") : json(r, 200, { productIds: [...saved] })),
      [`PUT /api/v1/wishlist/${BEST_SELLERS[0]!.id}`]: (r) => {
        calls.push("PUT");
        if (fail) return r.abort("connectionrefused");
        saved.add(BEST_SELLERS[0]!.id);
        return json(r, 200, { saved: true, count: saved.size });
      },
      [`DELETE /api/v1/wishlist/${BEST_SELLERS[0]!.id}`]: (r) => {
        calls.push("DELETE");
        saved.delete(BEST_SELLERS[0]!.id);
        return json(r, 200, { saved: false, count: saved.size });
      }
    }
  });
  await page.goto("/");
  await expect(heart()).toHaveAttribute("aria-pressed", "false");
  await heart().click();
  await expect(heart()).toHaveAttribute("aria-pressed", "true");
  await heart().click();
  await expect(heart()).toHaveAttribute("aria-pressed", "false");
  fail = true;
  await heart().click();
  await expect.poll(() => calls).toEqual(["PUT", "DELETE", "PUT"]);
  await expect(heart()).toHaveAttribute("aria-pressed", "false"); // undone: the save didn't go through
});

test("Home's products can't load: the fixed parts still show, and Try again loads them", async ({ page }) => {
  let broken = true;
  await fakeApi(page, { extra: { "GET /api/v1/home": (r) => (broken ? json(r, 500, { error: { code: "INTERNAL", message: "Something went wrong." } }) : json(r, 200, HOME)) } });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Great finds from sellers you trust." })).toBeVisible();
  await expect(page.getByText("We couldn't load today's products")).toBeVisible();
  broken = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(visibleCards(page, "Today's deals").first()).toBeVisible();
  await expect(page.getByText("We couldn't load today's products")).toHaveCount(0);
});

test("every demo photo the data points to is on the site, as WebP (and Home's hero)", async ({ request }) => {
  for (const name of [...PHOTOS.map((p) => `products/${p}`), "hero"]) {
    const res = await request.get(`/images/${name}.webp`);
    expect(res.status(), name).toBe(200);
    expect(res.headers()["content-type"], name).toBe("image/webp");
  }
});

test("Page not found: search, the way home, Vendora AI and popular links", async ({ page }, info) => {
  await fakeApi(page);
  await page.goto("/no/such/page");
  await expect(page.getByRole("heading", { level: 1, name: "We couldn't find that page" })).toBeVisible();
  await expect(main(page).getByRole("link", { name: "Go to homepage" })).toHaveAttribute("href", "/");
  await expect(main(page).getByRole("navigation", { name: "Popular" }).getByRole("link", { name: "Headphones" })).toHaveAttribute("href", "/search?category=headphones");
  if (phone(info)) {
    // Phones: the two buttons stacked at full width.
    const home = await main(page).getByRole("link", { name: "Go to homepage" }).boundingBox();
    const ai = await main(page).getByRole("button", { name: "Ask Vendora AI" }).boundingBox();
    expect(ai!.y).toBeGreaterThan(home!.y);
    expect(Math.round(home!.width)).toBe(Math.round(ai!.width));
  }
  await expectNoSeriousA11yProblems(page, "page not found");
  await main(page).getByRole("searchbox", { name: "Search Vendora" }).fill("running shoes");
  await main(page).getByRole("searchbox", { name: "Search Vendora" }).press("Enter");
  await expect(page).toHaveURL(/\/search\?q=running%20shoes$/);
});

test("cards in a row line up: names take the same space, prices and cart buttons sit on one line", async ({ page }) => {
  // Today's deals mixes 1- and 2-line names and a serum without Free delivery (its button used to sit higher).
  await page.emulateMedia({ reducedMotion: "reduce" });
  await fakeApi(page);
  await page.goto("/");
  for (const name of ["Today's deals", "Best sellers"]) await expectCardsLinedUp(visibleCards(page, name), name);
});
