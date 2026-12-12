import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { confirmItsMe } from "./fakeAdmin";
import { fakePeople, figmaPeople, figmaShops, person, personId, shop, shopId } from "./fakePeople";

// F7c: Users (/admin/users, Figma "Users — Desktop", "User Detail — Desktop", "Suspend Account Modal", "Reset Two-Step
// Modal") and Stores (/admin/stores, Figma "Stores — Desktop", "Store Detail — Desktop", "Rename Store Modal"), Support
// only. The fake API follows the backend's rules (fakePeople.ts); the clock is fixed at Tuesday Nov 17, 3 PM in Manila.

test.use({ timezoneId: "Asia/Manila" });

type Info = { project: { name: string } };
const phone = (info: Info) => info.project.name === "phone";
const main = (page: Page) => page.getByRole("main");
/** The list as shown: table rows on wide screens, cards on phones. */
const rows = (page: Page, info: Info) => (phone(info) ? main(page).getByRole("list", { name: /the newest/ }).getByRole("listitem") : main(page).getByRole("table").locator("tbody tr"));
const row = (page: Page, info: Info, text: string) => rows(page, info).filter({ hasText: text });
const ok = (page: Page, name: string) => page.getByRole("dialog", { name }).getByRole("button", { name: "OK" }).click();
const noSideways = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
const user = (n: number) => `/admin/users/${personId(n)}`;
const store = (n: number) => `/admin/stores/${shopId(n)}`;

test("users: the tabs, each account as in Figma, and Back to the list as it was left", async ({ page }, info) => {
  const s = await fakePeople(page);
  await page.goto("/admin/users");
  await expect(page).toHaveTitle("Users · Admin · Vendora");
  await expect(main(page).getByRole("navigation", { name: "Users by role" }).getByRole("link")).toHaveText(["All (6)", "Customers (2)", "Sellers (3)", "Admins (1)", "Locked or suspended (2)"]);
  await expect(main(page)).toContainText("Accounts lock for 15 minutes after 5 failed sign-ins and unlock by themselves.");
  await expect(rows(page, info)).toHaveCount(6);
  const mark = row(page, info, "Mark Tan");
  await expect(mark).toContainText("mark.t@example.com");
  await expect(mark).toContainText("Customer");
  await expect(mark).toContainText("Locked · 12 min");
  await expect(mark).toContainText("Oct 2026", { ignoreCase: true });
  await expect(row(page, info, "Mia Lopez")).toContainText("Suspended");
  await expect(row(page, info, "Ops Admin")).toContainText("Admin");
  await expectNoSeriousA11yProblems(page, "Users");
  await noSideways(page);

  await main(page).getByRole("link", { name: "Sellers (3)" }).click();
  await expect(page).toHaveURL(/\/admin\/users\?tab=sellers$/);
  await expect(rows(page, info)).toHaveCount(3);
  await row(page, info, "Carlo Reyes").getByRole("link", { name: "Carlo Reyes" }).click();
  await expect(page).toHaveURL(new RegExp(`${user(1)}$`));
  await page.getByRole("link", { name: "Back to users" }).click();
  await expect(page).toHaveURL(/\/admin\/users\?tab=sellers$/);
  expect(s.lists.slice(0, 2)).toEqual(["users all", "users sellers"]);
});

