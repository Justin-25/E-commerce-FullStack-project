import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { fakeApi } from "./fakeApi";
import { fakeSellerOrders, NOW, orderId } from "./fakeSellerOrders";

// F6c-2: one order in Seller Center (/seller/orders/:id, Figma "Seller Order Detail — Desktop" and "Cancel Order
// Modal"; phones, the shipment card, the late and cancelled notes and the packing slip decided 2026-12-11). The fake API
// follows the backend's rules (fakeSellerOrders.ts); the clock is fixed at Tuesday Nov 17, 3 PM in Manila.

test.use({ timezoneId: "Asia/Manila" });

const main = (page: Page) => page.getByRole("main");
/** The page's own buttons: in the top bar on desktops, in a row above the cards on phones (only one is visible). */
const action = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).filter({ visible: true });
const heading = (page: Page) => page.getByRole("heading", { level: 1 }).filter({ visible: true });
const card = (page: Page, title: string | RegExp) => main(page).locator("section").filter({ has: page.getByRole("heading", { name: title }) });
/** The status badge (Figma: beside the buttons). */
const badge = (page: Page, text: string) => page.locator("span.rounded-sm").filter({ hasText: new RegExp("^" + text + "$") }).filter({ visible: true });
const shipCard = (page: Page) => main(page).getByRole("region", { name: /^(Ship this order|Edit shipping details)$/ });
const timeline = (page: Page) => main(page).getByRole("region", { name: "Timeline" });

/** An order (by its number in sampleOrders) or any Seller Center path. */
async function open(page: Page, target: number | string, options: Parameters<typeof fakeSellerOrders>[1] = {}) {
  await page.clock.setFixedTime(NOW);
  await fakeApi(page, { signedInAs: "SELLER" });
  const s = await fakeSellerOrders(page, options);
  await page.goto(typeof target === "number" ? `/seller/orders/${orderId(target)}` : target);
  return s;
}

test("an order to ship shows Figma's cards: items, the ship form, timeline, customer, address and earnings", async ({ page }) => {
  await open(page, 1);
  await expect(page).toHaveTitle("Order #VD-21458 · Seller Center · Vendora");
  await expect(heading(page)).toHaveText("Order #VD-21458");
  await expect(badge(page, "To ship")).toBeVisible();
  await expect(action(page, "Cancel order")).toBeVisible();
  await expect(action(page, "Print packing slip")).toBeVisible();

  const items = card(page, "Items to ship (2)");
  await expect(items.getByRole("listitem")).toHaveCount(2);
  await expect(items.getByRole("listitem").nth(0)).toContainText("AuraSound Pro Wireless Headphones");
  await expect(items.getByRole("listitem").nth(0)).toContainText("Midnight Black · Qty 1");
  await expect(items.getByRole("listitem").nth(0)).toContainText("₱7,499");
  await expect(items.getByRole("listitem").nth(1)).toContainText("Dusty Blue · Qty 1₱2,499");

  const ship = shipCard(page);
  await expect(ship).toContainText("Ship by today, 6:00 PM");
  await expect(ship.getByLabel("Courier")).toHaveValue("");
  await expect(ship.getByLabel("Tracking number")).toHaveValue("");
  // The items' weights added up (400 g + 500 g).
  await expect(ship.getByLabel("Package weight")).toHaveValue("0.9");
  await expect(ship.getByRole("button", { name: "Mark as shipped" })).toBeVisible();

  await expect(timeline(page).getByRole("listitem")).toHaveText(["Paid with GCashNov 17, 2:41 PM", "Next: Waiting for you to shipShip by Nov 17, 6:00 PM"]);
  await expect(main(page).getByRole("region", { name: "Customer" })).toContainText("Maria S.3 orders with your store");
  await expect(card(page, "Ship to").locator("address")).toHaveText("Maria Santos · 0917 555 0142Unit 12B, 1501 Roxas Blvd, Brgy. ErmitaManila, Metro Manila 1000");
  const earnings = card(page, "Your earnings");
  await expect(earnings.locator("dl > div")).toHaveText(["Items subtotal₱9,998", "Vendora fee (5%)−₱499.90", "You'll receive₱9,498.10"]);
  await expect(earnings).toContainText("Released to your payout account 7 days after delivery.");
  // On screen the packing slip isn't there (it's for paper only).
  await expect(page.getByTestId("packing-slip")).toBeHidden();
  await expectNoSeriousA11yProblems(page, "an order to ship");
});

