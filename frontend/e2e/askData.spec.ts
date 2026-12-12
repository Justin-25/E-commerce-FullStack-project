import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { fakeAdmin, type AdminRole } from "./fakeAdmin";
import { chatId, fakeAi } from "./fakeAi";
import { BY_REGION, LATE_SHIPPING, RUNNING_LOW } from "./fakeAskData";
import { fakeApi } from "./fakeApi";
import { fakeSellerDashboard } from "./fakeSellerDashboard";
import { NOW } from "./fakeSellerOrders";

// F5b: "Ask your data" for sellers and admins: the sidebar's button and the dashboards' card open the same chat panel
// as the shopper's assistant (assistant.spec.ts tests the panel itself). A faked assistant: no real AI is called.

test.use({ timezoneId: "Asia/Manila" });

const phone = (info: { project: { name: string } }) => info.project.name === "phone";
const panel = (page: Page) => page.getByRole("dialog", { name: "Ask your data" });
const chat = (page: Page) => panel(page).getByRole("region", { name: "Chat" });
const box = (page: Page) => panel(page).getByRole("textbox", { name: "Your question" });
const card = (page: Page) => page.getByRole("main").getByRole("region", { name: "Ask your data" });

async function seller(page: Page, path = "/seller") {
  await page.clock.setFixedTime(NOW);
  await fakeApi(page, { signedInAs: "SELLER" });
  await fakeSellerDashboard(page);
  const ai = await fakeAi(page, { signedIn: true, perDay: 50 });
  await page.goto(path);
  return ai;
}
async function admin(page: Page, roles?: AdminRole[]) {
  await fakeAdmin(page, roles ? { roles } : {});
  const ai = await fakeAi(page, { signedIn: true, perDay: 50 });
  await page.goto("/admin");
  return ai;
}
/** Desktop: the sidebar's button. Phones: ☰, then the button in the menu. */
async function openFromMenu(page: Page, info: { project: { name: string } }) {
  if (phone(info)) await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("button", { name: "Ask your data" }).click();
}

test("a seller asks from the dashboard's card: the answer opens in the panel, with a table whose rows open the products", async ({ page }) => {
  const ai = await seller(page);
  await expect(card(page)).toContainText("Answers use only SoundCraft Audio's data · no buyer details");
  await expect(card(page).getByRole("listitem")).toHaveText(["Which products will run out soon?", "Best sellers this month?", "Orders to ship today?", "Compare sales with last week"]);
  await expectNoSeriousA11yProblems(page, "the seller dashboard with Ask your data");
  await card(page).getByRole("button", { name: "Which products will run out soon?" }).click();
  await ai.waitForQuestion(1);
  expect(ai.started).toEqual([{ scope: "seller", productId: null }]);
  expect(ai.asked[0]).toMatchObject({ chat: chatId(1), question: "Which products will run out soon?" });
  await expect(panel(page).getByText("Answers use only your store's data · no buyer details")).toBeVisible();
  await ai.emit("status", { text: "Checking your stock…" });
  await expect(chat(page).getByText("Checking your stock…")).toBeVisible();

  // The marker for a table never shows as text, also while half of it has arrived.
  await ai.emit("text", { delta: "**3 products** will sell out soon:\n[[table:t2" });
  await expect(chat(page).getByText("3 products will sell out soon:")).toBeVisible();
  await expect(chat(page).getByText("[[")).toHaveCount(0);
  await ai.answer("-1]]\nRestock them under Products.", { tables: [RUNNING_LOW, BY_REGION] });

  const table = chat(page).getByRole("list", { name: "Running low" });
  await expect(table.getByRole("listitem")).toHaveText(["Boom Mini Speaker · Blue6 left · about 4 daysLow", "AuraSound Pro · Sand9 left · about 6 daysLow", "Ear cushion set12 left · about 7 daysWatch"]);
  // Where the answer puts it: between its two sentences. A table the answer doesn't name isn't drawn.
  const [before, at, after] = [await chat(page).getByText("3 products will sell out soon:").boundingBox(), await table.boundingBox(), await chat(page).getByText("Restock them under Products.").boundingBox()];
  expect(before!.y).toBeLessThan(at!.y);
  expect(at!.y).toBeLessThan(after!.y);
  await expect(chat(page).getByText("Metro Manila")).toHaveCount(0);
  await expect(panel(page).getByRole("status").filter({ hasText: "Vendora AI: 3 products will sell out soon: Table: Running low, 3 rows. Restock them under Products." })).toHaveCount(1);
  await expectNoSeriousA11yProblems(page, "an answer with a table");

  // The whole row opens the product (also beside the words); Back brings the answer back.
  const row = table.getByRole("listitem").nth(1);
  await expect(row.getByRole("link", { name: "AuraSound Pro · Sand" })).toHaveAttribute("href", RUNNING_LOW.rows[1]!.href);
  await row.click({ position: { x: 5, y: 5 } });
  await expect(page).toHaveURL(RUNNING_LOW.rows[1]!.href);
  await expect(panel(page)).toHaveCount(0);
  await page.goBack();
  await expect(table.getByRole("listitem")).toHaveCount(3);
});

