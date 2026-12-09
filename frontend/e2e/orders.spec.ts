import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { NOW } from "./catalogData";
import { fakeApi } from "./fakeApi";
import { fakeCart } from "./fakeCart";
import { FakeOrders, fakeOrders, ITEMS } from "./fakeOrders";

// F4c: "Your orders" (Figma "Orders — Desktop / Mobile") and the order page (Figma "Order Tracking", 6c-2 cancelled and
// Cancel Order Modal), against fakeOrders.ts. The clock is fixed at NOW, like the fake's orders.

const HOUR = 3_600_000;
const phone = (info: TestInfo) => info.project.name === "phone";
const main = (page: Page) => page.getByRole("main");
const card = (page: Page, number: string) => main(page).getByRole("article", { name: `Order #${number}` });
const pkg = (page: Page, store: string) => main(page).getByRole("region", { name: `Package from ${store}` });

async function setUp(page: Page) {
  await page.clock.setFixedTime(NOW);
  await fakeApi(page, { signedInAs: "CUSTOMER" });
  const cart = await fakeCart(page);
  const orders = await fakeOrders(page, new FakeOrders(undefined, cart));
  return { cart, orders };
}

test("Your orders: each order with its packages and actions, newest first, 10 a page (Figma Orders)", async ({ page }, info) => {
  const { orders } = await setUp(page);
  await page.goto("/orders");
  await expect(page.getByRole("heading", { level: 1, name: "Your orders" })).toBeVisible();
  await expect(page).toHaveTitle("Your orders · Vendora");
  const tabs = page.getByRole("navigation", { name: "Order status" }).getByRole("link");
  // Desktop: underlined tabs with a count where something is waiting; phones: chips without the
  // count (hidden with CSS, so it's checked as shown on screen, not as raw text).
  await expect(tabs).toHaveText(phone(info) ? ["All", "To ship", "On the way", "Delivered"] : ["All", "To ship (2)", "On the way (1)", "Delivered"], { useInnerText: true });
  await expect(tabs.first()).toHaveAttribute("aria-current", "page");
  if (!phone(info)) await expect(main(page).getByText("12 orders", { exact: true })).toBeVisible();

  const cards = main(page).getByRole("article");
  await expect(cards).toHaveCount(10);
  await expect(cards.first().getByRole("heading")).toHaveText("Order #VD-21460");

  // Waiting for payment: Pay now opens its payment page; nothing to buy again (its items are still in the cart).
  const unpaid = card(page, "VD-21460");
  await expect(unpaid).toContainText("Ordered Dec 5, 2026 · Waiting for payment");
  await expect(unpaid.getByRole("link", { name: "Pay now" })).toHaveAttribute("href", `/checkout/payment?order=${orders.find("VD-21460").id}`);
  await expect(unpaid.getByRole("button", { name: "Buy again" })).toHaveCount(0);

  // Figma's #VD-21458: one row per store's package, all preparing: only View details.
  const three = card(page, "VD-21458");
  await expect(three).toContainText("Placed Dec 5, 2026 · Paid with GCash");
  await expect(three).toContainText("₱13,144");
  const rows = three.getByRole("listitem");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("SoundCraft AudioPreparing");
  await expect(rows.nth(0)).toContainText("AuraSound Pro Wireless Noise-Cancelling Headphones + 1 more");
  await expect(rows.nth(1)).toContainText("Hydra Steel Insulated Bottle 750ml × 2");
  await expect(rows.nth(2)).toContainText("Arrives Dec 7 – Dec 10");
  await expect(three.getByRole("link")).toHaveText(["View details"]);
  await expect(three.getByRole("link", { name: "View details" })).toHaveAttribute("href", `/orders/${orders.find("VD-21458").id}`);

  // Shipped: Track package. Delivered: Buy again. Never paid: neither.
  await expect(card(page, "VD-20931")).toContainText("Arrives Dec 4 – Dec 7");
  await expect(card(page, "VD-20931").getByRole("link", { name: "Track package" })).toHaveAttribute("href", `/orders/${orders.find("VD-20931").id}`);
  await expect(card(page, "VD-19804")).toContainText("Delivered Nov 2");
  await expect(card(page, "VD-19804").getByRole("button", { name: "Buy again" })).toBeVisible();
  await expect(card(page, "VD-20510")).toContainText("Ordered Nov 10, 2026 · Not paid");
  await expect(card(page, "VD-20510").getByRole("button", { name: "Buy again" })).toHaveCount(0);
  await expect(card(page, "VD-21310")).toContainText("Placed Dec 4, 2026 · Cash on delivery");
  await expectNoSeriousA11yProblems(page, "Your orders");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "wider than the screen").toBeLessThanOrEqual(0);

  // The second page.
  await page.getByRole("navigation", { name: "Order pages" }).getByRole("link", { name: "Page 2" }).click();
  await expect(page).toHaveURL(/\/orders\?page=2$/);
  await expect(cards).toHaveCount(2);
  await expect(cards.first().getByRole("heading")).toHaveText("Order #VD-19002");
});