test("searching users: by name or email, in the address; nothing found leads on to Stores", async ({ page }, info) => {
  const many = [...figmaPeople(), ...Array.from({ length: 20 }, (_, i) => person(100 + i, `Shopper ${i + 1}`, `shopper${i + 1}@example.com`))];
  const s = await fakePeople(page, { people: many });
  await page.goto("/admin/users");
  await expect(main(page)).toContainText("Showing 1–20 of 26");
  await main(page).getByRole("link", { name: "Next" }).click();
  await expect(rows(page, info)).toHaveCount(6);
  const box = main(page).getByRole("searchbox", { name: "Search name or email" });
  await box.fill("maria.s");
  await box.press("Enter");
  await expect(page).toHaveURL(/\/admin\/users\?q=maria\.s$/);
  await expect(rows(page, info)).toHaveCount(1);
  await expect(main(page).getByRole("status").filter({ hasText: "1 account found" })).toHaveCount(1);
  await main(page).getByRole("searchbox").fill("soundcraft");
  await main(page).getByRole("searchbox").press("Enter");
  await expect(main(page).getByRole("heading", { name: "No accounts match “soundcraft”" })).toBeVisible();
  await main(page).getByRole("link", { name: "Search stores instead" }).click();
  await expect(page).toHaveURL(/\/admin\/stores\?q=soundcraft$/);
  await expect(row(page, info, "SoundCraft Audio")).toBeVisible();
  expect(s.lists).toEqual(expect.arrayContaining(["users all page=2", "users all q=maria.s", "users all q=soundcraft", "stores all q=soundcraft"]));
});

test("Export CSV downloads the tab and search, and says why when it can't", async ({ page }) => {
  const s = await fakePeople(page);
  await page.goto("/admin/users?tab=customers&q=maria");
  await expect(main(page)).toContainText("Showing 1–1 of 1");
  s.fail["POST /admin/users/export"] = [500];
  await page.getByRole("button", { name: "Export CSV" }).click();
  const alert = main(page).getByRole("alert");
  await expect(alert).toContainText("We couldn't export the users");
  const download = page.waitForEvent("download");
  await alert.getByRole("button", { name: "Try again" }).click();
  expect((await download).suggestedFilename()).toBe("vendora-users-customers-2026-11-17.csv");
  await expect(page.getByRole("status").filter({ hasText: "Downloaded vendora-users-customers-2026-11-17.csv" })).toHaveCount(1);
  await expect(alert).toHaveCount(0);
  expect(s.exports).toEqual([{ tab: "customers", q: "maria" }]);
});

test("one account: facts, security activity and admin history, as in Figma", async ({ page }) => {
  await fakePeople(page);
  await page.goto(user(1));
  const account = main(page).getByRole("region", { name: "Carlo Reyes" });
  await expect(account).toContainText("carlo.reyes@example.com · email verified · joined Jan 2023 · last sign-in today, 9:12 AM");
  await expect(account.getByRole("definition")).toHaveText(["On · 7 backup codes left", "Not connected", "2 devices", "14", "SoundCraft Audio · Live", "Not locked"]);
  const activity = main(page).getByRole("region", { name: "Security activity" }).getByRole("listitem");
  await expect(activity).toHaveText([
    "Signed inChrome on Windows · Quezon City · Today, 9:12 AM",
    "Sign-in paused after wrong passwordsSafari on iPhone · Manila · Nov 14, 10:03 PM",
    "Wrong password or codeSafari on iPhone · 112.198.4.20 · Nov 14, 10:02 PM",
    "Two-step verification turned onChrome on Windows · Jan 12, 2023, 11:00 AM"
  ]);
  const history = main(page).getByRole("region", { name: "Admin history" });
  await expect(history).toContainText("Sent a two-step reset linkSam Support · Nov 2, 10:00 AM“Matched a selfie with the ID on file (video call).”");
  await expect(history.getByRole("link", { name: "Open the audit log" })).toHaveAttribute("href", `/admin/audit?target=${personId(1)}`);
  await expectNoSeriousA11yProblems(page, "One account");
  await noSideways(page);
  await account.getByRole("link", { name: "SoundCraft Audio" }).click();
  await expect(page).toHaveURL(new RegExp(`${store(1)}$`));
  await main(page).getByRole("link", { name: "Carlo Reyes" }).click();
  await expect(page).toHaveURL(new RegExp(`${user(1)}$`));
});

