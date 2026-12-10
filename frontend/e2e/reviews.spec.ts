import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { NOW } from "./catalogData";
import { fakeApi } from "./fakeApi";
import { fakeCart } from "./fakeCart";
import { FakeOrders, fakeOrders, itemId } from "./fakeOrders";

// F4d-1: writing, editing and deleting your reviews from an order (Figma "Write a Review — Desktop / Mobile"; edit and
// delete were decided for F4d), against fakeOrders.ts, which keeps reviews like backend reviews.service.ts.

const main = (page: Page) => page.getByRole("main");
const card = (page: Page, number: string) => main(page).getByRole("article", { name: `Order #${number}` });
const pkg = (page: Page, store: string) => main(page).getByRole("region", { name: `Package from ${store}` });
/** Clicks the star itself (the radio under it is for keyboards and screen readers). */
const star = (box: Locator, name: RegExp) => box.locator("label").filter({ has: box.page().getByRole("radio", { name }) }).click();

async function setUp(page: Page) {
  await page.clock.setFixedTime(NOW);
  await fakeApi(page, { signedInAs: "CUSTOMER" });
  const cart = await fakeCart(page);
  return fakeOrders(page, new FakeOrders(undefined, cart));
}

test("Write a review from Your orders: stars first, then the words; a refusal keeps what was written (Figma Write a Review)", async ({ page }) => {
  const orders = await setUp(page);
  const backpack = itemId(orders.find("VD-19804").packages[0]!, 0);
  await page.goto("/orders");
  // A delivered order with an item to review has the button; one whose item is reviewed (#VD-19004) doesn't.
  await expect(card(page, "VD-19804")).toBeVisible();
  await expect(card(page, "VD-19004").getByRole("button", { name: "Write a review" })).toHaveCount(0);
  await expect(card(page, "VD-21310").getByRole("button", { name: "Write a review" })).toHaveCount(0);
  await card(page, "VD-19804").getByRole("button", { name: "Write a review" }).click();

  const dialog = page.getByRole("dialog", { name: "Write a review" });
  await expect(dialog).toContainText("Northbound Goods · Order #VD-19804 · delivered Nov 2");
  await expect(dialog).toContainText("Trailmate Full-Grain Leather Backpack 20L");
  await expect(dialog.getByText("Tap a star to rate")).toBeVisible();
  await expect(dialog.getByRole("textbox")).toHaveCount(0); // the title and text come with the stars (Figma)
  await expect(dialog).toContainText("Shown on the product page as “Maria S.” with a Verified purchase badge.");

  // No stars: nothing is sent, and the stars say why.
  await dialog.getByRole("button", { name: "Submit review" }).click();
  await expect(dialog.getByText("Tap a star to rate this item.")).toBeVisible();
  await expect(dialog.getByRole("radio", { name: "1 star, Poor" })).toBeFocused();
  expect(orders.reviewCalls).toHaveLength(0);

  await star(dialog, /^5 stars/);
  await expect(dialog.getByRole("radio", { name: "5 stars, Excellent" })).toBeChecked();
  await expect(dialog.getByText("Excellent")).toBeVisible();
  await expect(dialog.getByText("Tap a star to rate this item.")).toHaveCount(0);
  await dialog.getByRole("textbox", { name: "Title (optional)" }).fill("  Still looks new after a year ");
  await dialog.getByRole("textbox", { name: "Your review (optional)" }).fill("Carried it every day to work.");
  await expectNoSeriousA11yProblems(page, "Write a review");

  // Refused (reviewed in another tab meanwhile): the reason is shown on the item and nothing written is lost.
  orders.reviewRefusals = [{ status: 409, message: "You've already reviewed this item. You can edit your review instead.", details: { reason: "already_reviewed" } }];
  await dialog.getByRole("button", { name: "Submit review" }).click();
  await expect(dialog.getByRole("alert")).toContainText("A review wasn't saved");
  await expect(dialog.getByText("You've already reviewed this item. You can edit your review instead.")).toBeFocused();
  await expect(dialog.getByRole("textbox", { name: "Title (optional)" })).toHaveValue("  Still looks new after a year ");

  await dialog.getByRole("button", { name: "Submit review" }).click();
  const thanks = page.getByRole("dialog", { name: "Thanks for your review!" });
  await expect(thanks).toContainText("It's on the product page as “Maria S.” with a Verified purchase badge.");
  expect(orders.reviewCalls.at(-1)).toEqual({
    method: "POST",
    path: "/api/v1/reviews",
    body: { orderItemId: backpack, rating: 5, title: "Still looks new after a year", body: "Carried it every day to work." }
  });
  await thanks.getByRole("button", { name: "OK" }).click();
  await expect(thanks).toBeHidden();
  // Nothing left to review in that order: its button is gone, and focus is on the order's title.
  await expect(card(page, "VD-19804").getByRole("button", { name: "Write a review" })).toHaveCount(0);
  await expect(card(page, "VD-19804").getByRole("heading", { name: "Order #VD-19804" })).toBeFocused();
});