test("the tabs and the search are in the address, so Back works", async ({ page }, info) => {
  await setUp(page);
  await page.goto("/orders");
  const nav = page.getByRole("navigation", { name: "Order status" });
  await nav.getByRole("link", { name: /^On the way/ }).click();
  await expect(page).toHaveURL(/\/orders\?tab=on_the_way$/);
  await expect(nav.getByRole("link", { name: /^On the way/ })).toHaveAttribute("aria-current", "page");
  await expect(main(page).getByRole("article")).toHaveCount(1);
  await expect(card(page, "VD-20931")).toBeVisible();

  // Phones open the search with its button (Figma); it searches within the tab.
  const search = page.getByRole("searchbox", { name: "Search your orders" });
  if (phone(info)) {
    await expect(search).toBeHidden();
    await page.getByRole("button", { name: "Search your orders" }).click();
    await expect(search).toBeFocused();
  }
  await search.fill("lamp");
  await search.press("Enter");
  await expect(page).toHaveURL(/\/orders\?tab=on_the_way&q=lamp$/);
  await expect(main(page).getByRole("heading", { name: "No orders match “lamp”" })).toBeVisible();
  await nav.getByRole("link", { name: "All" }).click();
  await expect(page).toHaveURL(/\/orders\?q=lamp$/);
  await expect(main(page).getByRole("article")).toHaveCount(1);
  await expect(card(page, "VD-21310")).toBeVisible();

  // An order number, with or without "VD-".
  await search.fill("19804");
  await search.press("Enter");
  await expect(page).toHaveURL(/\/orders\?q=19804$/);
  await expect(main(page).getByRole("article")).toHaveCount(1);
  await expect(card(page, "VD-19804")).toBeVisible();

  // Back: the earlier search, in the box too; Clear search shows the whole tab.
  await page.goBack();
  await expect(page).toHaveURL(/\/orders\?q=lamp$/);
  await expect(search).toHaveValue("lamp");
  await page.goBack();
  await expect(page).toHaveURL(/\/orders\?tab=on_the_way&q=lamp$/);
  await main(page).getByRole("link", { name: "Clear search" }).click();
  await expect(page).toHaveURL(/\/orders\?tab=on_the_way$/);
  await expect(card(page, "VD-20931")).toBeVisible();
});