test("suspend an account with a reason: its store goes down with it, and reactivating brings both back", async ({ page }, info) => {
  const s = await fakePeople(page);
  await page.goto(user(1));
  await main(page).getByRole("button", { name: "Suspend account" }).click();
  const ask = page.getByRole("dialog", { name: "Suspend Carlo Reyes's account?" });
  await expect(ask).toContainText("They're signed out everywhere at once and can't sign in. Their store SoundCraft Audio is hidden from shoppers;");
  const reason = ask.getByRole("textbox", { name: "Reason (they get it by email)" });
  await expect(reason).toHaveAccessibleDescription("Reactivating the account later brings the store back too.");
  await reason.fill("fake");
  await ask.getByRole("button", { name: "Suspend account" }).click();
  await expect(reason).toHaveAccessibleDescription("Say why (10 characters or more; the person is told)");
  expect(s.calls.filter((c) => c.startsWith("POST"))).toEqual([]);
  await reason.fill("  Selling counterfeit headphones (3 buyer reports).  ");
  await expectNoSeriousA11yProblems(page, "Suspend account");
  await ask.getByRole("button", { name: "Suspend account" }).click();
  await confirmItsMe(page, "suspend this account");
  await expect(page.getByRole("dialog", { name: "The account is suspended" })).toContainText("Carlo Reyes was signed out everywhere and emailed the reason. SoundCraft Audio is hidden from shoppers.");
  await ok(page, "The account is suspended");
  expect(s.decisions).toEqual([["suspend", "Carlo Reyes", "Selling counterfeit headphones (3 buyer reports)."]]);

  await expect(main(page)).toContainText("Suspended by Ops Admin on Nov 17Selling counterfeit headphones (3 buyer reports).They can't sign in, and their store is hidden from shoppers.");
  const account = main(page).getByRole("region", { name: "Carlo Reyes" });
  await expect(account).toContainText("No devices");
  await expect(account.getByRole("button")).toHaveText(["Reactivate account"]);
  await expect(main(page).getByRole("region", { name: "Admin history" }).getByRole("listitem").first()).toContainText("Suspended the accountOps Admin · Today, 3:00 PM“Selling counterfeit headphones (3 buyer reports). · their store too”");

  // The store's own page says why it's down, and where to bring it back.
  await account.getByRole("link", { name: "SoundCraft Audio" }).click();
  await expect(main(page)).toContainText("Down with its owner's account since Nov 17");
  await expect(main(page).getByRole("button", { name: /Reactivate|Suspend/ })).toHaveCount(0);
  await main(page).getByRole("link", { name: "Open the account" }).click();

  await main(page).getByRole("button", { name: "Reactivate account" }).click();
  const back = page.getByRole("dialog", { name: "Reactivate Carlo Reyes's account?" });
  await expect(back).toContainText("They can sign in again, and get an email about it. Their store SoundCraft Audio is open to shoppers again too.");
  await back.getByRole("button", { name: "Reactivate account" }).click(); // "Confirm it's you" still counts
  await expect(page.getByRole("dialog", { name: "The account is active again" })).toContainText("SoundCraft Audio is open to shoppers.");
  await ok(page, "The account is active again");
  await expect(account.getByRole("definition").filter({ hasText: "SoundCraft Audio" })).toHaveText("SoundCraft Audio · Live");
  await page.getByRole("link", { name: "Back to users" }).click();
  await expect(row(page, info, "Carlo Reyes")).toContainText("Active");
});