test("Mark as shipped: the form's errors in the API's words, then the shipment, the timeline and the list's counts", async ({ page }, info) => {
  const s = await open(page, "/seller/orders");
  await expect(main(page).getByRole("link", { name: /^To ship/ })).toBeVisible();
  // The list's "Ship" button goes straight to the form.
  const shipLink = main(page).getByRole("link", { name: "Ship order #VD-21458" }).filter({ visible: true });
  await shipLink.click();
  await expect(page).toHaveURL(`/seller/orders/${orderId(1)}#ship`);
  const ship = shipCard(page);
  await expect(ship.getByLabel("Courier")).toBeFocused();

  await ship.getByLabel("Package weight").fill("120");
  await ship.getByRole("button", { name: "Mark as shipped" }).click();
  await expect(ship.getByLabel("Courier")).toHaveAccessibleDescription("Choose a courier");
  await expect(ship.getByLabel("Tracking number")).toHaveAccessibleDescription("Enter the tracking number");
  await expect(ship.getByLabel("Package weight")).toHaveAccessibleDescription(/A package can weigh up to 100 kg/);
  await expect(ship.getByLabel("Courier")).toBeFocused();
  expect(s.shipments).toHaveLength(0);

  await ship.getByLabel("Courier").selectOption("J&T Express");
  await ship.getByLabel("Tracking number").fill("77-20");
  await ship.getByLabel("Package weight").fill("0.9");
  await ship.getByRole("button", { name: "Mark as shipped" }).click();
  await expect(ship.getByLabel("Tracking number")).toHaveAccessibleDescription("Enter the tracking number from the courier's receipt: 6–30 letters and digits");
  await expect(ship.getByLabel("Tracking number")).toBeFocused();
  await ship.getByLabel("Tracking number").fill("7720 1934-5512");
  await ship.getByRole("button", { name: "Mark as shipped" }).click();

  const note = main(page).getByRole("status").filter({ hasText: "Marked as shipped" });
  await expect(note).toContainText("The buyer gets an email with the courier and tracking number.");
  await expect(note.locator("..")).toBeFocused();
  expect(s.shipments.map((w) => w.body)).toEqual([{ courier: "J&T Express", trackingNumber: "772019345512", packageWeightGrams: 900 }]);

  await expect(shipCard(page)).toHaveCount(0);
  const shipment = card(page, "Shipment");
  await expect(shipment.locator("dl > div")).toHaveText(["CourierJ&T Express", "Tracking number772019345512", "Package weight0.9 kg", "ShippedNov 17, 3:00 PM"]);
  await expect(shipment.getByRole("button", { name: "Edit shipping details" })).toBeVisible();
  await expect(badge(page, "Shipped")).toBeVisible();
  await expect(action(page, "Cancel order")).toHaveCount(0);
  await expect(card(page, "Items (2)")).toBeVisible();
  await expect(timeline(page).getByRole("listitem")).toHaveText([
    "Paid with GCashNov 17, 2:41 PM",
    "Shipped with J&T Express · tracking 772019345512Nov 17, 3:00 PM",
    "Next: Waiting for the buyer to confirm deliveryOr confirmed automatically on Nov 24"
  ]);

  // Back on the list, it has moved from To ship to Shipped.
  await page.goBack();
  await expect(main(page).getByRole("navigation", { name: "Order status" }).getByRole("link")).toHaveText(["To ship (22)", "Shipped (2)", "Delivered (1)", "All"]);
  if (info.project.name !== "phone") await expect(main(page).getByRole("table", { name: /^Your orders/ })).not.toContainText("#VD-21458");
});

