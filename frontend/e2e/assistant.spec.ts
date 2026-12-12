import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { HEADPHONES, ORDER, WATCH, chatId, fakeAi } from "./fakeAi";
import { fakeApi, json, user } from "./fakeApi";
import { fakeCart } from "./fakeCart";
import { PRODUCT, SIMPLE, fakeProduct } from "./fakeProduct";

// Vendora AI for shoppers (F5a), with a faked assistant (fakeAi.ts): no real AI is called and nothing is paid for.

const phone = (info: { project: { name: string } }) => info.project.name === "phone";
const panel = (page: Page) => page.getByRole("dialog", { name: "Vendora AI" });
const box = (page: Page) => panel(page).getByRole("textbox", { name: "Ask Vendora AI" });
const chat = (page: Page) => panel(page).getByRole("region", { name: "Chat" });
/** The button every page has: the header's "Shop with AI" on desktop, "Ask AI" in the phone's tab bar. */
const opener = (page: Page, info: { project: { name: string } }) => (phone(info) ? page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Ask AI" }) : page.getByRole("button", { name: "Shop with AI" }));
const ask = async (page: Page, question: string) => {
  await box(page).fill(question);
  await box(page).press("Enter");
};
const alertBox = (page: Page, text: string): Locator => chat(page).getByText(text);

test("signed in: ask, watch the answer being written, and get real product and order cards", async ({ page }, info) => {
  await page.clock.setFixedTime(new Date("2026-12-05T02:00:00.000Z"));
  await fakeApi(page, { signedInAs: "CUSTOMER" });
  const ai = await fakeAi(page, { signedIn: true });
  const cart = await fakeCart(page);
  await page.goto("/");
  await opener(page, info).click();
  await expect(panel(page).getByText("Signed in · only you can see your orders and cart")).toBeVisible();
  await expect(chat(page).getByText(/^Hi Maria! I can find products/)).toBeVisible();
  await expect(chat(page).getByRole("list", { name: "Suggested questions" }).getByRole("button")).toHaveText(["Where is my order?", "What's in my cart?", "Gift ideas under ₱2,500"]);
  await expect(panel(page).getByText("Vendora AI can make mistakes. Check important info.")).toBeVisible();
  await expect(panel(page).getByText(/questions left today/)).toHaveCount(0); // 30 left: no need to say so

  await ask(page, "Headphones for long flights under ₱8,000?");
  await ai.waitForQuestion(1);
  expect(ai.started).toEqual([{ scope: "shopper", productId: null }]);
  expect(ai.asked[0]).toEqual({ chat: chatId(1), question: "Headphones for long flights under ₱8,000?", csrf: "e2e-token" });
  await expect(box(page)).toHaveValue("");
  await ai.emit("status", { text: "Searching products…" });
  await expect(chat(page).getByText("Searching products…")).toBeVisible();

  // Word by word; half a link shows its words, and an event cut in two is put together again.
  await ai.emit("text", { delta: "Top picks, ranked by **battery life**:\n- [Aura" });
  await expect(chat(page).getByText("Top picks, ranked by battery life:")).toBeVisible();
  await expect(chat(page).getByRole("listitem").filter({ hasText: "Aura" })).toHaveText("Aura");
  await ai.raw('event: text\nda');
  await ai.raw(`ta: ${JSON.stringify({ delta: `Sound Pro](/products/${HEADPHONES.id}): quiet\n- [Pulse Fit](/products/${WATCH.id}): light` })}\n\n`);
  await expect(chat(page).getByRole("link", { name: "AuraSound Pro", exact: true })).toHaveAttribute("href", `/products/${HEADPHONES.id}`);
  await ai.answer("", { products: [HEADPHONES, WATCH] }, ["Compare these"]);

  const products = chat(page).getByRole("list", { name: "Products in this answer" }).getByRole("listitem");
  await expect(products).toHaveCount(2);
  await expect(products.nth(0)).toContainText("★ 4.7 (2,341) · SoundCraft Audio");
  await expect(products.nth(0)).toContainText("₱7,499");
  await expect(chat(page).getByText("Based on product details and 3,469 ratings · prices updated just now")).toBeVisible();
  await expect(chat(page).getByRole("button", { name: "Stop" })).toHaveCount(0);
  // Several options: View opens the product. One option: Add puts it in the cart at once.
  await expect(products.nth(0).getByRole("link", { name: `View options: ${HEADPHONES.title}` })).toHaveAttribute("href", `/products/${HEADPHONES.id}`);
  await products.nth(1).getByRole("button", { name: `Add to cart: ${WATCH.title}` }).click();
  await expect(products.nth(1).getByRole("button")).toHaveText("Added");
  expect(cart.lines.map((l) => [l.variantId, l.quantity])).toEqual([[WATCH.onlyVariantId, 1]]);

  // A suggestion is asked in the same chat. The order's card has the order page's steps.
  await chat(page).getByRole("button", { name: "Compare these" }).click();
  await ai.waitForQuestion(2);
  expect(ai.asked[1]).toMatchObject({ chat: chatId(1), question: "Compare these" });
  await ai.answer("Good news: [#VD-20931](/orders/VD-20931) is on the way.", { orders: [ORDER] });
  const order = chat(page).getByRole("list", { name: "Orders in this answer" }).getByRole("listitem").first();
  await expect(order).toContainText("#VD-20931 · 2 items");
  await expect(order).toContainText("Arrives Dec 7 – Dec 9");
  await expect(order).toContainText("Sold by Peak Outdoors · Tracking LBC 8841 2201");
  await expect(order.getByRole("list", { name: "Delivery progress" }).getByRole("listitem")).toHaveText(["Ordered, Dec 2", "Preparing, Dec 2", "Shipped, Dec 4", "Delivered, not yet"]);
  await expect(order.getByRole("link", { name: "Track package: VD-20931" })).toHaveAttribute("href", "/orders/VD-20931");
  // Screen readers hear what's going on, and then the whole answer once.
  await expect(panel(page).getByRole("status").filter({ hasText: "Vendora AI: Good news: #VD-20931 is on the way." })).toHaveCount(1);
  // The newest words are in view, and nothing scrolls sideways.
  await expect(order.getByRole("link", { name: "Track package: VD-20931" })).toBeInViewport();
  expect(await chat(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await expectNoSeriousA11yProblems(page, "Vendora AI");
  expect(ai.started).toHaveLength(1);
});

test("a visitor: what it can do signed out, a Sign in link that comes back, and how many questions are left", async ({ page }, info) => {
  await fakeApi(page);
  const ai = await fakeAi(page);
  ai.leftToday = 8;
  await page.goto("/info/returns");
  await opener(page, info).click();
  await expect(chat(page).getByText(/Sign in to ask about your orders and cart\.$/)).toBeVisible();
  await expect(panel(page).getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in?next=%2Finfo%2Freturns");
  await expect(panel(page).getByText(/^8 of 10 questions left today/)).toBeVisible();
  await expectNoSeriousA11yProblems(page, "Vendora AI signed out");
  await chat(page).getByRole("button", { name: "How much is delivery?" }).click();
  await ai.waitForQuestion(1);
  await ai.answer("Standard delivery is ₱99 per store.");
  await expect(panel(page).getByText(/^7 of 10 questions left today/)).toBeVisible();
  // Its place is remembered by the panel, not by a box over the page: the desktop shows the page beside it.
  const { width } = (await panel(page).boundingBox())!;
  expect(width).toBe(phone(info) ? 412 : 440);
});

test("the keyboard: Enter sends, Shift+Enter starts a line, the box grows; Escape closes and focus goes back", async ({ page }, info) => {
  await fakeApi(page);
  const ai = await fakeAi(page);
  await page.goto("/");
  await opener(page, info).click();
  // On a computer you can type at once; on a phone the keyboard would cover the chat.
  if (phone(info)) await expect(box(page)).not.toBeFocused();
  else await expect(box(page)).toBeFocused();
  await expect(chat(page).getByRole("button", { name: "How much is delivery?" })).toBeVisible();
  await box(page).focus();
  await page.keyboard.press("Enter"); // nothing typed: nothing sent
  const low = (await box(page).boundingBox())!.height;
  await page.keyboard.type("A gift");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("for my sister");
  await expect(box(page)).toHaveValue("A gift\nfor my sister");
  expect((await box(page).boundingBox())!.height).toBeGreaterThan(low + 15);
  await page.keyboard.press("Enter");
  await ai.waitForQuestion(1);
  expect(ai.asked.map((a) => a.question)).toEqual(["A gift\nfor my sister"]);
  expect((await box(page).boundingBox())!.height).toBe(low);
  // While it answers you can write the next question, but not send it.
  await page.keyboard.type("And wrapping?");
  await page.keyboard.press("Enter");
  await expect(box(page)).toHaveValue("And wrapping?");
  await ai.answer("How about a scented candle?");
  await page.keyboard.press("Enter");
  await ai.waitForQuestion(2);
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(opener(page, info)).toBeFocused();
});

test("Stop ends the answer at once; Try again asks the same question again", async ({ page }, info) => {
  await fakeApi(page);
  const ai = await fakeAi(page);
  await page.goto("/");
  await opener(page, info).click();
  await ask(page, "How much is delivery?");
  await ai.waitForQuestion(1);
  await ai.emit("text", { delta: "Standard delivery is ₱99" });
  await expect(chat(page).getByText("Standard delivery is ₱99")).toBeVisible();
  await chat(page).getByRole("button", { name: "Stop" }).click();
  await expect(chat(page).getByText("This answer was stopped.")).toBeVisible();
  expect(await ai.stopped()).toBe(true); // the connection is closed, so the API stops paying for the answer
  await expect(panel(page).getByText(/^9 of 10 questions left today/)).toBeVisible(); // it counted

  await chat(page).getByRole("button", { name: "Try again" }).click();
  await ai.waitForQuestion(2);
  expect(ai.asked.map((a) => a.question)).toEqual(["How much is delivery?", "How much is delivery?"]);
  await ai.answer("It's ₱99 per store.");
  await expect(chat(page).getByText("It's ₱99 per store.", { exact: true })).toBeVisible();
  await expect(chat(page).getByText("This answer was stopped.")).toHaveCount(0);
  await expect(chat(page).getByText("How much is delivery?", { exact: false }).filter({ hasText: "You:" })).toHaveCount(1);
});

test("when an answer fails: Claude is busy, the connection breaks, or the API can't be reached", async ({ page }, info) => {
  await fakeApi(page);
  const ai = await fakeAi(page);
  await page.goto("/");
  await opener(page, info).click();
  await ask(page, "Best running shoes?");
  await ai.waitForQuestion(1);
  await ai.emit("error", { message: "Vendora AI is busy right now. Please try again in a minute." });
  await expect(chat(page).getByRole("alert")).toHaveText("Vendora AI is busy right now. Please try again in a minute.");
  await expectNoSeriousA11yProblems(page, "a failed answer");

  await chat(page).getByRole("button", { name: "Try again" }).click();
  await ai.waitForQuestion(2);
  await ai.emit("text", { delta: "Stride Air" });
  await ai.cut();
  await expect(chat(page).getByRole("alert")).toHaveText("The connection was lost before the answer was finished. Please try again.");
  await expect(chat(page).getByText("Stride Air")).toBeVisible();

  await chat(page).getByRole("button", { name: "Try again" }).click();
  await ai.waitForQuestion(3);
  await expect(chat(page).getByRole("alert")).toHaveCount(0);
  await ai.emit("text", { delta: "Stride" });
  await ai.end();
  await expect(chat(page).getByRole("alert")).toHaveText("The connection was lost before the answer was finished. Please try again.");

  ai.refuse = [409, "CONFLICT", "answer_in_progress", "Vendora AI is still answering your last question."];
  await chat(page).getByRole("button", { name: "Try again" }).click();
  await expect(chat(page).getByRole("alert")).toHaveText("Vendora AI is still answering your last question.");

  await page.route("**/api/v1/ai/conversations/*/messages", (route) => route.abort());
  await chat(page).getByRole("button", { name: "Try again" }).click();
  await expect(chat(page).getByRole("alert")).toHaveText("Can't reach Vendora right now. Check your connection and try again.");
  await page.unroute("**/api/v1/ai/conversations/*/messages");
  await chat(page).getByRole("button", { name: "Try again" }).click();
  await ai.waitForQuestion(4);
  await ai.answer("Stride Air Knit.");
  await expect(chat(page).getByText("Stride Air Knit.", { exact: true })).toBeVisible();
  await expect(chat(page).getByRole("alert")).toHaveCount(0);
});

test("limits: switched off, resting, today's questions used up", async ({ page }, info) => {
  await fakeApi(page);
  const ai = await fakeAi(page);
  ai.reason = "ai_off";
  await page.goto("/");
  await opener(page, info).click();
  await expect(alertBox(page, "Vendora AI isn't available yet")).toBeVisible();
  await expect(alertBox(page, "Search and browsing work as usual.")).toBeVisible();
  await expect(box(page)).toBeDisabled();
  await expect(chat(page).getByRole("list", { name: "Suggested questions" })).toHaveCount(0);
  await expectNoSeriousA11yProblems(page, "Vendora AI switched off");
  await page.keyboard.press("Escape");
  // Asked again each time it's opened.
  ai.reason = "ai_resting";
  await opener(page, info).click();
  await expect(alertBox(page, "Vendora AI is resting for today")).toBeVisible();
  await expect(box(page)).toHaveAttribute("placeholder", "Questions are paused until midnight");
  await page.keyboard.press("Escape");
  ai.reason = null;
  ai.leftToday = 1;
  await opener(page, info).click();
  await ask(page, "How much is delivery?");
  await ai.waitForQuestion(1);
  await ai.answer("₱99 per store.");
  await expect(alertBox(page, "You've used today's 10 questions")).toBeVisible();
  await expect(chat(page).getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in");
  await expect(box(page)).toBeDisabled();
  expect(ai.asked).toHaveLength(1);
});

test("a question the API refuses goes back into the box; a full chat starts a new one", async ({ page }, info) => {
  await fakeApi(page);
  const ai = await fakeAi(page);
  await page.goto("/");
  await opener(page, info).click();
  await ask(page, "First?");
  await ai.waitForQuestion(1);
  await ai.answer("One.");
  ai.refuse = [409, "CONFLICT", "chat_full", "This chat has reached 20 questions. Start a new chat to keep asking."];
  await ask(page, "One more?");
  await expect(alertBox(page, "This chat is full")).toBeVisible();
  await expect(box(page)).toHaveValue("One more?");
  await expect(chat(page).getByText("One.", { exact: true })).toBeVisible();
  await chat(page).getByRole("button", { name: "Start a new chat" }).click();
  await expect(chat(page).getByText("One.", { exact: true })).toHaveCount(0);
  await box(page).press("Enter");
  await ai.waitForQuestion(2);
  expect(ai.asked[1]).toMatchObject({ chat: chatId(2), question: "One more?" });
  await ai.answer("Two.");
  // Someone else used up today's budget meanwhile.
  ai.refuse = [503, "SERVICE_UNAVAILABLE", "ai_resting", "Vendora AI is resting for today."];
  await ask(page, "And another?");
  await expect(alertBox(page, "Vendora AI is resting for today")).toBeVisible();
  await expect(box(page)).toHaveValue("And another?");
  await expect(chat(page).getByText("Two.", { exact: true })).toBeVisible();
});

test("the product page: questions go to a chat that knows the product; another product gets its own", async ({ page }) => {
  await fakeProduct(page);
  const ai = await fakeAi(page);
  await page.goto(`/products/${PRODUCT.id}`);
  const card = page.getByRole("region", { name: "Ask about this product" });
  await card.getByRole("button", { name: "What do buyers say?" }).click();
  await ai.waitForQuestion(1);
  await ai.answer("They love the battery.");
  await expect(chat(page).getByText("They love the battery.", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");

  await card.getByRole("textbox", { name: "Ask about this product" }).fill("Is it good for long flights?");
  await card.getByRole("textbox", { name: "Ask about this product" }).press("Enter");
  await ai.waitForQuestion(2);
  await ai.answer("Yes.");
  await page.keyboard.press("Escape");
  expect(ai.started).toEqual([{ scope: "shopper", productId: PRODUCT.id }]);
  expect(ai.asked.map((a) => a.question)).toEqual(["What do buyers say?", "Is it good for long flights?"]);
  // An empty box doesn't open anything.
  await card.getByRole("button", { name: "Send" }).click();
  await expect(panel(page)).toHaveCount(0);

  await page.goto(`/products/${SIMPLE.id}`);
  await page.getByRole("region", { name: "Ask about this product" }).getByRole("button", { name: "Is it good value?" }).click();
  await ai.waitForQuestion(3);
  expect(ai.started[1]).toEqual({ scope: "shopper", productId: SIMPLE.id });
  await ai.answer("It is.");
  await expect(chat(page).getByText("They love the battery.", { exact: true })).toHaveCount(0);
});

test("following a link closes the panel, Back opens it again, and an answer goes on meanwhile", async ({ page }, info) => {
  await fakeProduct(page);
  const ai = await fakeAi(page);
  await page.goto("/");
  await opener(page, info).click();
  await ask(page, "Headphones?");
  await ai.waitForQuestion(1);
  await ai.answer(`Try the [AuraSound Pro](/products/${PRODUCT.id}) or the [Ghost Max](/products/0193c0de-0000-7000-8000-00000000dead).`, { products: [{ ...HEADPHONES, id: PRODUCT.id }, { ...WATCH, inStock: false }] });
  // Sold out: the card says so and can't be added.
  const watch = chat(page).getByRole("list", { name: "Products in this answer" }).getByRole("listitem").nth(1);
  await expect(watch).toContainText("Sold out");
  await expect(watch.getByRole("button")).toHaveCount(0);
  // A product that isn't in the shop has no card and no link, only its name.
  await expect(chat(page).getByText("Ghost Max")).toBeVisible();
  await expect(chat(page).getByRole("link", { name: "Ghost Max" })).toHaveCount(0);
  await ask(page, "How much is delivery?");
  await ai.waitForQuestion(2);
  await chat(page).getByRole("link", { name: "AuraSound Pro", exact: true }).click();
  await expect(page).toHaveURL(`/products/${PRODUCT.id}`);
  await expect(panel(page)).toHaveCount(0);
  await ai.answer("₱99 per store.");
  await page.goBack();
  await expect(panel(page)).toBeVisible();
  await expect(chat(page).getByText("₱99 per store.", { exact: true })).toBeVisible();
  expect(await ai.stopped()).toBe(false);
});

test("a page refresh keeps the chat; New chat starts empty, also after a refresh", async ({ page }, info) => {
  await fakeApi(page);
  const ai = await fakeAi(page);
  await page.goto("/");
  await opener(page, info).click();
  await expect(panel(page).getByRole("button", { name: "New chat" })).toBeDisabled();
  await ask(page, "First?");
  await ai.waitForQuestion(1);
  await ai.answer("One.", { products: [WATCH] });
  await ask(page, "Second?");
  await ai.waitForQuestion(2);
  await page.reload(); // in the middle of an answer
  await opener(page, info).click();
  await expect(chat(page).getByText("One.", { exact: true })).toBeVisible();
  await expect(chat(page).getByRole("list", { name: "Products in this answer" })).toBeVisible();
  await expect(chat(page).getByText("This answer was stopped.")).toBeVisible();
  await chat(page).getByRole("button", { name: "Try again" }).click();
  await ai.waitForQuestion(3);
  await ai.answer("Two.");
  expect(ai.asked.map((a) => [a.chat, a.question])).toEqual([[chatId(1), "First?"], [chatId(1), "Second?"], [chatId(1), "Second?"]]);
  await expect(chat(page).getByText("One.", { exact: true })).toBeVisible();

  await panel(page).getByRole("button", { name: "New chat" }).click();
  await expect(chat(page).getByText("One.", { exact: true })).toHaveCount(0);
  await expect(chat(page).getByRole("button", { name: "How much is delivery?" })).toBeVisible();
  await page.reload();
  await opener(page, info).click();
  await expect(chat(page).getByRole("button", { name: "How much is delivery?" })).toBeVisible();
  await expect(chat(page).getByText("One.", { exact: true })).toHaveCount(0);
});

test("a chat that no longer exists: the question starts a new one", async ({ page }, info) => {
  await fakeApi(page);
  const ai = await fakeAi(page);
  await page.goto("/");
  await opener(page, info).click();
  await ask(page, "First?");
  await ai.waitForQuestion(1);
  await ai.answer("One.");
  ai.chats.delete(chatId(1));
  ai.chats.set("gone", { id: "gone", scope: "shopper", productId: null, signedIn: false, questions: 0, rows: [] }); // so the next one is number 2
  await ask(page, "Second?");
  await ai.waitForQuestion(2);
  expect(ai.asked[1]).toMatchObject({ chat: chatId(2), question: "Second?" });
  await ai.answer("Two.");
  await expect(chat(page).getByText("Two.", { exact: true })).toBeVisible();
});

test("signed in, an expired pass is renewed quietly: same chat, same limits", async ({ page }, info) => {
  const calls = await fakeApi(page, { signedInAs: "CUSTOMER" });
  const ai = await fakeAi(page, { signedIn: true });
  await page.goto("/");
  await expect.poll(() => calls.includes("GET /api/v1/auth/me")).toBe(true);
  await page.waitForLoadState("networkidle");
  ai.passValid = false; // 15 minutes later
  ai.leftToday = 4;
  await opener(page, info).click();
  await expect(panel(page).getByText(/^4 of 30 questions left today/)).toBeVisible(); // not a visitor's 10
  await ask(page, "Where is my order?");
  await ai.waitForQuestion(1);
  await ai.answer("On its way.");
  ai.passValid = false;
  await ask(page, "When will it arrive?");
  await ai.waitForQuestion(2);
  expect(ai.asked.map((a) => a.chat)).toEqual([chatId(1), chatId(1)]);
  expect([...ai.chats.values()].map((c) => c.signedIn)).toEqual([true]);
  await ai.answer("Tomorrow.");
  await expect(chat(page).getByText("On its way.", { exact: true })).toBeVisible();
});

test("signed out elsewhere: the account's chat leaves the screen", async ({ page }, info) => {
  let signedOut = false;
  await fakeApi(page, {
    signedInAs: "CUSTOMER",
    extra: { "GET /api/v1/auth/me": (route) => (signedOut ? json(route, 401, { error: { code: "UNAUTHORIZED", message: "Please sign in to continue." } }) : json(route, 200, { user: user("CUSTOMER") })) }
  });
  const ai = await fakeAi(page, { signedIn: true });
  await page.goto("/");
  await opener(page, info).click();
  await ask(page, "Where is my order?");
  await ai.waitForQuestion(1);
  await ai.answer("[#VD-20931](/orders/VD-20931) is on its way.", { orders: [ORDER] });
  await expect(chat(page).getByRole("list", { name: "Orders in this answer" })).toBeVisible();
  signedOut = true;
  ai.sessionOver = true;
  ai.chats.clear(); // the API says "not yours" to anyone else
  await ask(page, "When will it arrive?");
  await expect(panel(page).getByText(/^Signed out · products and store policies only/)).toBeVisible();
  await expect(chat(page).getByText("VD-20931")).toHaveCount(0);
  await expect(chat(page).getByText(/^Hi! I can find products/)).toBeVisible();
});

test("the API can't be reached: the panel says so, and the question goes out once it answers", async ({ page }, info) => {
  await fakeApi(page);
  const ai = await fakeAi(page);
  ai.statusFails = 3;
  await page.goto("/search");
  await page.goto("/");
  if (phone(info)) {
    await opener(page, info).click();
    await ask(page, "How much is delivery?");
  } else await page.getByRole("button", { name: "Where is my order?" }).click();
  await expect(chat(page).getByRole("alert")).toContainText("Vendora is busy right now.", { timeout: 15_000 });
  expect(ai.asked).toHaveLength(0);
  await chat(page).getByRole("button", { name: "Try again" }).click();
  await ai.waitForQuestion(1);
  expect(ai.asked[0]!.question).toBe(phone(info) ? "How much is delivery?" : "Where is my order?");
});

test("an answer is only text: HTML and links to other sites do nothing", async ({ page }, info) => {
  await fakeApi(page);
  const ai = await fakeAi(page);
  await page.goto("/");
  await opener(page, info).click();
  await ask(page, "Hi?");
  await ai.waitForQuestion(1);
  await ai.answer('<img src=x onerror="document.title=1"> <b>Hello</b> [prize](https://evil.example/win) [pay](//evil.example)');
  await expect(chat(page).getByText('<img src=x onerror="document.title=1"> <b>Hello</b> prize pay', { exact: true })).toBeVisible();
  await expect(chat(page).locator("img, b")).toHaveCount(0);
  await expect(chat(page).getByRole("link")).toHaveCount(0);
});

test("a long answer stays in view while it's written, unless you scroll up to read", async ({ page }, info) => {
  await fakeApi(page);
  const ai = await fakeAi(page);
  await page.goto("/");
  await opener(page, info).click();
  await ask(page, "Tell me everything");
  await ai.waitForQuestion(1);
  const fromEnd = () => chat(page).evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight);
  await ai.emit("text", { delta: Array.from({ length: 40 }, (_, i) => `Line ${i}`).join("\n\n") });
  await expect(chat(page).getByText("Line 39", { exact: true })).toBeInViewport();
  expect(await fromEnd()).toBeLessThan(2);
  await chat(page).evaluate((el) => el.scrollTo(0, 0));
  await ai.emit("text", { delta: "\n\nThe last line" });
  await expect(chat(page).getByText("The last line", { exact: true })).toBeAttached();
  await expect(chat(page).getByText("Line 0", { exact: true })).toBeInViewport();
  expect(await fromEnd()).toBeGreaterThan(300);
});

test("the Home page's ideas ask their whole question", async ({ page }, info) => {
  test.skip(phone(info), "phones have one button there");
  await fakeApi(page);
  const ai = await fakeAi(page);
  await page.goto("/");
  const ideas = [
    ["Try: gift for a runner under ₱2,500", "What's a good gift for a runner under ₱2,500?"],
    ["Compare with similar", "Compare the AuraSound Pro with similar headphones."],
    ["Gift ideas under ₱2,500", "Gift ideas under ₱2,500?"]
  ] as const;
  for (const [i, [label, question]] of ideas.entries()) {
    await page.getByRole("main").getByRole("button", { name: label }).click();
    await ai.waitForQuestion(i + 1);
    expect(ai.asked[i]!.question).toBe(question);
    await ai.answer("Here you go.");
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
  }
  expect(ai.started).toHaveLength(1); // one chat that goes on
});