test("your own question in the card, then more in the same chat from any Seller Center page; a refresh keeps it", async ({ page }, info) => {
  const ai = await seller(page);
  const own = card(page).getByRole("textbox", { name: "Ask a question" });
  await card(page).getByRole("button", { name: "Send" }).click(); // empty: the box gets the focus, nothing opens
  await expect(own).toBeFocused();
  await expect(panel(page)).toHaveCount(0);
  await own.fill("How did Boom Mini sell in October?");
  await own.press("Enter");
  await ai.waitForQuestion(1);
  expect(ai.asked[0]!.question).toBe("How did Boom Mini sell in October?");
  await ai.answer("It sold **31** in October.\n[[table:t2-1]]", { tables: [RUNNING_LOW] }, ["Best sellers this month?"]);
  await panel(page).getByRole("button", { name: "Close chat" }).click();
  await expect(own).toHaveValue("");

  if (phone(info)) await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("navigation", { name: "Seller Center" }).getByRole("link", { name: "Payouts" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Payouts" })).toBeVisible();
  await openFromMenu(page, info);
  await expect(chat(page).getByText("It sold 31 in October.")).toBeVisible();
  await chat(page).getByRole("button", { name: "Best sellers this month?" }).click();
  await ai.waitForQuestion(2);
  expect(ai.asked[1]!.chat).toBe(chatId(1));
  await ai.answer("Your best seller is AuraSound Pro.");
  await expect(chat(page).getByText("Your best seller is AuraSound Pro.", { exact: true })).toBeVisible();

  await page.reload();
  await openFromMenu(page, info);
  await expect(chat(page).getByText("It sold 31 in October.")).toBeVisible();
  await expect(chat(page).getByRole("list", { name: "Running low" }).getByRole("listitem")).toHaveCount(3);

  // The shopper's assistant has its own chat.
  await page.goto("/");
  await (phone(info) ? page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Ask AI" }) : page.getByRole("button", { name: "Shop with AI" })).click();
  const shop = page.getByRole("dialog", { name: "Vendora AI" });
  await expect(shop.getByText(/^Hi Maria! I can find products/)).toBeVisible();
  await expect(shop.getByText("It sold 31 in October.")).toHaveCount(0);
});

test("from the menu: what it can do, then focus goes back to where it was opened", async ({ page }, info) => {
  await seller(page, "/seller/payouts");
  await openFromMenu(page, info);
  await expect(chat(page).getByText(/^Hi! Ask me about your store's sales, stock, orders to ship, payouts, reviews or visits\./)).toBeVisible();
  await expect(chat(page).getByRole("list", { name: "Suggested questions" }).getByRole("button")).toHaveCount(4);
  await expect(page.getByRole("dialog")).toHaveCount(1); // the phone's menu is gone, not under the chat
  if (phone(info)) await expect(box(page)).not.toBeFocused();
  else await expect(box(page)).toBeFocused();
  // The hint fits on one line.
  expect((await box(page).boundingBox())!.height).toBeLessThan(45);
  await expectNoSeriousA11yProblems(page, "Ask your data, empty");
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: phone(info) ? "Menu" : "Ask your data" })).toBeFocused();
});

test("an admin: what their roles add, tables of stores and regions, 50 questions a day", async ({ page }, info) => {
  const ai = await admin(page, ["FINANCE"]);
  await expect(card(page)).toContainText("Admin · whole marketplace · by your roles · audit-logged");
  await openFromMenu(page, info);
  await expect(chat(page).getByText("Hi! Ask me about Vendora's sales, late shipping and stores. Your roles add payouts and refunds. I only look things up; I can't change anything.")).toBeVisible();
  await chat(page).getByRole("button", { name: "Late shippers this week?" }).click();
  await ai.waitForQuestion(1);
  expect(ai.started).toEqual([{ scope: "admin", productId: null }]);
  ai.leftToday = 5; // only a few left: now it says so
  await ai.answer("**3 stores** ship late most:\n[[table:T2-1]]\nBy region:\n[[table:t2-2]]", { tables: [LATE_SHIPPING, BY_REGION] });
  await expect(chat(page).getByRole("list", { name: "Late shipping · the last 7 days" }).getByRole("link")).toHaveText(["Urban Threads PH", "GadgetHub Manila", "Casa Bella Home"]);
  await expect(chat(page).getByRole("link", { name: "Urban Threads PH" })).toHaveAttribute("href", LATE_SHIPPING.rows[0]!.href);
  // Rows without a page of their own are only words.
  const regions = chat(page).getByRole("list", { name: "Sales by delivery region · the last 7 days" });
  await expect(regions.getByRole("listitem")).toHaveText(["Metro Manila₱1,204,300 · 812 orders · 61.2%", "Central Visayas₱402,150 · 291 orders · 20.4%"]);
  await expect(regions.getByRole("link")).toHaveCount(0);
  await expect(panel(page).getByText(/^5 of 50 questions left today/)).toBeVisible();
  expect(await chat(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});

test("limits and refusals in words for sellers and admins", async ({ page }, info) => {
  const ai = await seller(page);
  ai.reason = "ai_off";
  await card(page).getByRole("button", { name: "Best sellers this month?" }).click();
  await expect(chat(page).getByText("Vendora AI isn't available yet")).toBeVisible();
  await expect(chat(page).getByText("Everything else works as usual.")).toBeVisible();
  expect(ai.asked).toEqual([]);
  await page.keyboard.press("Escape");

  ai.reason = "ai_daily_limit";
  await openFromMenu(page, info);
  await expect(chat(page).getByText("You've used today's 50 questions")).toBeVisible();
  await expect(chat(page).getByText("Vendora AI is back at midnight (Philippine time).", { exact: true })).toBeVisible();
  await expect(chat(page).getByRole("link", { name: "Sign in" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  // Someone who turned two-step verification off in another tab: the API's words.
  ai.reason = null;
  ai.forbidden = "Turn on two-step verification to use Seller Center.";
  await page.reload();
  await openFromMenu(page, info);
  await expect(chat(page).getByRole("alert")).toContainText("Turn on two-step verification to use Seller Center.");
});

test("the 15-minute pass runs out: it's renewed quietly, before and during a chat", async ({ page }, info) => {
  const ai = await seller(page);
  await expect(card(page)).toBeVisible();
  ai.passValid = false;
  await card(page).getByRole("button", { name: "Orders to ship today?" }).click();
  await ai.waitForQuestion(1);
  expect(ai.renewed).toBe(1);
  await ai.answer("2 orders are due today.");
  await expect(chat(page).getByText("2 orders are due today.", { exact: true })).toBeVisible();
  ai.passValid = false;
  await box(page).fill("And tomorrow?");
  await box(page).press("Enter");
  await ai.waitForQuestion(2);
  expect(ai.asked[1]!.chat).toBe(chatId(1));
  await ai.answer("None.");
  await expect(chat(page).getByText("None.", { exact: true })).toBeVisible();
  await expect(chat(page).getByRole("alert")).toHaveCount(0);
  expect(phone(info) || (await panel(page).boundingBox())!.width === 440).toBe(true);
});