test("a package with two items: each rated item is its own review; a refused one is fixed and sent again alone", async ({ page }) => {
  const orders = await setUp(page);
  // #VD-20931 (bottle + yoga mat) has arrived.
  const p = orders.find("VD-20931").packages[0]!;
  Object.assign(p, { status: "DELIVERED", deliveredAt: "2026-12-04T05:00:00.000Z", deliveryConfirmedBy: "buyer" });
  orders.find("VD-20931").status = "COMPLETED";
  await page.goto("/orders/VD-20931");

  const box = pkg(page, "Peak Outdoors");
  await box.getByRole("button", { name: "Write a review" }).click();
  const dialog = page.getByRole("dialog", { name: "Write a review" });
  await expect(dialog).toContainText("Peak Outdoors · Order #VD-20931 · delivered Dec 4");
  await expect(dialog.getByRole("group")).toHaveCount(2);
  const bottle = dialog.getByRole("group", { name: "Your rating for Hydra Steel Insulated Bottle 750ml" });
  const yoga = dialog.getByRole("group", { name: "Your rating for Flow Grip Yoga Mat + Cork Block Set" });
  await star(bottle, /^4 stars/);
  await star(yoga, /^3 stars/);
  await dialog.getByRole("textbox", { name: "Title (optional)" }).nth(1).fill("Grippy");

  // The first is saved, the second refused next to its title.
  orders.reviewRefusals = [null, { status: 400, message: "Some fields are invalid", fields: [{ path: "title", message: "The title contains characters that aren't allowed" }] }];
  await dialog.getByRole("button", { name: "Submit review" }).click();
  await expect(dialog.getByRole("alert")).toContainText("A review wasn't saved");
  await expect(dialog.getByRole("alert")).toContainText("The others are saved.");
  await expect(dialog.getByText("Review saved")).toHaveCount(1);
  const title = dialog.getByRole("textbox", { name: "Title (optional)" });
  await expect(title).toHaveCount(1); // only the refused one still has its boxes
  await expect(title).toBeFocused();
  await expect(dialog.getByText("The title contains characters that aren't allowed")).toBeVisible();

  await title.fill("Grippy mat");
  await expect(dialog.getByText("The title contains characters that aren't allowed")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Submit review" }).click();
  const thanks = page.getByRole("dialog", { name: "Thanks for your 2 reviews!" });
  await expect(thanks).toBeVisible();
  // One request each, and the saved one wasn't sent twice.
  expect(orders.reviewCalls.map((c) => [c.method, c.body?.rating, c.body?.title])).toEqual([
    ["POST", 4, null],
    ["POST", 3, "Grippy"],
    ["POST", 3, "Grippy mat"]
  ]);
  await thanks.getByRole("button", { name: "OK" }).click();

  // Both show your stars; Write a review is gone, so focus is on the package's items.
  await expect(box.getByRole("button", { name: "Write a review" })).toHaveCount(0);
  await expect(box.getByRole("img", { name: "Rated 4 out of 5" })).toBeVisible();
  await expect(box.getByRole("img", { name: "Rated 3 out of 5" })).toBeVisible();
  await expect(box.getByRole("heading", { name: "2 items in this package" })).toBeFocused();
});

test("an item left without stars is skipped", async ({ page }) => {
  const orders = await setUp(page);
  const p = orders.find("VD-20931").packages[0]!;
  Object.assign(p, { status: "DELIVERED", deliveredAt: "2026-12-04T05:00:00.000Z" });
  await page.goto("/orders/VD-20931");
  await pkg(page, "Peak Outdoors").getByRole("button", { name: "Write a review" }).click();
  const dialog = page.getByRole("dialog", { name: "Write a review" });
  await star(dialog.getByRole("group", { name: "Your rating for Flow Grip Yoga Mat + Cork Block Set" }), /^5 stars/);
  await dialog.getByRole("button", { name: "Submit review" }).click();
  await page.getByRole("dialog", { name: "Thanks for your review!" }).getByRole("button", { name: "OK" }).click();
  expect(orders.reviewCalls).toHaveLength(1);
  // The bottle can still be reviewed: the button stays, and focus goes back to it.
  const write = pkg(page, "Peak Outdoors").getByRole("button", { name: "Write a review" });
  await expect(write).toBeFocused();
  await write.click();
  await expect(page.getByRole("dialog", { name: "Write a review" }).getByRole("group")).toHaveCount(1);
});

test("Edit review: filled in, saves only what changed; Delete review asks first, then the item can be reviewed again", async ({ page }) => {
  const orders = await setUp(page);
  await page.goto("/orders/VD-19004");
  const box = pkg(page, "Peak Outdoors");
  await expect(box.getByRole("img", { name: "Rated 4 out of 5" })).toBeVisible();
  await expect(box).toContainText("Your review");
  await expect(box.getByRole("button", { name: "Write a review" })).toHaveCount(0);
  const editButton = box.getByRole("button", { name: "Edit review" });
  await expect(editButton).toHaveAccessibleDescription("Hydra Steel Insulated Bottle 750ml");

  // Saving without a change asks nothing.
  await editButton.click();
  let dialog = page.getByRole("dialog", { name: "Edit your review" });
  await expect(dialog.getByRole("radio", { name: "4 stars, Very good" })).toBeChecked();
  await expect(dialog.getByRole("textbox", { name: "Title (optional)" })).toHaveValue("Keeps ice all day");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog).toBeHidden();
  expect(orders.reviewCalls).toHaveLength(0);
  await expect(editButton).toBeFocused();

  // 5 stars and no title: only those two are sent.
  await editButton.click();
  dialog = page.getByRole("dialog", { name: "Edit your review" });
  await star(dialog, /^5 stars/);
  await dialog.getByRole("textbox", { name: "Title (optional)" }).fill("");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog).toBeHidden();
  expect(orders.reviewCalls).toEqual([{ method: "PATCH", path: "/api/v1/reviews/0193d2de-0000-7000-c000-000000000001", body: { rating: 5, title: null } }]);
  await expect(page.getByRole("status").filter({ hasText: "Your review is saved." })).toBeAttached();
  await expect(box.getByRole("img", { name: "Rated 5 out of 5" })).toBeVisible();
  await expect(editButton).toBeFocused();

  // Delete review: the same Modal asks, in red. Keep review changes nothing.
  await editButton.click();
  await page.getByRole("dialog", { name: "Edit your review" }).getByRole("button", { name: "Delete review" }).click();
  const ask = page.getByRole("dialog", { name: "Delete your review?" });
  await expect(ask).toContainText("It comes off the page for Hydra Steel Insulated Bottle 750ml");
  await expectNoSeriousA11yProblems(page, "Delete your review?");
  await ask.getByRole("button", { name: "Keep review" }).click();
  await expect(ask).toBeHidden();
  expect(orders.reviewCalls).toHaveLength(1);
  await expect(editButton).toBeFocused();

  await editButton.click();
  await page.getByRole("dialog", { name: "Edit your review" }).getByRole("button", { name: "Delete review" }).click();
  await page.getByRole("dialog", { name: "Delete your review?" }).getByRole("button", { name: "Delete review" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  expect(orders.reviewCalls.at(-1)).toEqual({ method: "DELETE", path: "/api/v1/reviews/0193d2de-0000-7000-c000-000000000001", body: null });
  await expect(page.getByRole("status").filter({ hasText: "Your review was deleted. You can write a new one any time." })).toBeAttached();
  await expect(box.getByRole("button", { name: "Edit review" })).toHaveCount(0);
  await expect(box.getByRole("button", { name: "Write a review" })).toBeFocused();
});

test("a review hidden by moderation says so, and editing keeps it hidden", async ({ page }) => {
  const orders = await setUp(page);
  await page.goto("/orders/VD-19003");
  const box = pkg(page, "Peak Outdoors");
  await expect(box.getByText("Hidden", { exact: true })).toBeVisible();
  await box.getByRole("button", { name: "Edit review" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit your review" });
  await expect(dialog).toContainText("Hidden from the product page");
  await expect(dialog.getByRole("textbox", { name: "Your review (optional)" })).toHaveValue("Smelled strongly of rubber.");
  await expectNoSeriousA11yProblems(page, "editing a hidden review");

  // Deleted in another tab meanwhile: the reason shows in the Modal, and the page catches up.
  orders.reviews.clear();
  await star(dialog, /^3 stars/);
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog.getByRole("alert")).toContainText("This review doesn't exist.");
  await expect(box.getByRole("button", { name: "Edit review" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close" }).click();
  // Its Edit review has gone, so focus goes to the package's Write a review.
  await expect(box.getByRole("button", { name: "Write a review" })).toBeFocused();
});

test("Write a review on a list that's out of date: says everything is reviewed in a Modal, and the button goes", async ({ page }) => {
  const orders = await setUp(page);
  await page.goto("/orders");
  const button = card(page, "VD-19804").getByRole("button", { name: "Write a review" });
  await expect(button).toBeVisible();
  // Reviewed in another tab after the list loaded.
  const p = orders.find("VD-19804").packages[0]!;
  orders.reviews.set(itemId(p, 0), { id: "0193d2de-0000-7000-c000-000000000099", orderItemId: itemId(p, 0), productId: p.items[0]!.item.productId, rating: 5, title: null, body: null, status: "PUBLISHED", createdAt: NOW.toISOString(), updatedAt: NOW.toISOString() });
  await button.click();
  const done = page.getByRole("dialog", { name: "Already reviewed" });
  await expect(done).toContainText("Everything in this order has a review already.");
  await expect(button).toHaveCount(0);
  await done.getByRole("button", { name: "OK" }).click();
  await expect(done).toBeHidden();
  await expect(card(page, "VD-19804").getByRole("heading", { name: "Order #VD-19804" })).toBeFocused();
});