test("reset two-step verification: how they were checked, then the owner has to confirm", async ({ page }) => {
  const s = await fakePeople(page, { confirmed: true });
  await page.goto(user(1));
  await main(page).getByRole("button", { name: "Reset two-step verification" }).click();
  const ask = page.getByRole("dialog", { name: "Reset two-step verification?" });
  await expect(ask).toContainText("They get an email: nothing changes until they confirm it (24 hours).");
  await ask.getByRole("button", { name: "Send reset link" }).click();
  const how = ask.getByRole("textbox", { name: "How did you check who they are?" });
  await expect(how).toHaveAccessibleDescription("Write how you checked who they are (10 characters or more)");
  await how.fill("Matched a selfie with the ID on file.");
  // Our side fails once: the Modal stays open with the words still in it.
  s.fail[`POST /admin/users/${personId(1)}/two-factor-reset`] = [500];
  await ask.getByRole("button", { name: "Send reset link" }).click();
  await expect(ask.getByRole("alert")).toContainText("Something went wrong on our side");
  await expect(how).toHaveValue("Matched a selfie with the ID on file.");
  await ask.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("dialog", { name: "Reset link sent" })).toContainText("It went to carlo.reyes@example.com and works for 24 hours. Two-step verification stays on until they confirm.");
  await ok(page, "Reset link sent");
  await expect(main(page)).toContainText("Waiting for them to confirm the two-step resetOps Admin sent the link on Nov 17, 3:00 PM. It works until Nov 18, 3:00 PM");
  await expect(main(page).getByRole("region", { name: "Carlo Reyes" })).toContainText("On · 7 backup codes left");
  expect(s.decisions).toEqual([["reset", "Carlo Reyes", "Matched a selfie with the ID on file."]]);
  // A second one replaces the first.
  await main(page).getByRole("button", { name: "Reset two-step verification" }).click();
  await expect(page.getByRole("dialog")).toContainText("The link sent before stops working.");
});

test("what Support can't do: admins, two-step that's off, and an account another admin just suspended", async ({ page }) => {
  const s = await fakePeople(page, { confirmed: true });
  await page.goto(user(6));
  await expect(main(page)).toContainText("Admin accounts are only changed by a command on the server");
  await expect(main(page).getByRole("region", { name: "Ops Admin" }).getByRole("button")).toHaveCount(0);
  await expect(main(page).getByRole("definition").last()).toHaveText("Support · Finance");
  await page.goto(user(2));
  await expect(main(page).getByRole("region", { name: "Maria Santos" }).getByRole("button")).toHaveText(["Suspend account"]);
  await main(page).getByRole("button", { name: "Suspend account" }).click();
  Object.assign(s.people[1]!, { status: "SUSPENDED", suspended: { at: "2026-11-17T06:59:00.000Z", reason: "Chargeback fraud.", by: "Sam Support" } });
  const ask = page.getByRole("dialog");
  await expect(ask).not.toContainText("Their store");
  await ask.getByRole("textbox").fill("Chargebacks on 4 orders.");
  await ask.getByRole("button", { name: "Suspend account" }).click();
  await expect(page.getByRole("dialog", { name: "We didn't suspend the account" })).toContainText("This account is already suspended.");
  await ok(page, "We didn't suspend the account");
  await expect(main(page)).toContainText("Suspended by Sam Support on Nov 17Chargeback fraud.");
  expect(s.decisions).toEqual([]);
});

test("stores: the tabs, each store as in Figma, and a search by owner", async ({ page }, info) => {
  const s = await fakePeople(page, { shops: [...figmaShops(), shop(4, personId(2), "Not Yet Approved", { status: "PENDING", approvedAt: null })] });
  await page.goto("/admin/stores");
  await expect(page).toHaveTitle("Stores · Admin · Vendora");
  await expect(main(page).getByRole("navigation", { name: "Stores by status" }).getByRole("link")).toHaveText(["All (3)", "Live (1)", "Suspended (2)"]);
  await expect(rows(page, info)).toHaveCount(3);
  const sound = row(page, info, "SoundCraft Audio");
  await expect(sound).toContainText("Carlo Reyes · carlo.reyes@example.com");
  await expect(sound).toContainText("4.9 ★");
  await expect(sound).toContainText("Live");
  await expect(row(page, info, "Urban Threads PH")).toContainText("Suspended by Support");
  await expect(row(page, info, "GadgetHub Manila")).toContainText("Down with the account");
  await expect(row(page, info, "GadgetHub Manila")).toContainText("No ratings");
  await expectNoSeriousA11yProblems(page, "Stores");
  await noSideways(page);
  await main(page).getByRole("link", { name: "Suspended (2)" }).click();
  await expect(rows(page, info)).toHaveCount(2);
  const box = main(page).getByRole("searchbox", { name: "Search store, owner or email" });
  await box.fill("jon@");
  await box.press("Enter");
  await expect(page).toHaveURL(/\/admin\/stores\?tab=suspended&q=jon%40$/);
  await expect(rows(page, info)).toHaveCount(1);
  await row(page, info, "Urban Threads PH").getByRole("link", { name: "Urban Threads PH" }).click();
  await page.getByRole("link", { name: "Back to stores" }).click();
  await expect(page).toHaveURL(/\/admin\/stores\?tab=suspended&q=jon%40$/);
  expect(s.lists).toEqual(expect.arrayContaining(["stores all", "stores suspended", "stores suspended q=jon@"]));
});