test("Edit fixes a typo: a tracking number in use is shown at the field, unchanged details aren't emailed", async ({ page }) => {
  const s = await open(page, 4);
  const shipment = card(page, "Shipment");
  await expect(shipment).toContainText("You can fix a typo until the order is delivered. The buyer is told about the change.");
  await shipment.getByRole("button", { name: "Edit shipping details" }).click();

  const form = shipCard(page);
  await expect(form.getByRole("heading")).toHaveText("Edit shipping details");
  await expect(form.getByLabel("Courier")).toBeFocused();
  await expect(form.getByLabel("Courier")).toHaveValue("J&T Express");
  await expect(form.getByLabel("Tracking number")).toHaveValue("JT0001234567");
  await expect(form.getByLabel("Package weight")).toHaveValue("0.5");
  await expect(form).toContainText("If the courier or tracking number changes, the buyer gets an email with the new details.");

  // "Cancel" leaves the details as they were.
  await form.getByLabel("Tracking number").fill("JT0001234999");
  await form.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(card(page, "Shipment")).toContainText("JT0001234567");
  expect(s.shipments).toHaveLength(0);

  await card(page, "Shipment").getByRole("button", { name: "Edit shipping details" }).click();
  await expect(form.getByLabel("Tracking number")).toHaveValue("JT0001234567");
  await form.getByLabel("Tracking number").fill("jt000 9999 999");
  await form.getByRole("button", { name: "Save changes" }).click();
  await expect(form.getByLabel("Tracking number")).toHaveAccessibleDescription("This tracking number is already used for another package. Check the courier's receipt.");
  await expect(form.getByLabel("Tracking number")).toBeFocused();

  await form.getByLabel("Tracking number").fill("JT0001234568");
  await form.getByRole("button", { name: "Save changes" }).click();
  await expect(main(page).getByRole("status").filter({ hasText: "Shipping details saved" })).toContainText("The buyer gets an email with the new details.");
  await expect(card(page, "Shipment")).toContainText("Tracking numberJT0001234568");

  await card(page, "Shipment").getByRole("button", { name: "Edit shipping details" }).click();
  await form.getByLabel("Package weight").fill("0.6");
  await form.getByRole("button", { name: "Save changes" }).click();
  await expect(main(page).getByRole("status").filter({ hasText: "Shipping details saved" })).toContainText("The courier and tracking number didn't change, so the buyer isn't emailed.");
  await expect(card(page, "Shipment")).toContainText("Package weight0.6 kg");
  expect(s.shipments.map((w) => w.body)).toEqual([
    { courier: "J&T Express", trackingNumber: "JT0009999999", packageWeightGrams: 500 },
    { courier: "J&T Express", trackingNumber: "JT0001234568", packageWeightGrams: 500 },
    { courier: "J&T Express", trackingNumber: "JT0001234568", packageWeightGrams: 600 }
  ]);
});

test("an order the buyer cancelled meanwhile can't be shipped: a red note, and the page shows it as it is now", async ({ page }) => {
  const s = await open(page, 1, {
    beforeWrite: (o) => {
      o.status = "CANCELLED";
      o.cancel = { by: "buyer", reason: "CHANGED_MIND", at: NOW.toISOString() };
    }
  });
  const ship = shipCard(page);
  await ship.getByLabel("Courier").selectOption("LBC");
  await ship.getByLabel("Tracking number").fill("LBC123456789");
  await ship.getByRole("button", { name: "Mark as shipped" }).click();

  const note = main(page).getByRole("alert").filter({ hasText: "We couldn't mark it as shipped" });
  await expect(note).toContainText("This order was cancelled, so it can't be shipped.");
  await expect(note.locator("..")).toBeFocused();
  await expect(shipCard(page)).toHaveCount(0);
  await expect(main(page).getByText("This order was cancelled", { exact: true })).toBeVisible();
  await expect(main(page)).toContainText("The buyer cancelled it (within an hour of paying) · Nov 17, 3:00 PM");
  await expect(badge(page, "Cancelled")).toBeVisible();
  // The address is hidden once it's cancelled, so there's nothing to print.
  await expect(action(page, "Print packing slip")).toHaveCount(0);
  await expect(card(page, "Ship to").locator("address")).toHaveText("Maria S.Manila, Metro Manila");
  expect(s.views.length).toBeGreaterThanOrEqual(2);
});

