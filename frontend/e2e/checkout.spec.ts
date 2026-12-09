import { expect, test, type Page, type Route } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { BEST_SELLERS, DEALS, NOW } from "./catalogData";
import { fakeApi, json, user } from "./fakeApi";
import { fakeCart } from "./fakeCart";
import { FakeCheckout, fakeCheckout, HOME, OFFICE } from "./fakeCheckout";
import { fakeProduct, PRODUCT } from "./fakeProduct";

// F4b: Checkout (Figma "Checkout — Desktop / Mobile"), Place order and PayMongo in the same tab, then the payment page
// (Figma "Payment Waiting", "Payment Failed", "Order Confirmation"); "Buy now" on the Product page. The fakes answer
// like the real API (fakeCheckout.ts) and stand in for PayMongo's page.

type Info = { project: { name: string } };
const phone = (info: Info) => info.project.name === "phone";
const main = (page: Page) => page.getByRole("main");

const SERUM = DEALS[4]!; // Glow Lab, ₱899: ₱49 delivery (under ₱999)
const BOOM = BEST_SELLERS[3]!; // SoundCraft, ₱2,499: free delivery
const [BLACK, , SILVER] = PRODUCT.variants.map((v) => v.id) as [string, string, string]; // ₱7,499; sold out
const GLOW = SERUM.store.slug;
const SOUND = BOOM.store.slug;
/** ₱899 + ₱2,499 + ₱49 = ₱3,447 (cash on delivery allowed). */
const SMALL: [string, number][] = [
  [SERUM.onlyVariantId!, 1],
  [BOOM.onlyVariantId!, 1]
];
/** ₱899 + ₱7,499 + 2 × ₱2,499 + ₱49 = ₱13,445 (over ₱5,000: no cash on delivery). */
const BIG: [string, number][] = [
  [SERUM.onlyVariantId!, 1],
  [BLACK, 1],
  [BOOM.onlyVariantId!, 2]
];

const section = (page: Page, name: string) => main(page).getByRole("region", { name, exact: true });
const pay = (page: Page) => main(page).getByRole("button", { name: /^(Pay |Place order)/ });
const delivery = (page: Page, store: string) => main(page).getByRole("group", { name: `Delivery from ${store}` });
async function expectNoSideways(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
}

/**
 * Signed in with these in the cart (each at today's price), the two saved addresses and the fake checkout, at NOW.
 * `clock.now` moves the API's time (e.g. past the 15 minutes to pay).
 */
async function setUp(page: Page, items: [variantId: string, quantity: number][]) {
  await page.clock.setFixedTime(NOW);
  const clock = { now: NOW.getTime() };
  const held: { checkout?: FakeCheckout } = {};
  await fakeApi(page, {
    signedInAs: "CUSTOMER",
    extra: {
      "GET /api/v1/addresses": (r) => json(r, 200, { addresses: held.checkout?.addresses ?? [] }),
      "POST /api/v1/addresses": (r) => {
        const b = r.request().postDataJSON() as Record<string, string | null>;
        const list = held.checkout?.addresses ?? [];
        const saved = { ...HOME, ...b, id: "0193b2c4-0000-7000-8000-000000000999", phone: "+639175550142", isDefault: list.length === 0, createdAt: NOW.toISOString() };
        list.push(saved as typeof HOME);
        return json(r, 201, { address: saved });
      }
    }
  });
  const cart = await fakeCart(page);
  cart.lines = items.map(([variantId, quantity]) => ({ variantId, quantity, priceAtAddCentavos: cart.option(variantId).priceCentavos }));
  const checkout = await fakeCheckout(page, cart, new FakeCheckout(cart, () => clock.now));
  held.checkout = checkout;
  return { cart, checkout, clock };
}

