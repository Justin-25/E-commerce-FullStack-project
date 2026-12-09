import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { NOW } from "./catalogData";
import { json } from "./fakeApi";
import { expectCardsLinedUp } from "./cardRows";
import { MISSING_ID, ORDERS, PRODUCT, RELATED, SIMPLE, fakeProduct, type ReviewCall } from "./fakeProduct";

// F3c: the Product page (Figma "Product Detail": desktop 1440, phone 390) and "Report Listing Modal". The fake API answers
// like the real one (fakeProduct.ts): the product, its reviews (23, filtered, sorted and paged), related products and
// the shopper's orders.

const phone = (info: { project: { name: string } }) => info.project.name === "phone";
const main = (page: Page) => page.getByRole("main");
const URL_ = `/products/${PRODUCT.id}`;
const [BLACK, SAND, SILVER] = PRODUCT.variants;
const reviewCards = (page: Page) => main(page).getByRole("article").filter({ has: page.getByText("Verified purchase") });
const optionLabel = (page: Page, name: RegExp) => main(page).locator("label").filter({ hasText: name });

test("the product page shows Figma's parts, every link goes where it says, and its buy row", async ({ page }, info) => {
  const missing: string[] = [];
  page.on("response", (r) => {
    if (r.url().includes("/images/") && r.status() >= 400) missing.push(r.url());
  });
  await page.clock.setFixedTime(NOW); // the demo deal is still on (its countdown stands still)
  await fakeProduct(page);
  await page.goto(URL_);
  await expect(page).toHaveTitle(`${PRODUCT.title} · Vendora`);
  await expect(page.getByRole("heading", { level: 1, name: PRODUCT.title })).toBeVisible();

  if (!phone(info)) {
    const crumbs = main(page).getByRole("navigation", { name: "Breadcrumb" });
    await expect(crumbs.getByRole("link", { name: "Electronics" })).toHaveAttribute("href", "/search?category=electronics");
    await expect(crumbs.getByRole("link", { name: "Headphones" })).toHaveAttribute("href", "/search?category=headphones");
  }
  await expect(main(page).getByRole("link", { name: phone(info) ? /^SoundCraft Audio/ : /^Visit the SoundCraft Audio store/ })).toHaveAttribute("href", "/stores/soundcraft-audio");
  await expect(main(page).getByRole("img", { name: "Rated 4.6 out of 5, 23 ratings" }).first()).toBeVisible();
  await expect(main(page).getByText("10K+ bought in past month")).toBeVisible(); // Figma's text, kept on purpose

  // The price of the option shown (the first in stock), its deal and the countdown.
  await expect(main(page).getByText("Now ₱7,499")).toBeVisible();
  await expect(main(page).getByText("was ₱9,999")).toBeVisible();
  await expect(main(page).getByText("Save ₱2,500")).toBeVisible();
  await expect(main(page).getByText("-25% deal")).toBeVisible();
  await expect(main(page).getByText(/^Deal ends in \d\d:\d\d:\d\d$/)).toBeVisible();
  await expect(main(page).getByRole("group", { name: "Color: Midnight Black" })).toBeVisible();
  await expect(main(page).getByRole("radio", { name: "Midnight Black" })).toBeChecked();
  await expect(main(page).getByText("In stock", { exact: true })).toBeVisible();

  const delivery = main(page).getByRole("list", { name: "Delivery and returns" });
  await expect(delivery.getByText("Free delivery")).toBeVisible();
  await expect(delivery.getByText("Arrives in 2–5 days")).toBeVisible();
  await expect(delivery.getByText("Free 30-day returns")).toBeVisible();
  await expect(delivery.getByText(phone(info) ? "Buyer protection on every order" : "Vendora buyer protection")).toBeVisible();

  const seller = main(page).getByRole("region", { name: "Seller" });
  await expect(seller.getByText("Sold by SoundCraft Audio")).toBeVisible();
  await expect(seller.getByText("★ 4.9 · 98% positive · Ships from Manila")).toBeVisible();
  await expect(seller.getByRole("link", { name: "Visit store" })).toHaveAttribute("href", "/stores/soundcraft-audio");

  // The buy row (Figma): Add to cart and Buy now (desktops with the quantity, phones in the bar). Buy now: checkout.spec.ts.
  await expect(main(page).getByRole("button", { name: `Add to cart: ${PRODUCT.title}` })).toBeVisible();
  await expect(main(page).getByRole("group", { name: `Quantity of ${PRODUCT.title}` })).toHaveCount(phone(info) ? 0 : 1);
  await expect(main(page).getByRole("button", { name: "Buy now", exact: true })).toBeVisible();

  // Customers also bought: five on desktop, all of them in a row that scrolls on phones; See all opens the category.
  const related = main(page).getByRole("region", { name: "Customers also bought" });
  await related.scrollIntoViewIfNeeded();
  await expect(related.getByRole("link", { name: "See all" })).toHaveAttribute("href", "/search?category=headphones");
  await expect(related.getByRole("article").filter({ visible: true })).toHaveCount(phone(info) ? RELATED.length : 5);
  await expect(related.getByRole("link", { name: RELATED[0]!.title })).toHaveAttribute("href", `/products/${RELATED[0]!.id}`);

  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await expectNoSeriousA11yProblems(page, "product page");
  expect(missing).toEqual([]);
});