test("Cancel order asks why, says what the buyer gets back, and shows the result in the same Modal", async ({ page }) => {
  const s = await open(page, 1);
  await action(page, "Cancel order").click();
  const dialog = page.getByRole("dialog", { name: "Cancel order #VD-21458?" });
  await expect(dialog).toContainText("The buyer gets ₱10,047 back and an email with your reason. This can't be undone.");
  const reasons = dialog.getByRole("group", { name: "Why are you cancelling?" });
  await expect(reasons.getByRole("radio")).toHaveCount(3);
  await expect(dialog).toContainText("We'll set these items' stock to 0 so nobody else orders them");

  await dialog.getByRole("button", { name: "Cancel order" }).click();
  await expect(dialog).toContainText("Choose a reason");
  expect(s.cancels).toHaveLength(0);

  await reasons.getByRole("radio", { name: /Out of stock/ }).check();
  await expect(dialog).not.toContainText("Choose a reason");
  await expectNoSeriousA11yProblems(page, "the Cancel order Modal");
  await dialog.getByRole("button", { name: "Cancel order" }).click();

  const result = page.getByRole("dialog", { name: "Order #VD-21458 is cancelled" });
  await expect(result).toContainText("We're refunding ₱10,047 to the buyer and emailed them your reason. These items' stock is now 0.");
  expect(s.cancels.map((c) => c.body)).toEqual([{ reason: "OUT_OF_STOCK" }]);
  await result.getByRole("button", { name: "OK" }).click();
  await expect(result).toBeHidden();

  await expect(badge(page, "Cancelled")).toBeVisible();
  await expect(main(page)).toContainText("You cancelled it · out of stock · Nov 17, 3:00 PM");
  await expect(action(page, "Cancel order")).toHaveCount(0);
  await expect(action(page, "Print packing slip")).toHaveCount(0);
  await expect(shipCard(page)).toHaveCount(0);
  await expect(card(page, "Ship to")).toContainText("The full address is hidden once an order is delivered or cancelled.");
  await expect(card(page, "Your earnings")).toContainText("Cancelled orders don't earn anything.");
  await expect(timeline(page).getByRole("listitem").last()).toHaveText("You cancelled it · out of stockNov 17, 3:00 PM");

  // The list agrees: one fewer to ship.
  await page.goto("/seller/orders");
  await expect(main(page).getByRole("navigation", { name: "Order status" }).getByRole("link").first()).toHaveText("To ship (22)");
});

