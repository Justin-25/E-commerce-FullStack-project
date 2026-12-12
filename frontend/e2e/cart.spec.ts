import { expect, test, type Page, type Route } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { BEST_SELLERS, DEALS, NOW, variantIdOf } from "./catalogData";
import { fakeApi, json, user } from "./fakeApi";
import { FakeCart, fakeCart } from "./fakeCart";
import { FakeCheckout, fakeCheckout } from "./fakeCheckout";
import { fakeProduct, PRODUCT } from "./fakeProduct";
import { fakeWishlist, saved } from "./fakeWishlist";

// F4a: the Cart page (Figma "Cart — Desktop / Mobile"), "Add to cart" on cards and the Product page, the header's
// count, the browser's cart for guests and its merge at sign-in. The fake cart answers like the real API (fakeCart.ts).

const phone = (info: { project: { name: string } }) => info.project.name === "phone";
const main = (page: Page) => page.getByRole("main");

const AURA = DEALS[0]!;
const [BLACK, SAND, SILVER] = PRODUCT.variants.map((v) => v.id) as [string, string, string];
const SERUM = DEALS[4]!; // Glow Lab, ₱899 (was ₱1,199): ₱100 short of free delivery
const BOOM = BEST_SELLERS[3]!; // SoundCraft, ₱2,499 (was ₱2,999)
const BACKPACK = BEST_SELLERS[0]!; // Northbound, ₱4,499

const packages = (page: Page) => main(page).getByRole("region", { name: /^From / });
const pkg = (page: Page, store: string) => main(page).getByRole("region", { name: `From ${store}` });
const lines = (page: Page) => packages(page).getByRole("listitem");
const lineOf = (page: Page, title: string, option: string) => lines(page).filter({ hasText: title }).filter({ hasText: option });
const stepper = (page: Page, title: string, option: string) => main(page).getByRole("group", { name: `Quantity of ${title} (${option})` });
const summary = (page: Page) => main(page).getByRole("region", { name: "Order summary" });
const checkout = (page: Page, info: { project: { name: string } }) => main(page).getByRole("button", { name: phone(info) ? "Checkout" : "Proceed to checkout", exact: true });
const blocked = (page: Page) => main(page).getByRole("status").filter({ hasText: "before you can check out" }).filter({ visible: true });
/** The header's cart link (phones also have the tab bar's; the first visible one is the header's). */
const cartLink = (page: Page) => page.getByRole("link", { name: /^Cart(, \d+ items?)?$/ }).filter({ visible: true }).first();
const guestCart = (page: Page) => page.evaluate(() => localStorage.getItem("vendora.cart"));
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** The Product page's own button (Related cards have theirs too). */
const buy = (page: Page) => main(page).getByRole("button", { name: new RegExp(`^Add(ed)? to cart: ${escape(PRODUCT.title)}$`) });
const option = (page: Page, name: RegExp) => main(page).locator("label").filter({ hasText: name });
/** Nothing wider than the screen (e.g. the phone bar's button once pushed the page sideways). */
async function expectNoSideways(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
}

/** The account's cart, newest first (each line added at today's price). */
function seed(cart: FakeCart, items: [variantId: string, quantity: number][]) {
  cart.lines = items.map(([variantId, quantity]) => ({ variantId, quantity, priceAtAddCentavos: cart.option(variantId).priceCentavos }));
}

/** Signed out until the sign-in form is sent (then the header's asks answer like a signed-in shopper's). */
function signInLater() {
  let signedIn = false;
  return {
    "GET /api/v1/auth/me": (r: Route) => (signedIn ? json(r, 200, { user: user() }) : json(r, 401, { error: { code: "UNAUTHORIZED", message: "Please sign in to continue." } })),
    "POST /api/v1/auth/login": (r: Route) => {
      signedIn = true;
      return json(r, 200, { status: "signed_in", user: user(), csrfToken: "rotated-token" });
    },
    "GET /api/v1/wishlist/ids": (r: Route) => json(r, 200, { productIds: [] }),
    "GET /api/v1/addresses": (r: Route) => json(r, 200, { addresses: [] })
  };
}