test("checkout shows Figma's sections with the API's sums, and every choice asks the API again", async ({ page }, info) => {
  const { checkout } = await setUp(page, BIG);
  await page.goto("/checkout");
  await expect(page).toHaveTitle("Checkout · Vendora");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Checkout");
  const steps = main(page).getByRole("list", { name: "Checkout progress" }).getByRole("listitem");
  await expect(steps).toHaveText(["Cart (done)", "2Checkout", "3Confirmation"]);
  await expect(steps.nth(1)).toHaveAttribute("aria-current", "step");

  // 1 Contact, 2 the default address (Figma's selected card).
  await expect(section(page, "Contact")).toContainText(phone(info) ? "Maria Santos · maria.santos@example.com" : "Maria Santos · maria.santos@example.com · Receipts and updates go here");
  const address = section(page, "Delivery address");
  await expect(address.getByText("Home · Maria Santos", { exact: true })).toBeVisible();
  await expect(address.getByText("Unit 12B, 1501 Roxas Blvd, Brgy. 669, Ermita, Manila, Metro Manila 1000 · 0917 555 0142", { exact: true })).toBeVisible();
  await expect(address.getByText("Default", { exact: true })).toBeVisible();

  // 3 Delivery: one package per store, Standard first (₱49 under ₱999, else free); Express ₱129.
  if (phone(info)) {
    const lines = section(page, "Delivery").getByRole("list", { name: "Delivery per store" }).getByRole("listitem");
    await expect(lines).toHaveText(["Glow LabStandard · Arrives in 2–5 days₱49", "SoundCraft AudioStandard · Arrives in 2–5 daysFree"]);
    await section(page, "Delivery").getByRole("button", { name: "Change" }).click();
    await expect(section(page, "Delivery").getByRole("button", { name: "Done" })).toHaveAttribute("aria-expanded", "true");
  }
  await expect(main(page).getByText("Each seller ships separately, so you'll get 2 packages.")).toBeVisible();
  await expect(delivery(page, "Glow Lab").getByRole("radio", { name: /^Standard/ })).toBeChecked();
  await expect(delivery(page, "Glow Lab").getByRole("radio", { name: /^Standard/ })).toHaveAccessibleName(/^Standard\s*Arrives in 2–5 days\s*₱49$/);
  await expect(delivery(page, "SoundCraft Audio").getByRole("radio", { name: /^Standard/ })).toHaveAccessibleName(/^Standard\s*Arrives in 2–5 days\s*Free$/);
  await expect(delivery(page, "SoundCraft Audio").getByRole("radio", { name: /^Express/ })).toHaveAccessibleName(/^Express\s*Arrives in 1–2 days\s*₱129$/);

  // 4 Payment: GCash first; cash on delivery greyed out with the API's reason.
  const methods = section(page, "Payment method");
  await expect(methods.getByRole("radio", { name: /^GCash/ })).toBeChecked();
  await expect(methods.getByRole("radio", { name: /^Cash on delivery/ })).toBeDisabled();
  await expect(methods.getByText("Not available for orders over ₱5,000")).toBeVisible();
  await expect(methods.getByText("Payments are processed securely by PayMongo. Vendora never stores your card details.")).toBeVisible();

  // The summary: the API's sums; the button names the amount and the method (phones: in the bar).
  if (phone(info)) {
    const summary = section(page, "Order summary · 4 items");
    await expect(summary.getByRole("listitem")).toHaveCount(0); // closed
    await summary.getByRole("button", { name: "Order summary · 4 items" }).click();
    await expect(summary.getByRole("listitem")).toHaveCount(3);
    await expect(summary.locator("dl > div")).toHaveText(["Subtotal ₱13,396", "Delivery (2 packages) ₱49", "VAT (12%) Included"], { useInnerText: true });
    await expect(pay(page)).toHaveText("Pay with GCash");
    await expect(main(page).getByText("₱13,445", { exact: true })).toBeVisible();
  } else {
    const summary = section(page, "Order summary");
    await expect(summary.getByRole("listitem")).toHaveCount(3);
    await expect(summary.getByRole("listitem").first()).toContainText(`${SERUM.title}Quantity 1Glow Lab · Standard₱899`);
    await expect(summary.locator("dl > div")).toHaveText(["Subtotal (4 items) ₱13,396", "Delivery (2 packages) ₱49", "VAT (12%) Included"], { useInnerText: true });
    await expect(summary.getByRole("link", { name: "Edit cart" })).toHaveAttribute("href", "/cart");
    await expect(summary.getByText("₱13,445", { exact: true })).toBeVisible();
    await expect(pay(page)).toHaveText("Pay ₱13,445 with GCash");
    await expect(summary.getByRole("link", { name: "Terms of Service" })).toHaveAttribute("href", "/info/terms");
    await expect(main(page).getByText("Vendora buyer protection")).toBeVisible();
  }
  await expectNoSideways(page);
  await expectNoSeriousA11yProblems(page, "checkout");

  // Express for Glow Lab: the API quotes again (₱13,396 + ₱129).
  await delivery(page, "Glow Lab").getByRole("radio", { name: /^Express/ }).check();
  await expect(pay(page)).toHaveText(phone(info) ? "Pay with GCash" : "Pay ₱13,525 with GCash");
  await expect(main(page).getByText("₱13,525", { exact: true }).first()).toBeVisible();
  expect(checkout.summaries.at(-1)).toEqual({ delivery: { [GLOW]: "EXPRESS" } });
  await methods.getByRole("radio", { name: /^Maya/ }).check();
  await expect(pay(page)).toHaveText(phone(info) ? "Pay with Maya" : "Pay ₱13,525 with Maya");
  await methods.getByRole("radio", { name: /^Credit \/ debit card/ }).check();
  await expect(pay(page)).toHaveText(phone(info) ? "Pay with card" : "Pay ₱13,525 with card");
  expect(checkout.placed).toEqual([]); // choosing places nothing
});