test("an order on its way: progress, timeline, seller, and Order received after asking (Figma Order Tracking)", async ({ page }, info) => {
  const { orders } = await setUp(page);
  const order = orders.find("VD-20931");
  // By its number, as shoppers and the AI write it.
  await page.goto("/orders/VD-20931");
  await expect(page.getByRole("heading", { level: 1, name: "Order #VD-20931" })).toBeVisible();
  await expect(page).toHaveTitle("Order #VD-20931 · Vendora");
  const box = pkg(page, "Peak Outdoors");
  await expect(box.getByRole("heading", { level: 2 })).toHaveText("Arrives Dec 4 – Dec 7");
  await expect(box).toContainText("Sold by Peak Outdoors · Tracking LBC 8841 2201");
  const progress = box.getByRole("list", { name: "Delivery progress" });
  if (phone(info)) await expect(progress).toHaveCount(0);
  else {
    await expect(progress.getByRole("listitem")).toHaveText([/^Ordered/, /^Preparing/, /^Shipped/, /^Delivered, not yet/]);
    await expect(progress.locator("[aria-current=step]")).toContainText("Shipped");
    await expect(page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Orders" })).toHaveAttribute("href", "/orders");
  }
  await expect(box.getByRole("list", { name: "Tracking history" }).getByRole("listitem")).toHaveText([
    /^Arrived at Manila sorting hub.* · Pasay City$/,
    /^Shipped with LBC · tracking 8841 2201/,
    /^Order placed and paid with Maya/
  ]);
  await expect(box.getByRole("heading", { level: 3 })).toHaveText("2 items in this package");
  await expect(box.getByRole("link", { name: "Hydra Steel Insulated Bottle 750ml" })).toHaveAttribute("href", `/products/${ITEMS.bottle.productId}`);
  await expect(box).toContainText("Got your package? Confirm it here. If you don't, we'll confirm it automatically on Dec 11.");
  await expect(main(page).getByRole("region", { name: "Seller: Peak Outdoors" }).getByRole("link", { name: "Visit store" })).toHaveAttribute("href", "/stores/peak-outdoors");
  await expect(main(page).getByRole("region", { name: "Delivering to" })).toContainText("Maria Santos · 0917 555 0142");
  await expect(main(page).getByRole("region", { name: "Payment" })).toContainText("Total paid with Maya₱3,198");
  await expect(main(page).getByRole("button", { name: "Cancel order" })).toHaveCount(0);
  await expectNoSeriousA11yProblems(page, "order on its way");

  // It asks first; "Not yet" changes nothing.
  await box.getByRole("button", { name: "Order received" }).click();
  const ask = page.getByRole("dialog", { name: "Got your package from Peak Outdoors?" });
  await expect(ask).toContainText("Only confirm once it's in your hands: this can't be undone, and the seller gets paid.");
  await ask.getByRole("button", { name: "Not yet" }).click();
  await expect(ask).toBeHidden();
  expect(orders.calls.filter((c) => c.startsWith("POST"))).toEqual([]);

  await box.getByRole("button", { name: "Order received" }).click();
  await ask.getByRole("button", { name: "Yes, I got it" }).click();
  await expect(ask).toBeHidden();
  await expect(box.getByRole("heading", { level: 2 })).toHaveText("Delivered Dec 5");
  await expect(box.getByRole("heading", { level: 2 })).toBeFocused();
  await expect(box.getByRole("list", { name: "Tracking history" }).getByRole("listitem").first()).toContainText("Delivered · you confirmed you received it");
  await expect(box.getByRole("button", { name: "Order received" })).toHaveCount(0);
  await expect(page.getByText("Thanks. Your package from Peak Outdoors is marked as delivered.")).toBeAttached();
  // Nothing else on its way: the order is complete, so it can be bought again.
  await expect(main(page).getByRole("button", { name: "Buy again" })).toBeVisible();
  expect(orders.calls).toContain(`POST /api/v1/orders/${order.id}/packages/${order.packages[0]!.id}/received`);
});

test("within an hour of paying: Cancel order asks, then cancels and refunds every package (Figma Cancel Order Modal)", async ({ page }) => {
  const { orders } = await setUp(page);
  const order = orders.find("VD-21458");
  await page.goto(`/orders/${order.id}`);
  await expect(page.getByRole("heading", { level: 1, name: "Order #VD-21458" })).toBeVisible();
  // A card per package (decided for F4c), their sellers in the side column.
  await expect(main(page).getByRole("region", { name: /^Package from / })).toHaveCount(3);
  await expect(main(page).getByRole("region", { name: /^Seller: / })).toHaveCount(3);
  await expect(pkg(page, "Peak Outdoors").getByRole("heading", { level: 3 })).toHaveText("2 items in this package");
  await expect(pkg(page, "Glow Lab").getByRole("heading", { level: 2 })).toHaveText("Arrives Dec 7 – Dec 10");
  await expect(pkg(page, "Glow Lab")).toContainText("Sold by Glow Lab · Ships by Dec 7");
  await expect(main(page).getByRole("region", { name: "Payment" })).toContainText("Total paid with GCash₱13,144");

  await main(page).getByRole("button", { name: "Cancel order" }).click();
  const ask = page.getByRole("dialog", { name: "Cancel this order?" });
  await expect(ask).toContainText("You paid less than an hour ago, so you can still cancel (until ");
  await expect(ask).toContainText("Everything that hasn't shipped is cancelled, and ₱13,144 goes back to your GCash.");
  await ask.getByRole("button", { name: "Keep order" }).click();
  await expect(ask).toBeHidden();
  expect(orders.calls.filter((c) => c.startsWith("POST"))).toEqual([]);

  await main(page).getByRole("button", { name: "Cancel order" }).click();
  await ask.getByRole("button", { name: "Cancel order" }).click();
  await expect(ask).toBeHidden();
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  const glow = pkg(page, "Glow Lab");
  await expect(glow.getByRole("heading", { level: 2 })).toHaveText("You cancelled this order");
  await expect(glow).toContainText("Refund to your GCash₱948");
  await expect(glow).toContainText("Processing");
  await expect(glow.getByRole("heading", { level: 3 })).toHaveText("Cancelled item");
  await expect(main(page).getByRole("button", { name: "Cancel order" })).toHaveCount(0);
  await expect(main(page).getByRole("button", { name: "Buy again" })).toBeVisible();
  expect(orders.calls).toContain(`POST /api/v1/orders/${order.id}/cancel`);
});

test("if the hour runs out before it's pressed, Cancel order says so in a Modal and goes away", async ({ page }) => {
  const { orders } = await setUp(page);
  const order = orders.find("VD-21458");
  await page.goto(`/orders/${order.id}`);
  await main(page).getByRole("button", { name: "Cancel order" }).click();
  orders.now = () => NOW.getTime() + 2 * HOUR;
  await page.getByRole("dialog", { name: "Cancel this order?" }).getByRole("button", { name: "Cancel order" }).click();
  const failed = page.getByRole("dialog", { name: "That didn't work" });
  await expect(failed).toContainText("It's been more than an hour since you paid");
  await failed.getByRole("button", { name: "OK" }).click();
  // Asked again: it can't be cancelled here any more, and nothing was.
  await expect(main(page).getByRole("button", { name: "Cancel order" })).toHaveCount(0);
  await expect(pkg(page, "Glow Lab").getByRole("heading", { level: 2 })).toHaveText("Arrives Dec 7 – Dec 10");
});

test("a package the seller cancelled says why and shows its refund; Buy again fills the cart (Figma 6c-2)", async ({ page }) => {
  const { cart } = await setUp(page);
  await page.goto("/orders/VD-20702");
  const box = pkg(page, "SoundCraft Audio");
  await expect(box.getByRole("heading", { level: 2 })).toHaveText("Cancelled by the seller · out of stock");
  await expect(box).toContainText("SoundCraft Audio · Nov 18, ");
  await expect(box).toContainText("Refund to your GCash₱9,998");
  await expect(box).toContainText("Sent Nov 18");
  await expect(box).toContainText("It can take a few days to appear in GCash.");
  await expect(box.getByRole("heading", { level: 3 })).toHaveText("Cancelled items");
  await expect(box.getByRole("list", { name: "Delivery progress" })).toHaveCount(0);
  await expectNoSeriousA11yProblems(page, "cancelled order");

  await main(page).getByRole("button", { name: "Buy again" }).click();
  await expect(page).toHaveURL(/\/cart$/);
  await expect(main(page).getByRole("heading", { level: 1, name: "Your cart" })).toBeAttached();
  expect(cart.lines.map((l) => l.variantId).sort()).toEqual([ITEMS.headphones.variantId, ITEMS.speaker.variantId].sort());
  // Everything could be added: no notice.
  await expect(main(page).getByText("We updated your cart")).toHaveCount(0);
});

test("Buy again from the list says what couldn't be added", async ({ page }) => {
  const { cart } = await setUp(page);
  await page.goto("/orders?page=2");
  await card(page, "VD-19001").getByRole("button", { name: "Buy again" }).click();
  await expect(page).toHaveURL(/\/cart$/);
  await expect(main(page).getByRole("status").filter({ hasText: "We updated your cart" })).toContainText(
    "1 item from order #VD-19001 couldn't be added as it was (sold out, no longer sold, fewer left, or your cart is full)."
  );
  expect(cart.lines.map((l) => l.variantId)).toEqual([ITEMS.pourOver.variantId]);
});

test("an unpaid order: Pay now opens its payment page", async ({ page }) => {
  const { orders } = await setUp(page);
  const order = orders.find("VD-21460");
  await page.goto(`/orders/${order.id}`);
  await expect(page.getByRole("heading", { level: 1, name: "Order #VD-21460" })).toBeVisible();
  await expect(pkg(page, "Glow Lab").getByRole("heading", { level: 2 })).toHaveText("Waiting for payment");
  await expect(main(page).getByRole("region", { name: "Payment" })).toContainText("Total to pay₱948");
  await main(page).getByRole("link", { name: "Pay now" }).click();
  await expect(page).toHaveURL(new RegExp(`/checkout/payment\\?order=${order.id}$`));
  await expect(page.getByRole("heading", { name: "Waiting for GCash…" })).toBeVisible();
});

test("an order that isn't there, a failed load, and no orders yet", async ({ page }) => {
  const { orders } = await setUp(page);
  for (const path of ["/orders/VD-99999", "/orders/0193d0de-0000-7000-a000-000000099999", "/orders/not-an-order"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: "We couldn't find this order" }), path).toBeVisible();
  }

  // Offline (the first try and both quiet retries fail): Try again.
  orders.failList = 3;
  await page.goto("/orders");
  await expect(main(page).getByText("We couldn't load your orders")).toBeVisible();
  await main(page).getByRole("button", { name: "Try again" }).click();
  await expect(main(page).getByRole("article")).toHaveCount(10);

  orders.orders.length = 0;
  await page.goto("/orders");
  await expect(main(page).getByRole("heading", { name: "No orders yet" })).toBeVisible();
  await expect(main(page).getByRole("link", { name: "Start shopping" })).toHaveAttribute("href", "/");
});