test("with cash on delivery there's nothing to refund; Keep order closes without cancelling", async ({ page }) => {
  const s = await open(page, 2);
  await expect(timeline(page).getByRole("listitem").first()).toHaveText("Ordered with cash on delivery (the courier collects the payment)Nov 17, 11:05 AM");
  await action(page, "Cancel order").click();
  const dialog = page.getByRole("dialog", { name: "Cancel order #VD-21447?" });
  await expect(dialog).toContainText("The buyer hasn't paid yet (cash on delivery), so there's nothing to refund. They get an email with your reason. This can't be undone.");
  await dialog.getByRole("radio", { name: /Buyer asked to cancel/ }).check();
  await dialog.getByRole("button", { name: "Keep order" }).click();
  await expect(dialog).toBeHidden();
  expect(s.cancels).toHaveLength(0);

  // Opened again: no reason chosen any more.
  await action(page, "Cancel order").click();
  await expect(dialog.getByRole("radio", { name: /Buyer asked to cancel/ })).not.toBeChecked();
  await dialog.getByRole("radio", { name: /Can't ship to this address/ }).check();
  await dialog.getByRole("button", { name: "Cancel order" }).click();
  const result = page.getByRole("dialog", { name: "Order #VD-21447 is cancelled" });
  await expect(result).toContainText("We emailed the buyer your reason.");
  await expect(result).not.toContainText("stock");
  expect(s.cancels.map((c) => c.body)).toEqual([{ reason: "CANNOT_SHIP_TO_ADDRESS" }]);
});

test("a package that shipped meanwhile can't be cancelled: the Modal says so and the page catches up", async ({ page }) => {
  await open(page, 1, {
    beforeWrite: (o) => {
      o.status = "SHIPPED";
      o.shippedAt = NOW.toISOString();
      o.shipment = { courier: "Ninja Van", trackingNumber: "NV1234567890", packageWeightGrams: null };
    }
  });
  await action(page, "Cancel order").click();
  const dialog = page.getByRole("dialog", { name: "Cancel order #VD-21458?" });
  await dialog.getByRole("radio", { name: /Buyer asked to cancel/ }).check();
  await dialog.getByRole("button", { name: "Cancel order" }).click();
  const result = page.getByRole("dialog", { name: "This order can't be cancelled" });
  await expect(result).toContainText("This package has already shipped, so it can't be cancelled.");
  await result.getByRole("button", { name: "OK" }).click();
  await expect(card(page, "Shipment")).toContainText("CourierNinja Van");
  await expect(card(page, "Shipment")).not.toContainText("Package weight");
  await expect(action(page, "Cancel order")).toHaveCount(0);
});

test("a write that fails stays in the form or the Modal, with the API's message", async ({ page }) => {
  const s = await open(page, 1, { writes: ["fail", "fail"] });
  const ship = shipCard(page);
  await ship.getByLabel("Courier").selectOption("Flash Express");
  await ship.getByLabel("Tracking number").fill("FE12345678");
  await ship.getByRole("button", { name: "Mark as shipped" }).click();
  await expect(ship.getByRole("alert")).toHaveText(/We couldn't mark it as shippedSomething went wrong on our side\. Please try again\./);
  await expect(ship.getByLabel("Tracking number")).toHaveValue("FE12345678");

  await action(page, "Cancel order").click();
  const dialog = page.getByRole("dialog", { name: "Cancel order #VD-21458?" });
  await dialog.getByRole("radio", { name: /Out of stock/ }).check();
  await dialog.getByRole("button", { name: "Cancel order" }).click();
  await expect(dialog.getByRole("alert")).toContainText("We couldn't cancel the order");
  await expect(dialog.getByRole("radio", { name: /Out of stock/ })).toBeChecked();
  // The second try goes through.
  await dialog.getByRole("button", { name: "Cancel order" }).click();
  await expect(page.getByRole("dialog", { name: "Order #VD-21458 is cancelled" })).toBeVisible();
  expect(s.cancels).toHaveLength(2);
});

test("a late order warns when it's cancelled automatically; the timeline says it's late", async ({ page }) => {
  await open(page, 3);
  const late = main(page).getByText("This order is late", { exact: true }).locator("..");
  await expect(late).toContainText("Ship it as soon as you can. If it isn't shipped by Nov 19, 6:00 PM, it's cancelled automatically and the buyer is refunded.");
  await expect(shipCard(page)).toContainText("Late · was due Nov 16, 6:00 PM");
  await expect(badge(page, "Late")).toBeVisible();
  await expect(timeline(page).getByRole("listitem")).toHaveText(["Paid with MayaNov 14, 9:12 PM", "Next: Late: ship it as soon as you canIt was due Nov 16, 6:00 PM"]);
  await expect(card(page, "Items to ship (2)").getByRole("listitem")).toHaveText(["Boom Mini Portable SpeakerDusty Blue · Qty 2₱4,998"]);
  await expect(card(page, "Ship to").locator("address")).toContainText("Taguig City, Metro Manila 1000");
});

test("a delivered order: the shipment without Edit, the short address and when the earnings are released", async ({ page }) => {
  await open(page, 5);
  await expect(badge(page, "Delivered")).toBeVisible();
  await expect(card(page, "Items (3)")).toBeVisible();
  const shipment = card(page, "Shipment");
  await expect(shipment.locator("dl > div")).toHaveText(["CourierLBC", "Tracking numberLBC123456789", "Package weight1.3 kg", "ShippedNov 15, 10:00 AM"]);
  await expect(shipment.getByRole("button")).toHaveCount(0);
  await expect(shipment).not.toContainText("fix a typo");
  await expect(action(page, "Cancel order")).toHaveCount(0);
  await expect(action(page, "Print packing slip")).toHaveCount(0);
  await expect(card(page, "Ship to").locator("address")).toHaveText("Mark T.Quezon City, Metro Manila");
  await expect(card(page, "Your earnings")).toContainText("Released to your payout balance on Nov 23.");
  await expect(timeline(page).getByRole("listitem")).toHaveText([
    "Paid with GCashNov 14, 1:15 PM",
    "Shipped with LBC · tracking LBC123456789Nov 15, 10:00 AM",
    "Delivered · the buyer confirmed itNov 16, 3:20 PM",
    "Next: Your earnings are released to your payout balanceOn Nov 23"
  ]);
});

test("a cancelled order in a new store's first 30 days: no fee, nothing earned", async ({ page }) => {
  await open(page, 6);
  await expect(main(page).getByText("This order was cancelled", { exact: true }).locator("..")).toContainText("You cancelled it · the buyer asked to cancel · Nov 13, 9:30 AM");
  const earnings = card(page, "Your earnings");
  await expect(earnings.locator("dl > div")).toHaveText(["Items subtotal₱2,499", "Vendora fee (free in your first 30 days)−₱0", "You'll receive₱0"]);
  await expect(earnings).toContainText("Cancelled orders don't earn anything.");
  await expect(card(page, "Ship to").locator("address")).toHaveText("Jessa D.Iloilo City, Iloilo");
});

test("Print packing slip prints a black-and-white slip without prices; the weight typed in the form is on it", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { printed: number }).printed = 0;
    window.print = () => {
      (window as unknown as { printed: number }).printed++;
    };
  });
  await open(page, 1);
  await action(page, "Print packing slip").click();
  expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);

  await shipCard(page).getByLabel("Package weight").fill("1.25");
  await page.emulateMedia({ media: "print" });
  const slip = page.getByTestId("packing-slip");
  await expect(slip).toBeVisible();
  await expect(page.locator("#root")).toBeHidden();
  await expect(slip).toContainText("SoundCraft");
  await expect(slip).toContainText("Ships from Manila");
  await expect(slip).toContainText("Order #VD-21458");
  await expect(slip).toContainText("Placed Nov 17, 2026");
  await expect(slip).toContainText("Maria Santos · 0917 555 0142");
  await expect(slip).toContainText("Unit 12B, 1501 Roxas Blvd, Brgy. Ermita");
  await expect(slip).toContainText("Standard delivery");
  await expect(slip.getByRole("row")).toHaveText(["ItemOptionSKUQty", "AuraSound Pro Wireless HeadphonesMidnight BlackAURA-MIDNIGHTBLACK1", "Boom Mini Portable SpeakerDusty BlueBOOM-DUSTYBLUE1"]);
  await expect(slip).toContainText("2 pieces · Package weight 1.25 kg");
  await expect(slip).not.toContainText("₱");
  const colors = await slip.evaluate((el) => ({ color: getComputedStyle(el).color, background: getComputedStyle(el).backgroundColor }));
  expect(colors.color).toBe("rgb(0, 0, 0)");
  expect(["rgb(255, 255, 255)", "rgba(0, 0, 0, 0)"]).toContain(colors.background);

  await page.emulateMedia({ media: "screen" });
  await expect(slip).toBeHidden();
  await expect(page.locator("#root")).toBeVisible();
});