test("Pay with GCash: PayMongo opens in this tab; Back lands on that order (waiting), and paying shows Order confirmed", async ({ page }, info) => {
  const { cart, checkout } = await setUp(page, SMALL);
  await page.goto("/checkout");
  await pay(page).click();
  await expect(page).toHaveURL("https://checkout.paymongo.com/cs_fake_21458_1");
  await expect(page.getByRole("heading", { name: "PayMongo test checkout" })).toBeVisible();
  expect(checkout.placed).toEqual([
    { key: expect.stringMatching(/^[A-Za-z0-9_-]{8,64}$/), body: { addressId: HOME.id, delivery: { [GLOW]: "STANDARD", [SOUND]: "STANDARD" }, paymentMethod: "GCASH", expectedTotalCentavos: 344_700 } }
  ]);
  const order = checkout.last;
  expect(cart.lines).toHaveLength(2); // the cart stays until paid

  // The browser's Back: the order's own page (never a second checkout of the same cart), waiting for GCash.
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/checkout/payment\\?order=${order.id}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Waiting for GCash…");
  await expect(page).toHaveTitle("Waiting for payment · Vendora");
  await expect(main(page).getByText("Approve the payment in the GCash page or app. You'll come back here automatically.")).toBeVisible();
  await expect(main(page).getByText("₱3,447", { exact: true })).toBeVisible();
  await expect(main(page).getByText("Order #VD-21458 · 2 packages")).toBeVisible();
  await expect(main(page).getByText("Payment link expires in 15:00")).toBeVisible();
  await expect(main(page).getByRole("link", { name: "Open GCash again" })).toHaveAttribute("href", order.payment.checkoutUrl!);
  await expectNoSideways(page);
  await expectNoSeriousA11yProblems(page, "waiting for GCash");

  // Paying on PayMongo's page brings the shopper back to the confirmation.
  await main(page).getByRole("link", { name: "Open GCash again" }).click();
  await page.getByRole("link", { name: "Pay" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Order confirmed!");
  await expect(page).toHaveTitle("Order confirmed · Vendora");
  await expect(main(page).getByText("Thanks, Maria. Your receipt is on its way to maria.santos@example.com.")).toBeVisible();
  await expect(main(page).getByText("Order #VD-21458", { exact: true })).toBeVisible();
  await expect(main(page).getByRole("button", { name: "Copy order number" })).toBeVisible();
  await expect(main(page).getByText("Paid with GCash", { exact: true })).toBeVisible();
  await expect(main(page).getByRole("heading", { name: "2 packages on the way" })).toBeVisible();
  const glow = main(page).getByRole("article", { name: "From Glow Lab" });
  await expect(glow.getByText("Preparing", { exact: true })).toBeVisible();
  await expect(glow.getByText(SERUM.title)).toBeVisible();
  await expect(glow.getByText("Arrives Dec 7 – Dec 10 · Standard delivery")).toBeVisible();
  const paid = section(page, "Payment");
  await expect(paid.locator("dl > div")).toHaveText(["Subtotal (2 items) ₱3,398", "Delivery (2 packages) ₱49", "VAT (12%) Included"], { useInnerText: true });
  await expect(paid.getByText("Total paid")).toBeVisible();
  await expect(paid.getByText("₱3,447", { exact: true })).toBeVisible();
  await expect(paid.getByText(/^GCash · Dec 5, 2026, /)).toBeVisible();
  await expect(section(page, "Delivering to")).toContainText("Maria Santos · 0917 555 0142");
  await expect(section(page, "Delivering to")).toContainText("Unit 12B, 1501 Roxas Blvd, Brgy. 669, Ermita, Manila, Metro Manila 1000");
  await expect(main(page).getByRole("link", { name: "Track my order" })).toHaveAttribute("href", `/orders/${order.id}`);
  await expect(main(page).getByRole("link", { name: "Continue shopping" })).toHaveAttribute("href", "/");
  expect(cart.lines).toEqual([]); // paid: its items left the cart
  await expectNoSideways(page);
  await expectNoSeriousA11yProblems(page, "order confirmed");
  if (!phone(info)) expect(checkout.calls.filter((c) => c === `GET /api/v1/orders/${order.id}`).length).toBeGreaterThan(0);
});

test("Back to Vendora on PayMongo's page: payment didn't go through, then Try again with Maya", async ({ page }) => {
  const { checkout } = await setUp(page, SMALL);
  await page.goto("/checkout");
  await pay(page).click();
  await page.getByRole("link", { name: "Back to Vendora" }).click();
  const order = checkout.last;
  await expect(page).toHaveURL(new RegExp(`/checkout/payment\\?order=${order.id}&cancelled=1$`));
  await expect(page).toHaveTitle("Payment didn't go through · Vendora");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Payment didn't go through");
  await expect(main(page).locator("p").getByText("Payment didn't go through", { exact: true })).toBeVisible(); // the red alert
  await expect(main(page).getByText("Your GCash payment was cancelled or declined. You haven't been charged — try again or choose another method.")).toBeVisible();
  const methods = section(page, "Payment method");
  await expect(methods.getByRole("radio", { name: /^GCash/ })).toBeChecked();
  await expect(methods.getByRole("radio", { name: /^Cash on delivery/ })).toBeEnabled(); // ₱3,447
  await expect(main(page).getByText("Your cart and address are saved — nothing to re-enter.")).toBeVisible();
  await expect(main(page).getByText("₱3,447", { exact: true }).filter({ visible: true })).toBeVisible();
  await expectNoSideways(page);
  await expectNoSeriousA11yProblems(page, "payment didn't go through");

  await methods.getByRole("radio", { name: /^Maya/ }).check();
  await main(page).getByRole("button", { name: "Try again" }).filter({ visible: true }).click();
  await expect(page).toHaveURL("https://checkout.paymongo.com/cs_fake_21458_2");
  await expect(page.getByText("MAYA · VD-21458")).toBeVisible();
  expect(checkout.calls).toContain(`POST /api/v1/orders/${order.id}/payment`);
  await page.getByRole("link", { name: "Pay" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Order confirmed!");
  await expect(main(page).getByText("Paid with Maya", { exact: true })).toBeVisible();
});

test("cash on delivery: Place order goes straight to Order confirmed", async ({ page }) => {
  const { cart, checkout } = await setUp(page, SMALL);
  await page.goto("/checkout");
  await section(page, "Payment method").getByRole("radio", { name: /^Cash on delivery/ }).check();
  await expect(pay(page)).toHaveText("Place order");
  await pay(page).click();
  const order = checkout.last;
  await expect(page).toHaveURL(new RegExp(`/checkout/payment\\?order=${order.id}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Order confirmed!");
  await expect(main(page).getByText("Thanks, Maria. Your order details are on their way to maria.santos@example.com.")).toBeVisible();
  await expect(main(page).getByText("Cash on delivery", { exact: true })).toBeVisible();
  await expect(section(page, "Payment").getByText("To pay on delivery")).toBeVisible();
  await expect(section(page, "Payment").getByText("Cash on delivery · pay the rider when your packages arrive")).toBeVisible();
  await expect(main(page).getByRole("article", { name: "From SoundCraft Audio" }).getByText("Arrives Dec 7 – Dec 10 · Standard delivery")).toBeVisible();
  expect(checkout.placed.map((p) => p.body.paymentMethod)).toEqual(["COD"]);
  expect(cart.lines).toEqual([]);
  await expectNoSeriousA11yProblems(page, "cash on delivery confirmed");
});

test("waiting: choose another method (no cash on delivery over ₱5,000), or cancel the order and go back to the cart", async ({ page }) => {
  const { cart, checkout } = await setUp(page, BIG);
  await page.goto("/checkout");
  await pay(page).click();
  await expect(page).toHaveURL(/checkout\.paymongo\.com/);
  await page.goBack();
  await main(page).getByRole("button", { name: "Cancel and choose another method" }).click();
  await expect(page).toHaveTitle("Choose how to pay · Vendora");
  await expect(main(page).getByText("Nothing has been charged. Pick a method, then continue.")).toBeVisible();
  const methods = section(page, "Payment method");
  await expect(methods.getByRole("radio", { name: /^Cash on delivery/ })).toBeDisabled();
  await expect(methods.getByText("Not available for orders over ₱5,000")).toBeVisible();

  await main(page).getByRole("button", { name: "Cancel this order" }).click();
  const dialog = page.getByRole("dialog", { name: "Cancel this order?" });
  await expect(dialog).toContainText("Nothing has been charged. Your items stay in your cart");
  await expectNoSeriousA11yProblems(page, "cancel this order");
  await dialog.getByRole("button", { name: "Keep order" }).click();
  await expect(dialog).toBeHidden();
  expect(checkout.last.status).toBe("PENDING_PAYMENT");
  await main(page).getByRole("button", { name: "Cancel this order" }).click();
  await dialog.getByRole("button", { name: "Cancel order" }).click();
  await expect(page).toHaveURL(/\/cart$/);
  expect(checkout.last.status).toBe("CANCELLED");
  expect(cart.lines).toHaveLength(3); // still there to check out again
});

test("unpaid for 15 minutes: the waiting page turns to 'cancelled' by itself", async ({ page }, info) => {
  test.skip(phone(info), "the same page on phones");
  const { checkout, clock } = await setUp(page, SMALL);
  await page.goto("/checkout");
  await pay(page).click();
  await expect(page).toHaveURL(/checkout\.paymongo\.com/);
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Waiting for GCash…");
  clock.now += 16 * 60_000; // the API closes it when next asked (the page asks every 3 seconds)
  const heading = page.getByRole("heading", { level: 1, name: "This order was cancelled" });
  await expect(heading).toBeVisible({ timeout: 8_000 });
  await expect(heading).toBeFocused(); // a screen reader hears what happened
  await expect(main(page).getByText("Order #VD-21458 wasn't paid in time, or it was cancelled. Nothing was charged, and your items are still in your cart.")).toBeVisible();
  await expect(main(page).getByRole("link", { name: "Back to cart" })).toHaveAttribute("href", "/cart");
  expect(checkout.last.payment.status).toBe("EXPIRED");
});

test("Place order refused: a new total, Express no longer offered, sold out meanwhile, online payment down (nothing ordered)", async ({ page }, info) => {
  test.skip(phone(info), "the same logic on phones");
  const { cart, checkout } = await setUp(page, SMALL);
  await page.goto("/checkout");
  await expect(pay(page)).toHaveText("Pay ₱3,447 with GCash");
  const problem = main(page).getByRole("alert");

  // The serum got ₱50 dearer since the page loaded (₱949, still under free delivery): nothing is charged, the new total shows.
  cart.option(SERUM.onlyVariantId!).priceCentavos += 5_000;
  await pay(page).click();
  await expect(problem).toHaveText("Prices or delivery changed since you looked. Check the new total, then place your order.");
  await expect(pay(page)).toHaveText("Pay ₱3,497 with GCash");

  // Express chosen, then no longer offered for these items: back to Standard, Express greyed out.
  await delivery(page, "Glow Lab").getByRole("radio", { name: /^Express/ }).check();
  await expect(pay(page)).toHaveText("Pay ₱3,577 with GCash");
  checkout.noExpress.add(GLOW);
  await pay(page).click();
  await expect(problem).toHaveText("Express delivery isn't available for the items from Glow Lab. Choose Standard delivery.");
  await expect(delivery(page, "Glow Lab").getByRole("radio", { name: /^Standard/ })).toBeChecked();
  await expect(delivery(page, "Glow Lab").getByRole("radio", { name: /^Express/ })).toBeDisabled();
  await expect(delivery(page, "Glow Lab").getByText("Not offered for these items")).toBeVisible();
  await expect(pay(page)).toHaveText("Pay ₱3,497 with GCash");

  // Someone bought the last ones: fix the cart.
  checkout.refuseNext = { status: 409, message: `Only 1 left of ${BOOM.title}. Please update your cart.`, details: { reason: "out_of_stock", left: 1 } };
  await pay(page).click();
  await expect(problem).toContainText(`Only 1 left of ${BOOM.title}. Please update your cart.`);
  await expect(problem.getByRole("link", { name: "Back to cart" })).toHaveAttribute("href", "/cart");

  // PayMongo can't be reached.
  checkout.online = false;
  await pay(page).click();
  await expect(problem).toHaveText("Online payment is unavailable right now. Try again in a few minutes, or choose cash on delivery.");

  expect(checkout.orders.size).toBe(0);
  // Each refused try started afresh: no order holds any of their keys.
  expect(new Set(checkout.placed.map((p) => p.key)).size).toBe(checkout.placed.length);
});

test("a repeated Place order while the first is still being set up waits, then ends on the same order", async ({ page }, info) => {
  test.skip(phone(info), "the same logic on phones");
  const { checkout } = await setUp(page, SMALL);
  checkout.inProgress = 1;
  await page.goto("/checkout");
  await pay(page).click();
  await expect(page).toHaveURL("https://checkout.paymongo.com/cs_fake_21458_1");
  expect(checkout.placed).toHaveLength(2);
  expect(checkout.placed[0]!.key).toBe(checkout.placed[1]!.key);
  expect(checkout.orders.size).toBe(1);
});

test("addresses: Change picks another saved one; with none yet, Add a delivery address comes back to checkout with it", async ({ page }) => {
  const { checkout } = await setUp(page, SMALL);
  await page.goto("/checkout");
  const address = section(page, "Delivery address");
  await address.getByRole("button", { name: "Change" }).click();
  const dialog = page.getByRole("dialog", { name: "Deliver to" });
  await expect(dialog.getByRole("radio")).toHaveCount(2);
  await expect(dialog.getByRole("radio", { name: /^Home · Maria Santos/ })).toBeChecked();
  await expectNoSeriousA11yProblems(page, "choose an address");
  await dialog.getByRole("radio", { name: /^Office · Maria Santos/ }).check();
  await dialog.getByRole("button", { name: "Use this address" }).click();
  await expect(dialog).toBeHidden();
  await expect(address.getByText("Office · Maria Santos", { exact: true })).toBeVisible();
  await expect(address.getByText("9F, 123 Paseo de Roxas, Brgy. Bel-Air, Makati City, Metro Manila 1226 · 0917 555 0142")).toBeVisible();
  expect(checkout.summaries.at(-1)).toEqual({ addressId: OFFICE.id, delivery: {} });

  // No saved address: Place order waits for one; the address form comes back here with it chosen.
  checkout.addresses = [];
  await page.reload();
  await expect(address.getByText("Where should we deliver?")).toBeVisible();
  await expect(pay(page)).toBeDisabled();
  await expect(main(page).getByText("Add a delivery address to place your order.").filter({ visible: true })).toBeVisible();
  await address.getByRole("link", { name: "Add a delivery address" }).click();
  await expect(page).toHaveURL(/\/account\/addresses\/new\?next=%2Fcheckout$/);
  await expect(main(page).getByRole("link", { name: "Back to Checkout" })).toHaveAttribute("href", "/checkout");
  const f = main(page);
  await f.getByLabel("Full name").fill("Maria Santos");
  await f.getByLabel("Mobile number").fill("0917 555 0142");
  await f.getByLabel("Region").selectOption("NCR");
  await f.getByLabel("City or municipality").fill("Pasig City");
  await f.getByLabel("Barangay").fill("Kapitolyo");
  await f.getByLabel("House number, street and building").fill("21 East Capitol Drive");
  await f.getByLabel("Postal code").fill("1603");
  await f.getByRole("button", { name: "Save address" }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/checkout$/);
  await expect(address.getByText("Pasig City · Maria Santos", { exact: true })).toBeVisible();
  await expect(pay(page)).toBeEnabled();
  expect(checkout.summaries.at(-1)?.addressId).toBe("0193b2c4-0000-7000-8000-000000000999");
});

test("nothing to check out: an empty cart, or something in it that needs attention", async ({ page }, info) => {
  test.skip(phone(info), "the same page on phones");
  const { cart } = await setUp(page, []);
  await page.goto("/checkout");
  await expect(main(page).getByRole("heading", { name: "Your cart is empty" })).toBeVisible();
  await expect(main(page).getByRole("link", { name: "Start shopping" })).toHaveAttribute("href", "/");
  await expect(main(page).getByRole("link", { name: "Your orders" })).toHaveAttribute("href", "/orders");

  cart.lines = [{ variantId: SILVER, quantity: 1, priceAtAddCentavos: null }]; // sold out
  await page.reload();
  await expect(main(page).getByText("Something in your cart needs attention")).toBeVisible();
  await expect(main(page).getByRole("link", { name: "Back to cart" })).toHaveAttribute("href", "/cart");
  await expect(pay(page)).toHaveCount(0);
});

test("the payment page of an order that isn't there", async ({ page }, info) => {
  test.skip(phone(info), "the same page on phones");
  await setUp(page, SMALL);
  await page.goto("/checkout/payment?order=0193d0de-0000-7000-a000-000000000001");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("We couldn't find this order");
  await expect(main(page).getByRole("link", { name: "Your orders" })).toHaveAttribute("href", "/orders");
});

test("Buy now on the Product page: the option goes into the cart and checkout opens (nothing added when it's already there)", async ({ page }, info) => {
  await fakeProduct(page, { signedInAs: "CUSTOMER" });
  const cart = await fakeCart(page);
  await fakeCheckout(page, cart);
  await page.goto(`/products/${PRODUCT.id}`);
  if (!phone(info)) await main(page).getByRole("group", { name: `Quantity of ${PRODUCT.title}` }).getByRole("button", { name: "Increase quantity" }).click();
  await main(page).getByRole("button", { name: "Buy now", exact: true }).click();
  await expect(page).toHaveURL(/\/checkout$/);
  const quantity = phone(info) ? 1 : 2; // phones add one at a time (Figma's bar has no quantity)
  expect(cart.lines).toEqual([{ variantId: BLACK, quantity, priceAtAddCentavos: PRODUCT.variants[0]!.priceCentavos }]);
  await expect(pay(page)).toHaveText(phone(info) ? "Pay with GCash" : "Pay ₱14,998 with GCash");

  // Already in the cart with at least that many: Buy now changes nothing, it just opens checkout.
  await page.goto(`/products/${PRODUCT.id}`);
  const adds = cart.calls.filter((c) => c.startsWith("POST /api/v1/cart/items")).length;
  await main(page).getByRole("button", { name: "Buy now", exact: true }).click();
  await expect(page).toHaveURL(/\/checkout$/);
  expect(cart.calls.filter((c) => c.startsWith("POST /api/v1/cart/items")).length).toBe(adds);
  expect(cart.lines[0]?.quantity).toBe(quantity);
});

test("Buy now as a guest: sign in first, then checkout with the browser's cart joined to the account", async ({ page }) => {
  let signedIn = false;
  await fakeProduct(page, {
    extra: {
      "GET /api/v1/auth/me": (r: Route) => (signedIn ? json(r, 200, { user: user() }) : json(r, 401, { error: { code: "UNAUTHORIZED", message: "Please sign in to continue." } })),
      "POST /api/v1/auth/login": (r: Route) => {
        signedIn = true;
        return json(r, 200, { status: "signed_in", user: user(), csrfToken: "rotated-token" });
      },
      "GET /api/v1/wishlist/ids": (r: Route) => json(r, 200, { productIds: [] }),
      "GET /api/v1/addresses": (r: Route) => json(r, 200, { addresses: [HOME] })
    }
  });
  const cart = await fakeCart(page);
  await fakeCheckout(page, cart);
  await page.goto(`/products/${PRODUCT.id}`);
  await main(page).getByRole("button", { name: "Buy now", exact: true }).click();
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fcheckout$/);
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem("vendora.cart"))) ?? "[]")).toEqual([{ variantId: BLACK, quantity: 1 }]);
  await page.getByLabel("Email address").fill("maria.santos@example.com");
  await page.getByLabel("Password", { exact: true }).fill("correct horse battery");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/checkout$/);
  await expect(pay(page)).toBeEnabled();
  expect(cart.merges).toEqual([[{ variantId: BLACK, quantity: 1 }]]);
  expect(cart.lines.map((l) => [l.variantId, l.quantity])).toEqual([[BLACK, 1]]);
});
