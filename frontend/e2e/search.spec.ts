import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { fakeAi } from "./fakeAi";
import { json } from "./fakeApi";
import { CATALOG, fakeSearch, searchHandler, type SearchCall } from "./fakeSearch";

// F3b: the Search page (Figma "Search Results" desktop/tablet/phone, "Search — Mobile · Filters Sheet", "No Results —
// Mobile"). The fake API searches 60 demo products like the real one and refuses what the real one refuses.

const phone = (info: { project: { name: string } }) => info.project.name === "phone";
const results = (page: Page) => page.getByRole("region", { name: "Results" });
const cards = (page: Page) => results(page).getByRole("article");
const panel = (page: Page) => page.getByRole("complementary", { name: "Filters" });
const chipsRow = (page: Page) => page.getByRole("list", { name: "Filters on" }).filter({ visible: true });
const status = (page: Page) => page.getByRole("status").filter({ visible: true }).first();
const pesos = (page: Page) => cards(page).locator("p > span.type-price-m").evaluateAll((els) => els.map((e) => Number(e.textContent!.replace(/[^\d.]/g, ""))));
const noSideways = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

test("searching from the header: Figma's results page, its count, the cards and Vendora AI", async ({ page }, info) => {
  const calls: SearchCall[] = [];
  await fakeSearch(page, { calls });
  await page.goto("/");
  const box = page.getByRole("searchbox", { name: "Search Vendora" }).filter({ visible: true });
  await box.fill("aurasound");
  await box.press("Enter");
  await expect(page).toHaveURL(/\/search\?q=aurasound$/);
  await expect(page).toHaveTitle("Results for “aurasound” · Vendora");

  const expected = CATALOG.filter((c) => c.title.toLowerCase().includes("aurasound"));
  await expect(cards(page)).toHaveCount(expected.length);
  await expect(page.getByRole("heading", { level: 1, name: "Results for “aurasound”" })).toBeAttached();
  if (phone(info)) {
    await expect(status(page)).toHaveText(`${expected.length} results`);
    await expect(page.getByText(`Showing ${expected.length} of ${expected.length}`)).toBeVisible();
  } else {
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(status(page)).toHaveText(`${expected.length} results from 1 verified seller`);
    await expect(page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Search" })).toHaveAttribute("href", "/search");
  }
  const first = cards(page).first();
  await expect(first.getByRole("link", { name: expected[0]!.title })).toHaveAttribute("href", `/products/${expected[0]!.id}`);
  await expect(first.getByRole("button", { name: `Add to cart: ${expected[0]!.title}` })).toBeVisible(); // one option: adds at once (F4a)
  // The one query sent: the words, the default sort, page 1 of 24.
  expect(calls).toEqual([{ q: "aurasound", sort: "featured", page: "1", pageSize: "24" }]);

  // The Vendora AI band: an idea is asked at once, about what was searched for.
  const ai = await fakeAi(page);
  await page.getByRole("region", { name: "Vendora AI" }).getByRole("button", { name: "For a runner" }).click();
  await expect(page.getByRole("dialog", { name: "Vendora AI" })).toBeVisible();
  await expect.poll(() => ai.asked.map((a) => a.question)).toEqual(["Which “aurasound” products would you pick for a runner?"]);
  await page.keyboard.press("Escape");

  await noSideways(page);
  await expectNoSeriousA11yProblems(page, "search results");
});

test("desktop filters: each change searches at once, shows as a chip, and Back undoes it", async ({ page }, info) => {
  test.skip(phone(info), "the filter panel is desktop's; phones use the sheet");
  const calls: SearchCall[] = [];
  await fakeSearch(page, { calls });
  await page.goto("/search");
  await expect(cards(page)).toHaveCount(24);
  await expect(page.getByRole("heading", { level: 1, name: "All products" })).toBeVisible();

  // A category, then a sub-category under it: the sub-category takes the parent's place.
  await panel(page).getByRole("checkbox", { name: /^Home & Kitchen \(/ }).check();
  await expect(page).toHaveURL(/\/search\?category=home-kitchen$/);
  await expect(page.getByRole("heading", { level: 1, name: "Home & Kitchen" })).toBeVisible();
  await expect(chipsRow(page).getByRole("button", { name: "Remove filter: Home & Kitchen" })).toBeVisible();
  await panel(page).getByRole("checkbox", { name: /^Lighting \(/ }).check();
  await expect(page).toHaveURL(/\/search\?category=lighting$/);
  const homeKitchen = panel(page).getByRole("checkbox", { name: /^Home & Kitchen \(/ });
  await expect(homeKitchen).not.toBeChecked();
  expect(await homeKitchen.evaluate((el: HTMLInputElement) => el.indeterminate)).toBe(true); // partly ticked
  await expect(cards(page)).toHaveCount(CATALOG.filter((c) => c.category === "lighting").length);

  // A price nobody matches: the filtered "no results", with a way out; the panel stays.
  await panel(page).getByRole("button", { name: "Under ₱1,000" }).click();
  await expect(page).toHaveURL(/\/search\?category=lighting&max=1000$/);
  await expect(page.getByRole("heading", { level: 2, name: "No products match these filters" })).toBeVisible();
  await expect(page.getByRole("button", { name: "clear all filters" })).toBeVisible();
  await expect(panel(page)).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/search\?category=lighting$/);
  await expect(cards(page).first()).toBeVisible();

  // Rating and free delivery.
  await panel(page).getByRole("radio", { name: "4 stars & up" }).check();
  await expect(page).toHaveURL(/rating=4/);
  await panel(page).getByRole("checkbox", { name: "Free delivery" }).check();
  await expect(page).toHaveURL(/\/search\?category=lighting&rating=4&freeDelivery=true$/);
  await expect(chipsRow(page).getByRole("button")).toHaveText(["Lighting", "4★ & up", "Free delivery"]);

  // Removing a chip removes just that filter.
  await chipsRow(page).getByRole("button", { name: "Remove filter: Lighting" }).click();
  await expect(page).toHaveURL(/\/search\?rating=4&freeDelivery=true$/);
  const expected = CATALOG.filter((c) => c.ratingAvg >= 4 && c.freeDelivery);
  await expect(status(page)).toContainText(`${expected.length} results`);

  // Sort: the menu's six sorts; the cards come cheapest first.
  await page.getByRole("button", { name: "Sort by: Featured" }).click();
  await expect(page.getByRole("menuitemradio")).toHaveText(["Featured", "Best selling", "Newest", "Price: low to high", "Price: high to low", "Top rated"]);
  await page.getByRole("menuitemradio", { name: "Price: low to high" }).click();
  await expect(page).toHaveURL(/sort=price_asc/);
  await expect(page.getByRole("button", { name: "Sort by: Price: low to high" })).toBeFocused(); // focus back on the menu's button
  await expect.poll(() => pesos(page)).toEqual([...expected].sort((a, b) => a.priceCentavos - b.priceCentavos).slice(0, 24).map((c) => c.priceCentavos / 100));

  // Clear all keeps the sort (and the words, if any).
  await panel(page).getByRole("button", { name: "Clear all" }).click();
  await expect(page).toHaveURL(/\/search\?sort=price_asc$/);
  await expect(chipsRow(page)).toHaveCount(0);
  await expect(page.getByText("We couldn't load these results")).toHaveCount(0); // the fake refuses bad queries: none was sent
  expect(calls.every((c) => c.pageSize === "24")).toBe(true);
});

test("desktop price: the boxes, the slider and the quick ranges agree", async ({ page }, info) => {
  test.skip(phone(info), "the price boxes and slider are in desktop's panel");
  const calls: SearchCall[] = [];
  await fakeSearch(page, { calls });
  await page.goto("/search?category=electronics");
  const max = panel(page).getByRole("textbox", { name: "Maximum price, in pesos" });
  const min = panel(page).getByRole("textbox", { name: "Minimum price, in pesos" });
  await max.fill("2500");
  await max.press("Enter");
  await expect(page).toHaveURL(/\/search\?category=electronics&max=2500$/);
  await expect(panel(page).getByRole("textbox", { name: "Maximum price, in pesos" })).toHaveValue("2,500");
  await expect(chipsRow(page).getByRole("button", { name: "Remove filter: Under ₱2,500" })).toBeVisible();

  await min.fill("1000");
  await min.press("Tab"); // leaving the box searches too
  await expect(page).toHaveURL(/\/search\?category=electronics&min=1000&max=2500$/);
  await expect(panel(page).getByRole("button", { name: "₱1,000–₱2,500" })).toHaveAttribute("aria-pressed", "true");
  expect(calls.at(-1)).toMatchObject({ minPrice: "100000", maxPrice: "250000" });
  await expect.poll(() => pesos(page)).toEqual(CATALOG.filter((c) => ["headphones", "speakers", "wearables"].includes(c.category) && c.priceCentavos >= 100_000 && c.priceCentavos <= 250_000).map((c) => c.priceCentavos / 100));

  // The slider: End takes the maximum handle to the top, which means "no maximum".
  const top = panel(page).getByRole("slider", { name: "Maximum price" });
  await expect(top).toHaveAttribute("aria-valuetext", "₱2,500");
  await top.focus();
  await page.keyboard.press("End");
  await expect(page).toHaveURL(/\/search\?category=electronics&min=1000$/);
  await expect(chipsRow(page).getByRole("button", { name: "Remove filter: ₱1,000+" })).toBeVisible();

  // A minimum above the maximum is swapped rather than refused.
  await panel(page).getByRole("textbox", { name: "Maximum price, in pesos" }).fill("500");
  await panel(page).getByRole("textbox", { name: "Maximum price, in pesos" }).press("Enter");
  await expect(page).toHaveURL(/\/search\?category=electronics&min=500&max=1000$/);

  // Removing the price chip empties the boxes too.
  await chipsRow(page).getByRole("button", { name: "Remove filter: ₱500–₱1,000" }).click();
  await expect(page).toHaveURL(/\/search\?category=electronics$/);
  await expect(min).toHaveValue("");
  await expect(max).toHaveValue("");
});

test("desktop page numbers: 1 2 3, Previous and Next, and the keyboard continues from the heading", async ({ page }, info) => {
  test.skip(phone(info), "phones use Load more");
  await fakeSearch(page);
  await page.goto("/search");
  const pages = page.getByRole("navigation", { name: "Pages" });
  await expect(pages.getByRole("link")).toHaveText(["1", "2", "3", "Next"]);
  await expect(pages.getByRole("link", { name: "Page 1" })).toHaveAttribute("aria-current", "page");
  await expect(pages.getByRole("link", { name: "Previous" })).toHaveCount(0); // not a link on page 1

  await page.mouse.wheel(0, 4000);
  await pages.getByRole("link", { name: "Page 2" }).click();
  await expect(page).toHaveURL(/\/search\?page=2$/);
  await expect(cards(page).first().getByRole("heading")).toHaveText(CATALOG[24]!.title);
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(200);

  await pages.getByRole("link", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/search\?page=3$/);
  await expect(cards(page)).toHaveCount(12);
  await expect(pages.getByRole("link", { name: "Next" })).toHaveCount(0);
  await expect(pages.getByRole("link", { name: "Previous" })).toHaveAttribute("href", "/search?page=2");

  // A page past the end (an old link): the last page instead of an empty one.
  await page.goto("/search?page=9");
  await expect(page).toHaveURL(/\/search\?page=3$/);
  await expect(cards(page)).toHaveCount(12);
});

test("phone and tablet Filters sheet: choices count live, and nothing changes until Show N results", async ({ page }, info) => {
  if (!phone(info)) await page.setViewportSize({ width: 768, height: 1024 }); // tablets use the sheet too
  await fakeSearch(page);
  await page.goto("/search");
  await expect(status(page)).toHaveText("60 results");
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Filters" });
  await expect(sheet.getByRole("button", { name: "Show 60 results" })).toBeVisible();
  await expect(sheet.getByRole("heading", { level: 3 })).toHaveText(["Sort by", "Category", "Price", "Customer rating", "Seller", "Delivery"]);
  await expect(sheet.getByText(/Verified sellers only|Get it by tomorrow/)).toHaveCount(0); // left out (M4)
  await expectNoSeriousA11yProblems(page, "filters sheet");

  await sheet.getByRole("button", { name: "Under ₱1,000" }).click();
  const cheap = CATALOG.filter((c) => c.priceCentavos <= 100_000);
  await expect(sheet.getByRole("button", { name: `Show ${cheap.length} ${cheap.length === 1 ? "result" : "results"}` })).toBeVisible();
  await sheet.getByRole("checkbox", { name: /^Beauty \(/ }).check();
  await expect(sheet.getByRole("checkbox", { name: /^Skincare \(/ })).toBeVisible(); // its sub-categories
  await sheet.getByRole("button", { name: "Top rated" }).click();
  await expect(page).toHaveURL(/\/search$/); // still a draft
  await sheet.getByRole("button", { name: /^Show \d+ results?$/ }).click();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/\/search\?category=beauty&max=1000&sort=top_rated$/);
  await expect(page.getByRole("button", { name: "Filters · 2" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sort: Top rated" })).toBeVisible();
  await expect(chipsRow(page).getByRole("button")).toHaveText(["Under ₱1,000", "Beauty"]);

  // Closing without "Show" keeps what was there.
  await page.getByRole("button", { name: "Filters · 2" }).click();
  await sheet.getByRole("button", { name: "4★ & up" }).click();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/search\?category=beauty&max=1000&sort=top_rated$/);

  // Clear all in the sheet, then Show: every filter goes, the sort stays.
  await page.getByRole("button", { name: "Filters · 2" }).click();
  await sheet.getByRole("button", { name: "Clear all" }).click();
  await sheet.getByRole("button", { name: "Show 60 results" }).click();
  await expect(page).toHaveURL(/\/search\?sort=top_rated$/);
  await expect(page.getByRole("button", { name: "Filters", exact: true })).toBeVisible();
  await noSideways(page);
});

test("phones: Load more adds the next 24 under them and keeps them after visiting a product", async ({ page }, info) => {
  test.skip(!phone(info), "desktop and tablets use page numbers");
  const calls: SearchCall[] = [];
  await fakeSearch(page, { calls });
  await page.goto("/search");
  await expect(cards(page)).toHaveCount(24);
  await expect(page.getByText("Showing 24 of 60")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Pages" })).toHaveCount(0);
  const before = await page.evaluate(() => history.length);

  await page.getByRole("button", { name: "Load more" }).click();
  await expect(cards(page)).toHaveCount(48);
  await expect(page).toHaveURL(/\/search\?page=2$/);
  expect(await page.evaluate(() => history.length)).toBe(before); // replaced, so Back leaves the search
  await expect(page.getByRole("link", { name: CATALOG[24]!.title })).toBeFocused(); // the first new product

  await page.getByRole("link", { name: CATALOG[30]!.title }).click();
  await expect(page).toHaveURL(new RegExp(`/products/${CATALOG[30]!.id}$`));
  await page.goBack();
  await expect(page).toHaveURL(/\/search\?page=2$/);
  await expect(cards(page)).toHaveCount(48);

  await page.getByRole("button", { name: "Load more" }).click();
  await expect(cards(page)).toHaveCount(60);
  await expect(page.getByText("Showing 60 of 60")).toBeVisible();
  await expect(page.getByRole("button", { name: "Load more" })).toHaveCount(0);
  await expect(cards(page).last().getByText("Sold out")).toBeVisible(); // shown on phones' compact cards too

  // ?page=50 on a 3-page search asks for 3 pages, not 50.
  calls.length = 0;
  await page.goto("/search?page=50&q=set");
  await expect(cards(page).first()).toBeVisible();
  await expect.poll(() => calls.length).toBeGreaterThan(0);
  expect(Math.max(...calls.map((c) => Number(c.page)))).toBeLessThanOrEqual(3);
});

test("tablets (768): the toolbar and sheet like phones, three cards a row and page numbers (Figma)", async ({ page }, info) => {
  test.skip(phone(info), "a tablet-sized window on the desktop project");
  await page.setViewportSize({ width: 768, height: 1024 });
  await fakeSearch(page);
  await page.goto("/search");
  await expect(panel(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "Filters", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sort: Featured" })).toBeVisible();
  const tops = await cards(page).evaluateAll((els) => els.slice(0, 4).map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(tops[0]).toBe(tops[1]);
  expect(tops[1]).toBe(tops[2]);
  expect(tops[3]).toBeGreaterThan(tops[0]!);
  await expect(page.getByRole("navigation", { name: "Pages" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Load more" })).toHaveCount(0);
  await noSideways(page);
});

test("a sub-category link (the 404's Headphones) opens ticked under its category", async ({ page }, info) => {
  test.skip(phone(info), "checked in desktop's panel");
  await fakeSearch(page);
  await page.goto("/search?category=headphones");
  await expect(page.getByRole("heading", { level: 1, name: "Headphones" })).toBeVisible();
  await expect(panel(page).getByRole("checkbox", { name: /^Headphones \(/ })).toBeChecked();
  expect(await panel(page).getByRole("checkbox", { name: /^Electronics \(/ }).evaluate((el: HTMLInputElement) => el.indeterminate)).toBe(true);
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toHaveText(/Home\s*Headphones/);
  // Ticking the category widens back to all of it.
  await panel(page).getByRole("checkbox", { name: /^Electronics \(/ }).check();
  await expect(page).toHaveURL(/\/search\?category=electronics$/);
});

test("a ticked seller with nothing for these words keeps its real name in the list and the chip", async ({ page }, info) => {
  test.skip(phone(info), "checked in desktop's panel");
  // The API now always sends the ticked sellers; before, Hearth & Home dropped out and showed as "Hearth Home".
  await fakeSearch(page);
  await page.goto("/search?q=serum&store=hearth-home");
  await expect(page.getByRole("heading", { level: 2, name: "No results for “serum”" })).toBeVisible();
  await expect(page.getByRole("button", { name: "clear all filters" })).toBeVisible();
  // No similar spellings there either, so no "Showing similar results" above "No results" (the API's rule).
  await expect(page.getByText(/No exact matches|Showing similar results/)).toHaveCount(0);
  const ticked = panel(page).getByRole("checkbox", { name: "Hearth & Home (0)" });
  await expect(ticked).toBeChecked();
  await expect(chipsRow(page).getByRole("button", { name: "Remove filter: Hearth & Home" })).toBeVisible();
  await expect(page.getByText(/Hearth Home/)).toHaveCount(0);
  // Unticking it brings the serums back. A click, not uncheck(): uncheck() reads the box again afterwards, but with no
  // serums Hearth & Home leaves the list as soon as the results arrive (so it sometimes waited for a box that was gone).
  await ticked.click();
  await expect(page).toHaveURL(/\/search\?q=serum$/);
  await expect(cards(page).first()).toContainText("Serum");
});

test("a misspelling shows similar results with a note (approved, not in Figma)", async ({ page }) => {
  await fakeSearch(page);
  await page.goto("/search?q=hedphones");
  await expect(page.getByText("No exact matches for “hedphones”. Showing similar results.")).toBeVisible();
  await expect(cards(page).first()).toContainText("Headphones");
  // A seller with no similar spellings either: just "No results", without the note above it.
  await page.goto("/search?q=hedphones&store=glow-lab");
  await expect(page.getByRole("heading", { level: 2, name: "No results for “hedphones”" })).toBeVisible();
  await expect(page.getByText(/No exact matches|Showing similar results/)).toHaveCount(0);
});

test("no results: Figma's tips and Vendora AI, on phones and desktop", async ({ page }) => {
  await fakeSearch(page);
  await page.goto("/search?q=zzzz");
  await expect(page.getByRole("heading", { level: 1, name: "No results for “zzzz”" })).toBeVisible();
  await expect(page).toHaveTitle("No results for “zzzz” · Vendora");
  await expect(page.getByText("Check the spelling")).toBeVisible();
  await expect(page.getByRole("region", { name: "Vendora AI" })).toHaveCount(0); // no AI band for 0 results
  await expect(page.getByRole("button", { name: /^Filters/ })).toHaveCount(0);
  await expectNoSeriousA11yProblems(page, "no results");
  const ai = await fakeAi(page);
  await page.getByRole("button", { name: "Find close matches" }).click();
  await expect(page.getByRole("dialog", { name: "Vendora AI" })).toBeVisible();
  await expect.poll(() => ai.asked.map((a) => a.question)).toEqual(["I searched for “zzzz” and found nothing. What's the closest you have?"]);
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Browse all products" }).click();
  await expect(page).toHaveURL(/\/search$/);
  await expect(cards(page).first()).toBeVisible();
});

test("results can't load: Try again; and an address the API would refuse is tidied, not sent", async ({ page }) => {
  let broken = true;
  const calls: SearchCall[] = [];
  const search = searchHandler(calls);
  await fakeSearch(page, { extra: { "GET /api/v1/products": (r) => (broken ? json(r, 500, { error: { code: "INTERNAL", message: "Something went wrong." } }) : search(r)) } });
  await page.goto("/search?sort=cheapest&rating=9&min=abc&category=Bad%20Slug&page=0");
  await expect(page.getByText("We couldn't load these results")).toBeVisible();
  broken = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(cards(page).first()).toBeVisible();
  expect(calls.at(-1)).toEqual({ sort: "featured", page: "1", pageSize: "24" });
});