test("an unknown or broken link says the order isn't in the store; a failed load can be tried again", async ({ page }) => {
  await open(page, 999);
  await expect(main(page).getByRole("heading", { name: "This order isn't in your store" })).toBeVisible();
  await expect(main(page).getByRole("link", { name: "Back to orders" })).toHaveAttribute("href", "/seller/orders");
  await expect(heading(page)).toHaveText("Order");

  await page.goto("/seller/orders/not-an-order");
  await expect(main(page).getByRole("heading", { name: "This order isn't in your store" })).toBeVisible();

  // TanStack Query tries a failed load twice more before giving up.
  const s = await open(page, 1, { order: ["fail", "fail", "fail"] });
  await expect(main(page).getByText("We couldn't load this order")).toBeVisible();
  await main(page).getByRole("button", { name: "Try again" }).click();
  await expect(heading(page)).toHaveText("Order #VD-21458");
  expect(s.views.filter((v) => v === orderId(1)).length).toBe(4);
});

test("a session that expired is refreshed, and the order opens", async ({ page }) => {
  const s = await open(page, 4, { order: ["expired"] });
  await expect(heading(page)).toHaveText("Order #VD-21420");
  expect(s.refreshes).toBe(1);
  await expect(card(page, "Shipment")).toBeVisible();
});

test("on phones the buttons sit above the cards, in one column without sideways scrolling", async ({ page }, info) => {
  test.skip(info.project.name !== "phone", "Phone layout");
  await open(page, 1);
  await expect(heading(page)).toHaveText("Order #VD-21458");
  // The status and both buttons in the page, above the items.
  const print = main(page).getByRole("button", { name: "Print packing slip" });
  await expect(print).toBeVisible();
  await expect(main(page).getByRole("button", { name: "Cancel order" })).toBeVisible();
  const items = card(page, "Items to ship (2)");
  const [printBox, itemsBox, earningsBox] = await Promise.all([print.boundingBox(), items.boundingBox(), card(page, "Your earnings").boundingBox()]);
  expect(printBox && itemsBox && printBox.y < itemsBox.y).toBe(true);
  // One column: the side cards come after the main ones.
  expect(itemsBox && earningsBox && earningsBox.y > itemsBox.y && Math.abs(earningsBox.x - itemsBox.x) < 2).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expectNoSeriousA11yProblems(page, "an order to ship on a phone");
});