async function signIn(page: Page) {
  await page.getByLabel("Email address").fill("maria.santos@example.com");
  await page.getByLabel("Password", { exact: true }).fill("correct horse battery");
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("the cart shows Figma's parts with the API's sums, and every link goes where it says", async ({ page }, info) => {
  await page.clock.setFixedTime(NOW);
  const office = { id: variantIdOf(900), label: "Office", fullName: "Maria Santos", phone: "+639175550142", region: "NCR", province: null, city: "Makati City", barangay: "Bel-Air", street: "9F, 123 Paseo de Roxas", postalCode: "1226", isDefault: true, createdAt: "2026-11-01T00:00:00.000Z" };
  await fakeApi(page, { signedInAs: "CUSTOMER", extra: { "GET /api/v1/addresses": (r) => json(r, 200, { addresses: [office] }) } });
  const cart = await fakeCart(page);
  await fakeCheckout(page, cart, new FakeCheckout(cart, () => NOW.getTime()));
  seed(cart, [
    [variantIdOf(5), 1],
    [BLACK, 1],
    [variantIdOf(14), 2]
  ]);
  await page.goto("/cart");
  await expect(page).toHaveTitle("Your cart · Vendora");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your cart");
  await expect(main(page).getByText(phone(info) ? "3 items · 2 sellers" : "3 items from 2 sellers", { exact: true })).toBeVisible();
  // The header: the count adds up the quantities; "Deliver to" is the default address.
  await expect(cartLink(page)).toHaveAccessibleName("Cart, 4 items");
  await expect(page.getByRole("banner").getByText(/Makati City 1226/).filter({ visible: true })).toBeVisible();

  // The free-delivery nudge names the store closest to ₱999.
  await expect(main(page).getByText(phone(info) ? "Add ₱100 from Glow Lab for free delivery" : "Add ₱100 more from Glow Lab to unlock free delivery", { exact: true })).toBeVisible();
  await expect(main(page).getByRole("progressbar", { name: "Towards free delivery from Glow Lab" })).toHaveAttribute("aria-valuenow", "90");

  // One package per store, in the order things were added; each says what its delivery costs.
  await expect(packages(page)).toHaveCount(2);
  await expect(packages(page).first()).toHaveAccessibleName("From Glow Lab");
  await expect(pkg(page, "Glow Lab").getByText("Delivery ₱49", { exact: true })).toBeVisible();
  await expect(pkg(page, "SoundCraft Audio").getByText("Free delivery", { exact: true })).toBeVisible();
  await expect(pkg(page, "Glow Lab").getByRole("link", { name: "Glow Lab Verified seller", exact: true })).toHaveAttribute("href", "/stores/glow-lab");
  await expect(pkg(page, "SoundCraft Audio").getByRole("heading", { level: 3 })).toHaveText([AURA.title, BOOM.title]);

  // The lines: option, stock, the price for the quantity (with the old price during a deal), links to the option.
  const boom = lineOf(page, BOOM.title, "Standard");
  await expect(boom.getByText("Standard · ₱2,499 each", { exact: true })).toBeVisible();
  await expect(boom.getByText("₱4,998", { exact: true })).toBeVisible();
  await expect(boom.getByText("was ₱5,998")).toBeVisible();
  await expect(stepper(page, BOOM.title, "Standard").locator("output")).toHaveText("2");
  const black = lineOf(page, AURA.title, "Midnight Black");
  await expect(black.getByText("In stock", { exact: true })).toHaveCount(phone(info) ? 0 : 1); // phones show only what needs attention (Figma)
  await expect(black.getByText("₱7,499", { exact: true })).toBeVisible();
  await expect(black.getByRole("link", { name: AURA.title })).toHaveAttribute("href", `/products/${AURA.id}?variant=${BLACK}`);
  await expect(main(page).getByRole("button", { name: `Remove ${AURA.title} (Midnight Black)` })).toBeVisible();
  // Phones (Figma): only the bin; desktops: "Save for later" too.
  await expect(main(page).getByRole("button", { name: `Save for later: ${AURA.title} (Midnight Black)` })).toHaveCount(phone(info) ? 0 : 1);

  // The summary: the API's sums (₱899 + ₱7,499 + 2 × ₱2,499; ₱49 for Glow Lab; ₱300 + ₱2,500 + 2 × ₱500 saved).
  const rows = ["Subtotal (4 items) ₱13,396", "Delivery ₱49", "You saved −₱3,800"];
  await expect(summary(page).locator("dl > div")).toHaveText(phone(info) ? rows : [...rows, "VAT (12%) Included", "Total ₱13,445"], { useInnerText: true });
  if (phone(info)) {
    await expect(main(page).getByText("₱13,445", { exact: true })).toBeVisible(); // the bar above the tabs
    await expect(main(page).getByText("Vendora buyer protection")).toBeHidden();
  } else {
    await expect(main(page).getByText("Secure checkout · Payments by PayMongo")).toBeVisible();
    await expect(main(page).getByText("Vendora buyer protection")).toBeVisible();
  }

  // Recommended for you: never what's in the cart; "See all" opens the cart's category.
  const recs = main(page).getByRole("region", { name: "Recommended for you" });
  await expect(recs.getByText("Based on your cart", { exact: true })).toBeVisible();
  await expect(recs.getByRole("link", { name: "See all" })).toHaveAttribute("href", "/search?category=electronics");
  await expect(recs.getByRole("article").getByRole("heading", { level: 3 })).toHaveText([0, 1, 2, 4, 5].map((i) => BEST_SELLERS[i]!.title));

  await expectNoSideways(page);
  await expectNoSeriousA11yProblems(page, "cart");

  // Checkout (F4b: checkout.spec.ts) opens with this cart.
  await checkout(page, info).click();
  await expect(page).toHaveURL(/\/checkout$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Checkout");
  await expect(page.getByText("₱13,445", { exact: true }).filter({ visible: true }).first()).toBeVisible();
});

test("quantities, removing, and lines that need attention before checkout", async ({ page }, info) => {
  await fakeApi(page, { signedInAs: "CUSTOMER" });
  const cart = await fakeCart(page);
  seed(cart, [
    [SAND, 5],
    [SILVER, 1],
    [variantIdOf(5), 1]
  ]);
  await page.goto("/cart");

  // Sand has 3 left and Silver none: checkout waits, and each line says what to do.
  await expect(blocked(page)).toHaveText("2 items need attention before you can check out.");
  await expect(checkout(page, info)).toBeDisabled();
  await expect(lineOf(page, AURA.title, "Sand").getByText("Only 3 left. Lower the quantity to check out.")).toBeVisible();
  await expect(lineOf(page, AURA.title, "Silver").getByText("Sold out. Remove it to check out.")).toBeVisible();
  await expect(stepper(page, AURA.title, "Silver")).toHaveCount(0);
  await expect(summary(page).locator("dl > div").first()).toHaveText("Subtotal (1 item) ₱899", { useInnerText: true });
  await expect(cartLink(page)).toHaveAccessibleName("Cart, 1 item"); // only what can be bought
  await expectNoSeriousA11yProblems(page, "cart with problems");

  // "−" goes straight to the 3 that are left (the API refuses 4 too).
  const sand = stepper(page, AURA.title, "Sand");
  await sand.getByRole("button", { name: "Decrease quantity" }).click();
  await expect(lineOf(page, AURA.title, "Sand").getByText("Only 3 left", { exact: true })).toBeVisible();
  await expect(sand.locator("output")).toHaveText("3");
  expect(cart.lines.find((l) => l.variantId === SAND)?.quantity).toBe(3);
  expect(cart.calls.filter((c) => c.startsWith("PATCH"))).toHaveLength(1);
  await expect(sand.getByRole("button", { name: "Increase quantity" })).toBeDisabled(); // no more than are left
  await expect(blocked(page)).toHaveText("1 item needs attention before you can check out.");

  // Remove the sold-out one: checkout opens.
  await main(page).getByRole("button", { name: `Remove ${AURA.title} (Silver)` }).click();
  await expect(lineOf(page, AURA.title, "Silver")).toHaveCount(0);
  await expect(blocked(page)).toHaveCount(0);
  await expect(checkout(page, info)).toBeEnabled();
  await expect(cartLink(page)).toHaveAccessibleName("Cart, 4 items");

  // Two quick clicks: both reach the API, in order, and the last one is what stays.
  const serum = stepper(page, SERUM.title, "Standard");
  await serum.getByRole("button", { name: "Increase quantity" }).click();
  await serum.getByRole("button", { name: "Increase quantity" }).click();
  await expect(cartLink(page)).toHaveAccessibleName("Cart, 6 items");
  await expect(serum.locator("output")).toHaveText("3");
  expect(cart.lines.find((l) => l.variantId === variantIdOf(5))?.quantity).toBe(3);

  // A refusal (someone else bought serums meanwhile) shows under the line; the line then shows the fresh stock.
  cart.option(variantIdOf(5)).stock = 3;
  await serum.getByRole("button", { name: "Increase quantity" }).click();
  await expect(lineOf(page, SERUM.title, "Standard").getByRole("alert")).toHaveText("Only 3 left.");
  await expect(serum.locator("output")).toHaveText("3");
  await expect(lineOf(page, SERUM.title, "Standard").getByText("Only 3 left", { exact: true })).toBeVisible();
});

test("a guest adds from cards and the Product page, changes the cart, then signs in to check out (the cart moves to the account)", async ({ page }, info) => {
  await fakeProduct(page, { extra: signInLater() });
  const cart = await fakeCart(page);
  await fakeCheckout(page, cart);
  await page.goto("/");

  // A one-option card adds at once: "Added", the count goes up, and it's kept in the browser (the API only shows it).
  const add = page.getByRole("button", { name: `Add to cart: ${BACKPACK.title}` }).filter({ visible: true }).first();
  await add.click();
  await expect(page.getByRole("button", { name: `Added to cart: ${BACKPACK.title}` }).filter({ visible: true })).toHaveText("Added");
  await expect(page.getByRole("status").filter({ hasText: "was added to your cart" }).first()).toHaveText(`${BACKPACK.title} was added to your cart.`);
  await expect(cartLink(page)).toHaveAccessibleName("Cart, 1 item");
  expect(JSON.parse((await guestCart(page)) ?? "[]")).toEqual([{ variantId: BACKPACK.onlyVariantId, quantity: 1 }]);
  expect(cart.calls.some((c) => c.startsWith("POST"))).toBe(false);
  // After about 2 seconds it can be added again.
  await expect(page.getByRole("button", { name: `Add to cart: ${BACKPACK.title}` }).filter({ visible: true })).toHaveText("Add to cart", { timeout: 4000 });
  // Several options: the card opens the product to choose one.
  await expect(page.getByRole("link", { name: `Choose options: ${AURA.title}` }).first()).toHaveAttribute("href", `/products/${AURA.id}`);

  // The Product page: Sand has 3 left.
  await page.goto(`/products/${PRODUCT.id}`);
  await option(page, /^Sand$/).click();
  if (phone(info)) {
    // Phones: the bar adds one at a time (Figma).
    await expect(main(page).getByRole("group", { name: /^Quantity of/ })).toHaveCount(0);
    for (const n of [2, 3, 4]) {
      await buy(page).click();
      await expect(cartLink(page)).toHaveAccessibleName(`Cart, ${n} items`);
    }
  } else {
    const quantity = main(page).getByRole("group", { name: `Quantity of ${PRODUCT.title}` });
    await quantity.getByRole("button", { name: "Increase quantity" }).click();
    await quantity.getByRole("button", { name: "Increase quantity" }).click();
    await expect(quantity.getByRole("button", { name: "Increase quantity" })).toBeDisabled(); // only 3 left
    await buy(page).click();
    await expect(cartLink(page)).toHaveAccessibleName("Cart, 4 items");
  }
  // One more is refused next to the button, in the API's words.
  await buy(page).click();
  await expect(main(page).getByRole("alert").filter({ visible: true })).toHaveText("Only 3 left, and 3 are already in your cart.");
  await expect(cartLink(page)).toHaveAccessibleName("Cart, 4 items");
  await option(page, /^Silver/).click();
  await expect(buy(page)).toBeDisabled();

  // The cart page (the browser's cart, newest first): change it.
  await cartLink(page).click();
  await expect(page).toHaveURL(/\/cart$/);
  await expect(packages(page)).toHaveCount(2);
  await expect(packages(page).first()).toHaveAccessibleName("From SoundCraft Audio");
  await stepper(page, BACKPACK.title, "Standard").getByRole("button", { name: "Increase quantity" }).click();
  await expect(cartLink(page)).toHaveAccessibleName("Cart, 5 items");
  await main(page).getByRole("button", { name: `Remove ${AURA.title} (Sand)` }).click();
  await expect(packages(page)).toHaveCount(1);
  await expect(cartLink(page)).toHaveAccessibleName("Cart, 2 items");
  expect(JSON.parse((await guestCart(page)) ?? "[]")).toEqual([{ variantId: BACKPACK.onlyVariantId, quantity: 2 }]);
  expect(cart.calls.filter((c) => !c.startsWith("GET"))).toEqual([]); // a guest's cart is never written to the API
  await expectNoSeriousA11yProblems(page, "guest cart");

  // Checkout needs an account: sign in, go on to checkout, and the browser's cart joins the account's (once).
  if (!phone(info)) {
    const sent: string[] = [];
    page.on("request", (r) => void (r.url().includes("/api/v1/wishlist/") && r.method() !== "GET" && sent.push(r.url())));
    await main(page).getByRole("button", { name: `Save for later: ${BACKPACK.title} (Standard)` }).click();
    await expect(page).toHaveURL(/\/sign-in\?next=%2Fcart$/);
    expect(sent).toEqual([]);
    await page.goBack();
  }
  await checkout(page, info).click();
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fcheckout$/);
  await signIn(page);
  await expect(page).toHaveURL(/\/checkout$/);
  // Checkout waits for the merge, then shows the two backpacks (₱4,499 each, free delivery).
  await expect(main(page).getByRole("button", { name: phone(info) ? "Pay with GCash" : "Pay ₱8,998 with GCash" })).toBeEnabled();
  expect(cart.merges).toEqual([[{ variantId: BACKPACK.onlyVariantId, quantity: 2 }]]);
  expect(cart.lines).toEqual([{ variantId: BACKPACK.onlyVariantId, quantity: 2, priceAtAddCentavos: BACKPACK.priceCentavos }]);
  expect(await guestCart(page)).toBeNull();
  await expect(main(page).getByRole("status").filter({ hasText: "We updated your cart" })).toHaveCount(0); // everything fitted
});

test("signing in with a browser cart that doesn't all fit: the account keeps what it can and says so once", async ({ page }) => {
  await fakeApi(page, { extra: signInLater() });
  const cart = await fakeCart(page);
  seed(cart, [[SAND, 2]]);
  await page.goto("/sign-in?next=%2Fcart");
  await page.evaluate(
    (lines) => localStorage.setItem("vendora.cart", JSON.stringify(lines)),
    [
      { variantId: SAND, quantity: 2 },
      { variantId: SILVER, quantity: 1 },
      { variantId: variantIdOf(5), quantity: 1 }
    ]
  );
  await page.reload();
  await signIn(page);

  // Sand: 2 + 2 but only 3 left; Silver is sold out; the serum fits.
  const notice = main(page).getByRole("status").filter({ hasText: "We updated your cart" });
  await expect(notice).toContainText("2 items from before you signed in couldn't be added as they were (sold out, no longer sold, or fewer left).");
  await expect(stepper(page, AURA.title, "Sand").locator("output")).toHaveText("3");
  await expect(lineOf(page, SERUM.title, "Standard")).toBeVisible();
  await expect(lineOf(page, AURA.title, "Silver")).toHaveCount(0);
  await expect(cartLink(page)).toHaveAccessibleName("Cart, 4 items");
  expect(await guestCart(page)).toBeNull();
  await expectNoSeriousA11yProblems(page, "cart merge notice");
  await notice.getByRole("button", { name: "OK" }).click();
  await expect(notice).toHaveCount(0);
  expect(cart.merges).toHaveLength(1);
});

test("signed in: cards and the Product page add to the account's cart", async ({ page }, info) => {
  await fakeProduct(page, { signedInAs: "CUSTOMER" });
  const cart = await fakeCart(page);
  await page.goto("/");
  // The account's cart is asked for once the site knows who's signed in (before that, an item goes into the browser's cart and is merged).
  await expect.poll(() => cart.calls).toContain("GET /api/v1/cart");
  await page.getByRole("button", { name: `Add to cart: ${BACKPACK.title}` }).filter({ visible: true }).first().click();
  await expect(cartLink(page)).toHaveAccessibleName("Cart, 1 item");
  expect(cart.calls).toContain("POST /api/v1/cart/items");
  expect(cart.lines).toEqual([{ variantId: BACKPACK.onlyVariantId, quantity: 1, priceAtAddCentavos: BACKPACK.priceCentavos }]);

  await page.goto(`/products/${PRODUCT.id}`);
  await expect(main(page).getByRole("radio", { name: "Midnight Black" })).toBeChecked();
  if (!phone(info)) await main(page).getByRole("group", { name: `Quantity of ${PRODUCT.title}` }).getByRole("button", { name: "Increase quantity" }).click();
  await buy(page).click();
  await expect(buy(page)).toHaveText("Added");
  const added = phone(info) ? 1 : 2;
  await expect(cartLink(page)).toHaveAccessibleName(`Cart, ${1 + added} items`);
  expect(cart.lines[0]).toEqual({ variantId: BLACK, quantity: added, priceAtAddCentavos: 749_900 });
  await expectNoSideways(page);
  await expectNoSeriousA11yProblems(page, "product page after adding");
});

test("sold-out cards can't be added: one option is a disabled Add to cart, several a disabled Choose options", async ({ page }) => {
  const soldOutAura = { ...AURA, inStock: false };
  const soldOutBoom = { ...BOOM, inStock: false };
  await fakeWishlist(page, { items: [saved(soldOutAura), saved(soldOutBoom), saved(BACKPACK)] });
  await page.goto("/wishlist");
  await expect(main(page).getByRole("button", { name: `Sold out: ${AURA.title}` })).toBeDisabled();
  await expect(main(page).getByRole("button", { name: `Sold out: ${AURA.title}` })).toHaveText("Choose options");
  await expect(main(page).getByRole("button", { name: `Add to cart: ${BOOM.title}` })).toBeDisabled();
  await expect(main(page).getByRole("button", { name: `Add to cart: ${BACKPACK.title}` })).toBeEnabled();
});

test("Save for later moves a line to the wishlist (desktop); a full wishlist says so in the Modal and keeps the line", async ({ page }, info) => {
  test.skip(phone(info), "Phones show only the bin (Figma)");
  const saved: string[] = [];
  let full = false;
  await fakeApi(page, {
    signedInAs: "CUSTOMER",
    extra: Object.fromEntries(
      [SERUM.id, AURA.id].map((id) => [
        `PUT /api/v1/wishlist/${id}`,
        (r: Route) => {
          if (full) return json(r, 409, { error: { code: "CONFLICT", message: "Your wishlist is full (100 items). Remove something to save more." } });
          saved.push(id);
          return json(r, 200, { saved: true });
        }
      ])
    )
  });
  const cart = await fakeCart(page);
  seed(cart, [
    [variantIdOf(5), 1],
    [BLACK, 1]
  ]);
  await page.goto("/cart");
  await main(page).getByRole("button", { name: `Save for later: ${SERUM.title} (Standard)` }).click();
  await expect(lineOf(page, SERUM.title, "Standard")).toHaveCount(0);
  expect(saved).toEqual([SERUM.id]);
  expect(cart.calls).toContain(`DELETE /api/v1/cart/items/${variantIdOf(5)}`);

  full = true;
  await main(page).getByRole("button", { name: `Save for later: ${AURA.title} (Midnight Black)` }).click();
  await expect(page.getByRole("dialog", { name: "Your wishlist is full" })).toBeVisible();
  await expect(lineOf(page, AURA.title, "Midnight Black")).toBeVisible();
  await expect(main(page).getByRole("alert")).toHaveCount(0); // explained once, in the Modal
  expect(cart.lines).toHaveLength(1);
});

test("the empty cart: a way to shop (and to sign in for a guest) with popular picks", async ({ page }) => {
  await fakeApi(page);
  await fakeCart(page);
  await page.goto("/cart");
  await expect(main(page).getByRole("heading", { level: 2, name: "Your cart is empty" })).toBeVisible();
  await expect(main(page).getByText("Sign in to see the cart you saved on your account, or start shopping.")).toBeVisible();
  await expect(main(page).getByRole("link", { name: "Start shopping" })).toHaveAttribute("href", "/");
  await expect(main(page).getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in?next=%2Fcart");
  const recs = main(page).getByRole("region", { name: "Recommended for you" });
  await expect(recs.getByText("Popular right now", { exact: true })).toBeVisible();
  await expect(recs.getByRole("link", { name: "See all" })).toHaveCount(0);
  await expect(recs.getByRole("article")).toHaveCount(5);
  await expect(cartLink(page)).toHaveAccessibleName("Cart");
  await expectNoSeriousA11yProblems(page, "empty cart");
});

test("signed in: the empty cart has no Sign in; a cart that fails to load can be tried again; loading shows a placeholder", async ({ page }) => {
  await fakeApi(page, { signedInAs: "CUSTOMER" });
  const cart = await fakeCart(page);
  await page.goto("/cart");
  await expect(main(page).getByText("Find something you love: today's deals, best sellers and new arrivals are waiting.")).toBeVisible();
  await expect(main(page).getByRole("link", { name: "Sign in" })).toHaveCount(0);

  // A failed load (after the usual retries): an explanation and "Try again".
  let fail = true;
  await page.route("**/api/v1/cart", (r) => (fail ? json(r, 500, { error: { code: "INTERNAL", message: "Something went wrong." } }) : r.fallback()));
  seed(cart, [[BLACK, 1]]);
  await page.reload();
  await expect(main(page).getByText("We couldn't load your cart")).toBeVisible({ timeout: 10_000 });
  fail = false;
  await main(page).getByRole("button", { name: "Try again" }).click();
  await expect(lineOf(page, AURA.title, "Midnight Black")).toBeVisible();

  // While the cart is on its way, a placeholder (not an empty cart).
  const release = cart.hold();
  await page.reload();
  await expect(main(page).getByLabel("Loading your cart")).toBeVisible();
  await expect(main(page).getByText("Your cart is empty")).toHaveCount(0);
  release();
  await expect(lineOf(page, AURA.title, "Midnight Black")).toBeVisible();
});