test("Ask about this product: the ideas and the question box open Vendora AI (its message until F5)", async ({ page }) => {
  await fakeProduct(page);
  await page.goto(URL_);
  const ask = main(page).getByRole("region", { name: "Ask about this product" });
  await ask.getByRole("button", { name: "What do buyers say?" }).click();
  await expect(page.getByRole("dialog", { name: "Vendora AI is on its way" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await ask.getByRole("textbox", { name: "Ask about this product" }).fill("Is it good for long flights?");
  await ask.getByRole("textbox", { name: "Ask about this product" }).press("Enter");
  await expect(page.getByRole("dialog", { name: "Vendora AI is on its way" })).toBeVisible();
});

test("the deal counts down, and when it ends the page asks again and shows the normal price", async ({ page }) => {
  const calls: string[] = [];
  let dealOver = false;
  await page.clock.install({ time: new Date(NOW.getTime() - 60_000) });
  await page.clock.pauseAt(NOW);
  await fakeProduct(page, {
    calls,
    extra: {
      [`GET /api/v1/products/${PRODUCT.id}`]: (r) => {
        calls.push("GET product");
        const variants = dealOver ? [{ ...BLACK, priceCentavos: 999_900, compareAtCentavos: null, saleEndsAt: null, savingsCentavos: 0, savingsPercent: 0 }, SAND, SILVER] : PRODUCT.variants;
        return json(r, 200, { product: { ...PRODUCT, variants } });
      }
    }
  });
  const loaded = page.waitForResponse((r) => r.url().endsWith(`/api/v1/products/${PRODUCT.id}`));
  await page.goto(URL_);
  await loaded;
  await page.clock.runFor(100); // the data library hands answers to the page on a timer
  await expect(main(page).getByText("Deal ends in 08:42:19")).toBeVisible();
  await page.clock.runFor(2000);
  await expect(main(page).getByText("Deal ends in 08:42:17")).toBeVisible();

  dealOver = true;
  await page.clock.fastForward((8 * 3600 + 42 * 60 + 18) * 1000);
  await expect(main(page).getByText("Deal ending now")).toBeVisible();
  await page.clock.runFor(2000); // a moment later the page asks for the product again
  await expect.poll(() => calls.filter((c) => c === "GET product").length).toBe(2);
  await page.clock.runFor(100);
  await expect(main(page).getByText("Price ₱9,999")).toBeVisible();
  await expect(main(page).getByText(/Deal end/)).toHaveCount(0);
  await expect(main(page).getByText(/^Save /)).toHaveCount(0);
});

test("options: each shows its own price and stock, the address keeps the choice, and a link with it opens that option", async ({ page }) => {
  await fakeProduct(page);
  await page.goto(URL_);
  await expect(main(page).getByRole("radio", { name: "Midnight Black" })).toBeChecked();

  await optionLabel(page, /^Sand$/).click();
  await expect(main(page).getByRole("radio", { name: "Sand" })).toBeChecked();
  await expect(page).toHaveURL(new RegExp(`\\?variant=${SAND!.id}$`));
  await expect(main(page).getByRole("group", { name: "Color: Sand" })).toBeVisible();
  await expect(main(page).getByText("Price ₱7,999")).toBeVisible();
  await expect(main(page).getByText("Only 3 left")).toBeVisible();
  await expect(main(page).getByText(/Deal ends/)).toHaveCount(0); // Sand isn't on sale
  await expect(main(page).getByText("-25% deal")).toHaveCount(0);

  // Arrow keys move between the options (real radio buttons); the sold-out one says so.
  await main(page).getByRole("radio", { name: "Sand" }).press("ArrowRight");
  await expect(main(page).getByRole("radio", { name: "Silver Sold out" })).toBeChecked();
  await expect(main(page).getByText("Sold out", { exact: true }).last()).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`\\?variant=${SILVER!.id}$`));

  // The choice replaced the address (Back leaves the product instead of stepping through options)…
  await page.reload();
  await expect(main(page).getByRole("radio", { name: "Silver Sold out" })).toBeChecked();
  // …and a link to an option that isn't this product's shows the first in stock.
  await page.goto(`${URL_}?variant=${SIMPLE.variants[0]!.id}`);
  await expect(main(page).getByRole("radio", { name: "Midnight Black" })).toBeChecked();
});

test("photos: desktop has thumbnails with +4; phones swipe through them with 1 / 7", async ({ page }, info) => {
  await fakeProduct(page);
  await page.goto(URL_);
  if (!phone(info)) {
    const thumbs = main(page).getByRole("list", { name: "Photos" });
    await expect(thumbs.getByRole("button", { name: /^Photo \d of 7$/ })).toHaveCount(3);
    await expect(thumbs.getByRole("button", { name: "+4 more photos" })).toBeVisible();
    await expect(main(page).getByRole("img", { name: PRODUCT.images[0]!.alt })).toBeVisible();
    await thumbs.getByRole("button", { name: "Photo 3 of 7" }).click();
    await expect(main(page).getByRole("img", { name: PRODUCT.images[2]!.alt })).toBeVisible();
    await expect(thumbs.getByRole("button", { name: "Photo 3 of 7" })).toHaveAttribute("aria-current", "true");
    await thumbs.getByRole("button", { name: "+4 more photos" }).click();
    await expect(thumbs.getByRole("button", { name: /^Photo \d of 7$/ })).toHaveCount(7);
  } else {
    const strip = main(page).getByRole("list", { name: "Photos, 1 of 7" });
    await expect(strip).toBeVisible();
    await expect(main(page).getByText("1 / 7")).toBeVisible();
    await strip.evaluate((el) => el.scrollTo({ left: el.clientWidth * 2 }));
    await expect(main(page).getByRole("list", { name: "Photos, 3 of 7" })).toBeVisible();
    await expect(main(page).getByText("3 / 7")).toBeVisible();
  }
});

test("desktop: Overview, Specifications and Reviews tabs; reviews filter by stars, sort, and page with numbers", async ({ page }, info) => {
  test.skip(phone(info), "phones have sections that open instead of tabs (next test)");
  const reviewCalls: ReviewCall[] = [];
  await fakeProduct(page, { reviewCalls });
  await page.goto(URL_);
  await expect(page.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");

  const about = main(page).getByRole("region", { name: "About this item" });
  await expect(about.getByRole("listitem")).toHaveCount(4);
  await expect(about.getByText("Adaptive noise cancelling tunes itself to planes, trains and busy offices.")).toBeVisible();
  await expect(main(page).getByRole("table", { name: "Specifications" }).getByRole("row", { name: /Battery life/ })).toContainText("40 h · 32 h with ANC");
  const summary = main(page).getByRole("region", { name: "Customer reviews" });
  await expect(summary.getByText("23 global ratings")).toBeVisible();
  await expect(summary.getByRole("list", { name: "Ratings by stars" }).getByRole("listitem")).toHaveCount(5);
  await expect(summary.getByText("78%")).toBeVisible();
  await expect(reviewCards(page)).toHaveCount(2);
  await expect(reviewCards(page).first()).toContainText("Perfect for 14-hour flights");

  await main(page).getByRole("button", { name: "See all 23 reviews" }).click();
  await expect(page.getByRole("tab", { name: "Reviews (23)" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tab", { name: "Reviews (23)" })).toBeFocused();
  await expect(main(page).getByRole("heading", { name: "23 reviews" })).toBeVisible();
  await expect(reviewCards(page)).toHaveCount(10);

  // Page numbers: the next ten, and the keyboard continues from the top of the reviews.
  await main(page).getByRole("navigation", { name: "Review pages" }).getByRole("button", { name: "Page 2" }).click();
  await expect(reviewCards(page).first()).toContainText("Review number 11.");
  await expect(main(page).getByRole("heading", { name: "23 reviews" })).toBeFocused();
  await main(page).getByRole("navigation", { name: "Review pages" }).getByRole("button", { name: "Page 3" }).click();
  await expect(reviewCards(page)).toHaveCount(3);
  expect(reviewCalls.at(-1)).toEqual({ sort: "newest", page: "3" });

  // A star bar shows only those reviews (from page 1); the chip or the same bar shows all again. 2★ has none.
  const bars = main(page).getByRole("list", { name: "Show reviews with" });
  await expect(bars.getByRole("button", { name: /^2 star/ })).toBeDisabled();
  await bars.getByRole("button", { name: /^4 star/ }).click();
  await expect(bars.getByRole("button", { name: /^4 star/ })).toHaveAttribute("aria-pressed", "true");
  await expect(main(page).getByRole("heading", { name: "3 4-star reviews" })).toBeVisible();
  await expect(reviewCards(page)).toHaveCount(3);
  expect(reviewCalls.at(-1)).toEqual({ sort: "newest", page: "1", rating: "4" });
  await main(page).getByRole("button", { name: "Remove filter: 4 star" }).click();
  await expect(main(page).getByRole("heading", { name: "23 reviews" })).toBeVisible();

  // Sort: lowest first.
  await main(page).getByRole("button", { name: /Sort by: Newest/ }).click();
  await page.getByRole("menuitemradio", { name: "Lowest rated" }).click();
  await expect(reviewCards(page).first()).toContainText("Stopped charging after a week");
  expect(reviewCalls.at(-1)).toEqual({ sort: "lowest", page: "1" });

  await page.getByRole("tab", { name: "Specifications" }).click();
  await expect(main(page).getByRole("tabpanel").getByRole("row")).toHaveCount(PRODUCT.specs.length);
  await expectNoSeriousA11yProblems(page, "product specifications tab");
});

test("phones: About, Specifications and Reviews open and close; reviews filter by stars and Show more adds ten", async ({ page }, info) => {
  test.skip(!phone(info), "desktop has tabs instead (previous test)");
  await fakeProduct(page);
  await page.goto(URL_);
  const about = main(page).getByRole("button", { name: "About this item" });
  await expect(about).toHaveAttribute("aria-expanded", "false");
  await about.click();
  await expect(about).toHaveAttribute("aria-expanded", "true");
  await expect(main(page).getByText("Memory-foam ear cushions and a 254 g frame for all-day comfort.")).toBeVisible();
  await expect(main(page).getByRole("button", { name: "Specifications" })).toHaveAttribute("aria-expanded", "false");
  await expect(main(page).getByRole("button", { name: /^Reviews 4\.6 ★ · 23 ratings$/ })).toHaveAttribute("aria-expanded", "true");

  await expect(reviewCards(page)).toHaveCount(10);
  await expect(main(page).getByText("Showing 10 of 23")).toBeVisible();
  await main(page).getByRole("button", { name: "Show more reviews" }).click();
  await expect(reviewCards(page)).toHaveCount(20);
  await main(page).getByRole("button", { name: "Show more reviews" }).click();
  await expect(reviewCards(page)).toHaveCount(23);
  await expect(main(page).getByRole("button", { name: "Show more reviews" })).toHaveCount(0);

  await main(page).getByRole("list", { name: "Show reviews with" }).getByRole("button", { name: /^5 star/ }).click();
  await expect(main(page).getByRole("heading", { name: "18 5-star reviews" })).toBeVisible();
  await expect(reviewCards(page)).toHaveCount(10);
  await main(page).getByRole("button", { name: "Show more reviews" }).click();
  await expect(reviewCards(page)).toHaveCount(18);
  await expect(main(page).getByRole("button", { name: /Sort: Newest/ })).toBeVisible();
  await expectNoSeriousA11yProblems(page, "product page on a phone");
});

test("the heart asks signed-out shoppers to sign in and saves for signed-in ones; Share copies the link or opens the phone's share sheet", async ({ page, context }, info) => {
  await fakeProduct(page);
  await page.goto(URL_);
  await main(page).getByRole("button", { name: "Save to wishlist", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/sign-in\\?next=${encodeURIComponent(URL_)}$`));

  const saved = new Set<string>();
  await fakeProduct(page, {
    signedInAs: "CUSTOMER",
    extra: {
      "GET /api/v1/wishlist/ids": (r) => json(r, 200, { productIds: [...saved] }),
      [`PUT /api/v1/wishlist/${PRODUCT.id}`]: (r) => {
        saved.add(PRODUCT.id);
        return json(r, 200, { saved: true, count: saved.size });
      }
    }
  });
  if (phone(info)) {
    await page.addInitScript(() => {
      const shared: unknown[] = [];
      (window as unknown as { shared: unknown[] }).shared = shared;
      navigator.share = async (data?: ShareData) => void shared.push(data);
    });
  } else {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  }
  await page.goto(`${URL_}?variant=${SAND!.id}`);
  const heart = main(page).getByRole("button", { name: "Save to wishlist", exact: true });
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => [...saved]).toEqual([PRODUCT.id]); // the heart turns on before the save reaches the server

  await main(page).getByRole("button", { name: "Share" }).click();
  const link = `http://localhost:4173${URL_}?variant=${SAND!.id}`;
  if (phone(info)) {
    await expect.poll(() => page.evaluate(() => (window as unknown as { shared: unknown[] }).shared)).toEqual([{ title: PRODUCT.title, url: link }]);
  } else {
    await expect(main(page).getByRole("status").filter({ hasText: "Link copied" })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
  }
});

test("Report this listing: signed out it asks to sign in; signed in it sends the reason, note and order, then thanks", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await fakeProduct(page);
  await page.goto(URL_);
  await main(page).getByRole("button", { name: "Report this listing" }).click();
  await expect(page).toHaveURL(new RegExp(`/sign-in\\?next=${encodeURIComponent(URL_)}$`));

  const calls: string[] = [];
  const sent: unknown[] = [];
  await fakeProduct(page, {
    signedInAs: "CUSTOMER",
    calls,
    extra: {
      [`POST /api/v1/products/${PRODUCT.id}/report`]: (r) => {
        sent.push(r.request().postDataJSON());
        return json(r, 201, { reported: true });
      }
    }
  });
  await page.goto(URL_);
  const open = main(page).getByRole("button", { name: "Report this listing" });
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Report this listing" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Vendora's team reviews every report. The seller isn't told who reported it.")).toBeVisible();

  // The orders searched by this product's title: the placed one is offered, the unpaid one isn't.
  await expect.poll(() => calls).toContain(`GET orders q=${PRODUCT.title}`);
  const order = dialog.getByRole("combobox", { name: "Your order with this item (optional)" });
  await expect(order.getByRole("option")).toHaveText(["None", "VD-21288 · Nov 12"]);

  // A reason is needed; the error shows next to the reasons and nothing is sent.
  await dialog.getByRole("button", { name: "Send report" }).click();
  await expect(dialog.getByText("Choose a reason.")).toBeVisible();
  await expect(dialog.getByRole("radio", { name: /Counterfeit or fake/ })).toBeFocused();
  expect(sent).toEqual([]);

  await dialog.getByRole("radio", { name: /Counterfeit or fake/ }).check();
  await expect(dialog.getByText("Choose a reason.")).toHaveCount(0);
  await dialog.getByRole("textbox", { name: "Tell us more (optional)" }).fill("  The logo is printed wrong and the box says a different brand.  ");
  await order.selectOption({ label: "VD-21288 · Nov 12" });
  await dialog.getByRole("button", { name: "Send report" }).click();

  const thanks = page.getByRole("dialog", { name: "Thanks for your report" });
  await expect(thanks).toBeVisible();
  expect(sent).toEqual([{ reason: "COUNTERFEIT", message: "The logo is printed wrong and the box says a different brand.", orderId: ORDERS[0]!.id }]);
  await thanks.getByRole("button", { name: "OK" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(open).toBeFocused(); // the keyboard is back where it was
});

test("Report this listing: field errors stay next to the field, a failed send keeps what was typed, a refusal ends with a message", async ({ page }) => {
  let answer: "field" | "down" | "already" = "field";
  await page.clock.setFixedTime(NOW);
  await fakeProduct(page, {
    signedInAs: "CUSTOMER",
    extra: {
      [`POST /api/v1/products/${PRODUCT.id}/report`]: (r) => {
        if (answer === "field") return json(r, 400, { error: { code: "VALIDATION_ERROR", message: "Some fields are invalid", fields: [{ path: "orderId", message: "Choose one of your orders with this item." }] } });
        if (answer === "down") return json(r, 500, { error: { code: "INTERNAL", message: "Something went wrong. Please try again." } });
        return json(r, 409, { error: { code: "CONFLICT", message: "You've already reported this listing. We'll look into it.", details: { reason: "already_reported" } } });
      }
    }
  });
  await page.goto(URL_);
  await main(page).getByRole("button", { name: "Report this listing" }).click();
  const dialog = page.getByRole("dialog", { name: "Report this listing" });
  await dialog.getByRole("radio", { name: /Photos or description don't match/ }).check();
  await dialog.getByRole("textbox", { name: "Tell us more (optional)" }).fill("Smaller than shown.");
  await dialog.getByRole("combobox", { name: "Your order with this item (optional)" }).selectOption({ label: "VD-21288 · Nov 12" });

  await dialog.getByRole("button", { name: "Send report" }).click();
  await expect(dialog.getByText("Choose one of your orders with this item.")).toBeVisible();
  await expect(dialog.getByRole("combobox", { name: "Your order with this item (optional)" })).toHaveAttribute("aria-invalid", "true");

  answer = "down";
  await dialog.getByRole("button", { name: "Send report" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Your report wasn't sent");
  await expect(dialog.getByRole("textbox", { name: "Tell us more (optional)" })).toHaveValue("Smaller than shown.");

  answer = "already";
  await dialog.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByRole("dialog", { name: "You've already reported this listing" })).toBeVisible();
});

test("a Modal taller than the window can still be scrolled to its top (the Report form on a short screen)", async ({ page }, info) => {
  await page.setViewportSize({ width: phone(info) ? 412 : 1024, height: 560 });
  await fakeProduct(page, { signedInAs: "CUSTOMER" });
  await page.goto(URL_);
  await main(page).getByRole("button", { name: "Report this listing" }).click();
  const title = page.getByRole("dialog").getByRole("heading", { name: "Report this listing" });
  await expect(title).toBeVisible();
  // Scroll the backdrop to its very top: the title must be on screen, not cut off above it.
  await page.locator(".vd-overlay").evaluate((el) => el.scrollTo({ top: 0 }));
  const box = await title.boundingBox();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  // …and the buttons at the bottom can be reached too.
  await page.getByRole("dialog").getByRole("button", { name: "Send report" }).scrollIntoViewIfNeeded();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Send report" })).toBeInViewport();
});

test("a plain listing: one option, no deal, the delivery fee and Express, no ratings or reviews yet, nothing related", async ({ page }, info) => {
  await fakeProduct(page);
  await page.goto(`/products/${SIMPLE.id}`);
  await expect(page.getByRole("heading", { level: 1, name: SIMPLE.title })).toBeVisible();
  await expect(main(page).getByRole("radio")).toHaveCount(0); // nothing to choose
  await expect(main(page).getByText("Price ₱799")).toBeVisible();
  await expect(main(page).getByText(/Deal ends|deal$/)).toHaveCount(0);
  await expect(main(page).getByText("No ratings yet")).toBeVisible();
  const delivery = main(page).getByRole("list", { name: "Delivery and returns" });
  await expect(delivery.getByText("Delivery ₱49")).toBeVisible();
  await expect(delivery.getByText("Free on orders over ₱999 · arrives in 2–5 days")).toBeVisible();
  await expect(delivery.getByText("Express delivery ₱129")).toBeVisible();
  await expect(delivery.getByText("Arrives in 1–2 days")).toBeVisible();
  if (!phone(info)) {
    await expect(main(page).getByRole("list", { name: "Photos" })).toHaveCount(0); // one photo: no thumbnails
    await expect(main(page).getByText("Answers use this product's details and specs.")).toBeVisible();
    await expect(main(page).getByText("The seller hasn't listed specifications.")).toBeVisible();
  } else {
    await expect(main(page).getByText("1 / 1")).toHaveCount(0);
    await main(page).getByRole("button", { name: "Specifications" }).click();
    await expect(main(page).getByText("The seller hasn't listed specifications.")).toBeVisible();
  }
  await expect(main(page).getByText("No reviews yet").first()).toBeVisible();
  await expect(main(page).getByRole("region", { name: "Customers also bought" })).toHaveCount(0);
});

test("a product that doesn't exist, or a broken link, shows We couldn't find that product; a failed load can be tried again", async ({ page }) => {
  const calls = await fakeProduct(page);
  await page.goto(`/products/${MISSING_ID}`);
  await expect(page.getByRole("heading", { level: 1, name: "We couldn't find that product" })).toBeVisible();
  await expect(page).toHaveTitle("Product not found · Vendora");
  await expect(main(page).getByRole("link", { name: "Go to homepage" })).toHaveAttribute("href", "/");

  await page.goto("/products/aurasound-pro");
  await expect(page.getByRole("heading", { level: 1, name: "We couldn't find that product" })).toBeVisible();
  expect(calls.filter((c) => c.includes("/products/aurasound-pro"))).toEqual([]); // not even asked: it can't be a product id

  let broken = true;
  await fakeProduct(page, { extra: { [`GET /api/v1/products/${PRODUCT.id}`]: (r) => (broken ? json(r, 500, { error: { code: "INTERNAL", message: "Something went wrong." } }) : json(r, 200, { product: PRODUCT })) } });
  await page.goto(URL_);
  await expect(main(page).getByText("We couldn't load this product")).toBeVisible({ timeout: 15_000 }); // after the data library's two retries
  broken = false;
  await main(page).getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { level: 1, name: PRODUCT.title })).toBeVisible();
});

test("another product starts fresh, even one already loaded (Back): no tab, filter or open section carried over", async ({ page }, info) => {
  await fakeProduct(page);
  await page.goto(URL_);
  if (!phone(info)) {
    await page.getByRole("tab", { name: "Reviews (23)" }).click();
    await main(page).getByRole("list", { name: "Show reviews with" }).getByRole("button", { name: /^4 star/ }).click();
    await expect(main(page).getByRole("heading", { name: "3 4-star reviews" })).toBeVisible();
  }
  await main(page).getByRole("region", { name: "Customers also bought" }).getByRole("link", { name: SIMPLE.title }).click();
  await expect(page.getByRole("heading", { level: 1, name: SIMPLE.title })).toBeVisible();
  // Change something on this product, then go Back: the first product is already loaded, so it shows at once…
  if (!phone(info)) await page.getByRole("tab", { name: "Specifications" }).click();
  else await main(page).getByRole("button", { name: /^Reviews/ }).click(); // closed
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: PRODUCT.title })).toBeVisible();
  // …and as it starts: the Overview tab (phones: Reviews open), not what was chosen on the other product.
  if (!phone(info)) await expect(page.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
  else await expect(main(page).getByRole("button", { name: /^Reviews/ })).toHaveAttribute("aria-expanded", "true");
});

test("Customers also bought: the cards line up, also next to a product without reviews or Free delivery", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await fakeProduct(page);
  await page.goto(`/products/${PRODUCT.id}`);
  const related = main(page).getByRole("region", { name: "Customers also bought" });
  await related.scrollIntoViewIfNeeded();
  await expectCardsLinedUp(related.getByRole("article").filter({ visible: true }), "Customers also bought");
});