test("one store, suspended by Support: why, the facts, and reactivate", async ({ page }) => {
  const s = await fakePeople(page);
  await page.goto(store(2));
  await expect(main(page)).toContainText("Suspended by Support on Nov 15Counterfeit listings reported by 3 buyers.Shoppers can't see it; the seller still ships orders already paid; payouts are paused.");
  const card = main(page).getByRole("region", { name: "Urban Threads PH" });
  await expect(card).toContainText("/stores/urban-threads-ph · Fashion · ships from Pasig · approved Mar 2024");
  await expect(card.getByRole("definition")).toHaveText(["Jon Cruz · active", "BPI •••• 2291 · verified", "urban-threads (until Jun 2025)", "57", "1,284", "4.2 ★ · 812 ratings · 3,402 followers", "1"]);
  await expect(card.getByRole("link", { name: "Open its audit log" })).toHaveAttribute("href", `/admin/audit?target=${shopId(2)}`);
  // Shoppers can't open a suspended store, so its address is no link.
  await expect(card.getByRole("link", { name: /\/stores\// })).toHaveCount(0);
  await expectNoSeriousA11yProblems(page, "One store");
  await noSideways(page);
  await card.getByRole("button", { name: "Reactivate store" }).click();
  await page.getByRole("dialog", { name: "Reactivate Urban Threads PH?" }).getByRole("button", { name: "Reactivate store" }).click();
  await confirmItsMe(page, "reactivate this store");
  await ok(page, "The store is live again");
  await expect(card).toContainText("Live");
  await expect(main(page)).not.toContainText("Suspended by Support");
  await expect(card.getByRole("link", { name: /\/stores\/urban-threads-ph/ })).toHaveAttribute("href", "/stores/urban-threads-ph");
  expect(s.decisions).toEqual([["reactivate", "Urban Threads PH"]]);
});

test("suspend a store with a reason; its owner's account stays active", async ({ page }) => {
  const s = await fakePeople(page, { confirmed: true });
  await page.goto(store(1));
  await main(page).getByRole("button", { name: "Suspend store" }).click();
  const ask = page.getByRole("dialog", { name: "Suspend SoundCraft Audio?" });
  await ask.getByRole("button", { name: "Suspend store" }).click();
  const reason = ask.getByRole("textbox", { name: "Reason (the seller gets it by email)" });
  await expect(reason).toHaveAccessibleDescription("Say why (10 characters or more; the seller is told)");
  await reason.fill("Counterfeit listings reported by buyers.");
  await ask.getByRole("button", { name: "Suspend store" }).click();
  await ok(page, "The store is suspended");
  await expect(main(page)).toContainText("Suspended by Support on Nov 17Counterfeit listings reported by buyers.");
  await expect(main(page).getByRole("definition").first()).toHaveText("Carlo Reyes · active");
  expect(s.decisions).toEqual([["suspend", "SoundCraft Audio", "Counterfeit listings reported by buyers."]]);
});

test("rename a store: the new address while typing, a taken name stays next to its field, the old address is kept", async ({ page }) => {
  const s = await fakePeople(page);
  await page.goto(store(2));
  await main(page).getByRole("button", { name: "Rename store" }).click();
  const ask = page.getByRole("dialog", { name: "Rename Urban Threads PH" });
  await expect(ask).toContainText("Links to the old address keep working, and no other store can take the old name.");
  const name = ask.getByRole("textbox", { name: "New store name" });
  await expect(name).toHaveValue("Urban Threads PH");
  await ask.getByRole("button", { name: "Rename store" }).click();
  await expect(name).toHaveAccessibleDescription("That's already the store's name.");
  await name.fill("Vendora Official");
  await expect(name).toHaveAccessibleDescription(/^New address: .*\/stores\/vendora-official$/);
  await ask.getByRole("button", { name: "Rename store" }).click();
  await expect(name).toHaveAccessibleDescription("This name is reserved. Please choose another.");
  await name.fill("SoundCraft Audio");
  await ask.getByRole("button", { name: "Rename store" }).click();
  await confirmItsMe(page, "rename this store");
  // Only now does the API look whether it's taken: back to the form, with its message at the field.
  await expect(name).toHaveAccessibleDescription("This store name is taken (or was another store's name). Please choose another.");
  await name.fill("Urban Threads Manila");
  await ask.getByRole("button", { name: "Rename store" }).click();
  await expect(page.getByRole("dialog", { name: "The store is now Urban Threads Manila" })).toContainText("/stores/urban-threads-manila. The seller was emailed.");
  await ok(page, "The store is now Urban Threads Manila");
  const card = main(page).getByRole("region", { name: "Urban Threads Manila" });
  await expect(card).toContainText("urban-threads-ph (until Nov 2026), urban-threads (until Jun 2025)");
  expect(s.decisions).toEqual([["rename", "Urban Threads PH", "Urban Threads Manila"]]);
});

test("a wrong link, no Support role, and a failed load", async ({ page }) => {
  const s = await fakePeople(page);
  await page.goto("/admin/users/nope");
  await expect(main(page).getByRole("heading", { name: "We couldn't find this account" })).toBeVisible();
  await page.goto(`/admin/stores/${shopId(99)}`);
  await expect(main(page).getByRole("heading", { name: "We couldn't find this store" })).toBeVisible();
  await main(page).getByRole("link", { name: "See all stores" }).click();
  await expect(page).toHaveURL(/\/admin\/stores$/);

  s.roles = ["FINANCE"];
  for (const path of ["/admin/users", user(1), "/admin/stores", store(1)]) {
    await page.goto(path);
    await expect(main(page).getByRole("heading", { name: "This page needs the Support role" })).toBeVisible();
  }
  s.roles = ["SUPPORT"];
  s.fail["GET /admin/stores"] = [500, 500, 500];
  await page.goto("/admin/stores");
  await main(page).getByRole("button", { name: "Try again" }).click({ timeout: 15_000 });
  await expect(main(page)).toContainText("Showing 1–3 of 3");
});

test("the top bar's search follows the admin's roles", async ({ page }, info) => {
  test.skip(phone(info), "The top bar's search is only on desktops (Figma).");
  const s = await fakePeople(page, { roles: ["SUPPORT"] });
  const box = page.getByRole("banner").getByRole("searchbox");
  const search = async (q: string) => {
    await box.fill(q);
    await box.press("Enter");
  };
  await page.goto("/admin");
  await expect(box).toHaveAccessibleName("Search sellers, users");
  await search("carlo");
  await expect(page).toHaveURL(/\/admin\/users\?q=carlo$/);
  await page.goto(store(1));
  await search("urban");
  await expect(page).toHaveURL(/\/admin\/stores\?q=urban$/);
  s.roles = ["FINANCE"];
  await page.goto("/admin");
  await expect(box).toHaveAccessibleName("Search payouts, refunds");
  await search("VD-21458");
  await expect(page).toHaveURL(/\/admin\/money\/refunds\?q=VD-21458$/);
  s.roles = [];
  await page.goto("/admin");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(box).toHaveCount(0);
});
