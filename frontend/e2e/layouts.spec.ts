import { expect, test, type Route } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { HOME } from "./catalogData";
import { fakeAi } from "./fakeAi";
import { fakeApi, json, user } from "./fakeApi";

// The page shells from Figma: store (header, footer, phone tab bar), account, checkout, sign-in, Seller Center, Admin.
// Desktop is 1440 wide, phone is a Pixel 7; some checks only make sense on one of them.

const desktopOnly = (name: string) => test.skip(name !== "desktop", "desktop layout");
const phoneOnly = (name: string) => test.skip(name !== "phone", "phone layout");

test.describe("store layout", () => {
  test("desktop header: search with a category, category links, AI button", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await fakeApi(page);
    await fakeAi(page);
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Hello, sign in Account & orders" })).toHaveAttribute("href", "/sign-in");

    await page.getByRole("combobox", { name: "Search in category" }).selectOption("beauty");
    await page.getByRole("searchbox", { name: "Search Vendora" }).fill("vitamin c serum");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page).toHaveURL(/\/search\?q=vitamin\+c\+serum&category=beauty$/);
    // The box keeps showing what was searched.
    await expect(page.getByRole("searchbox", { name: "Search Vendora" })).toHaveValue("vitamin c serum");

    const categories = page.getByRole("navigation", { name: "Shop by category" });
    await categories.getByRole("link", { name: "Today's deals" }).click();
    await expect(page).toHaveURL(/\/search\?deal=true$/);

    // "Shop with AI" opens Vendora AI's panel (assistant.spec.ts); Escape closes it and focus goes back.
    const shopWithAi = categories.getByRole("button", { name: "Shop with AI" });
    await shopWithAi.click();
    const dialog = page.getByRole("dialog", { name: "Vendora AI" });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(shopWithAi).toBeFocused();
  });

  test("signed in, the header greets you by first name and sellers get a Seller Center link", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await fakeApi(page, { signedInAs: "SELLER" });
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Hello, Maria Account & orders" })).toHaveAttribute("href", "/account");
    await expect(page.getByRole("link", { name: "Seller Center", exact: true })).toHaveAttribute("href", "/seller");
  });

  test("phone: tab bar, menu sheet and search", async ({ page }, info) => {
    phoneOnly(info.project.name);
    await fakeApi(page);
    await fakeAi(page);
    await page.goto("/");
    const tabs = page.getByRole("navigation", { name: "Main" });
    await expect(tabs.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    await tabs.getByRole("link", { name: "Categories" }).click();
    await expect(page).toHaveURL(/\/search$/);
    await expect(tabs.getByRole("link", { name: "Categories" })).toHaveAttribute("aria-current", "page");

    await tabs.getByRole("button", { name: "Ask AI" }).click();
    await expect(page.getByRole("dialog", { name: "Vendora AI" })).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Close chat" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();

    await page.getByRole("button", { name: "Menu" }).click();
    const menu = page.getByRole("dialog", { name: "Menu" });
    await menu.getByRole("link", { name: "Fashion" }).click();
    await expect(menu).toBeHidden();
    await expect(page).toHaveURL(/\/search\?category=fashion$/);

    await page.getByRole("searchbox", { name: "Search Vendora" }).fill("sneakers");
    await page.getByRole("searchbox", { name: "Search Vendora" }).press("Enter");
    // The phone search keeps the category you were browsing.
    await expect(page).toHaveURL(/\/search\?q=sneakers&category=fashion$/);
  });

  test("footer: the newsletter says it isn't part of the demo, other links open an info page", async ({ page }) => {
    await fakeApi(page);
    await page.goto("/");
    const footer = page.getByRole("contentinfo");
    // Desktop and phone footers are both in the page (CSS shows one), so pick the visible one.
    await footer.getByPlaceholder("you@example.com").filter({ visible: true }).fill("maria@example.com");
    await footer.getByRole("button", { name: "Subscribe" }).filter({ visible: true }).click();
    await expect(page.getByRole("dialog", { name: "The newsletter isn't part of this demo" })).toBeVisible();
    await page.keyboard.press("Escape");

    if (test.info().project.name === "phone") await footer.getByText("Company", { exact: true }).filter({ visible: true }).click(); // the folded group
    await footer.getByRole("link", { name: "Careers" }).filter({ visible: true }).click();
    await expect(page).toHaveURL(/\/info\/careers$/);
    await expect(page.getByRole("heading", { name: "Careers" })).toBeVisible();
    await expect(page).toHaveTitle("Careers · Vendora");
  });

  test("no serious accessibility problems on the store layout", async ({ page }) => {
    await fakeApi(page, { signedInAs: "CUSTOMER" });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Great finds from sellers you trust." })).toBeVisible();
    await expectNoSeriousA11yProblems(page, "home");
  });
});

test.describe("account layout", () => {
  test("the account menu marks the current page, and Sign out signs out", async ({ page }, info) => {
    desktopOnly(info.project.name);
    // The fake server remembers the sign-out, like the real one: /auth/me answers 401 afterwards.
    let csrfHeader: string | undefined;
    let signedOut = false;
    await fakeApi(page, {
      signedInAs: "CUSTOMER",
      extra: {
        "POST /api/v1/auth/logout": (route: Route) => {
          csrfHeader = route.request().headers()["x-csrf-token"];
          signedOut = true;
          return json(route, 200, { csrfToken: "after-logout" });
        },
        "GET /api/v1/auth/me": (route: Route) =>
          signedOut ? json(route, 401, { error: { code: "UNAUTHORIZED", message: "Please sign in to continue." } }) : json(route, 200, { user: user("CUSTOMER") })
      }
    });
    await page.goto("/account/addresses");
    const menu = page.getByRole("navigation", { name: "Your account" });
    await expect(menu.getByRole("link", { name: "Addresses" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByText("maria.santos@example.com")).toBeVisible();
    await expectNoSeriousA11yProblems(page, "account");

    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("link", { name: "Hello, sign in Account & orders" })).toBeVisible();
    // The logout request carried the CSRF token (the API refuses it otherwise).
    expect(csrfHeader).toBe("e2e-token");
  });

  test("if Vendora can't be reached, Sign out says you're still signed in", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await fakeApi(page, { signedInAs: "CUSTOMER", extra: { "POST /api/v1/auth/logout": (route: Route) => route.abort("internetdisconnected") } });
    await page.goto("/orders");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByRole("dialog", { name: "You're still signed in" })).toBeVisible();
    await expect(page).toHaveURL(/\/orders$/);
  });
});

test.describe("checkout and sign-in layouts", () => {
  test("checkout has only the slim secure header (no footer or tab bar)", async ({ page }) => {
    await fakeApi(page, { signedInAs: "CUSTOMER" });
    await page.goto("/checkout");
    await expect(page.getByText("Secure checkout").filter({ visible: true })).toBeVisible();
    await expect(page.getByRole("contentinfo")).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
    await expectNoSeriousA11yProblems(page, "checkout");
  });

  test("sign-in pages: brand panel on desktop, a way back to shopping everywhere", async ({ page }, info) => {
    await fakeApi(page);
    const photo: number[] = [];
    page.on("response", (r) => r.url().endsWith("/images/auth-panel.webp") && photo.push(r.status()));
    await page.goto("/sign-in");
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
    const panel = page.getByText("One account. 2M+ products from 12,000 trusted sellers.");
    if (info.project.name === "desktop") {
      await expect(panel).toBeVisible();
      await expect.poll(() => photo).toEqual([200]); // the panel's photo loads…
    } else {
      await expect(panel).toBeHidden();
      await page.waitForLoadState("networkidle");
      expect(photo).toEqual([]); // …and phones, which don't show the panel, never download it.
    }
    await expectNoSeriousA11yProblems(page, "sign-in");
    await page.getByRole("link", { name: "Back to shopping" }).filter({ visible: true }).click();
    await expect(page).toHaveURL(/\/$/);
  });
});

test.describe("Seller Center and Admin layouts", () => {
  test("seller sidebar: the page title is the heading, the menu marks where you are", async ({ page }, info) => {
    await fakeApi(page, { signedInAs: "SELLER" });
    await page.goto("/seller/payouts");
    await expect(page.getByRole("heading", { level: 1, name: "Payouts" })).toBeVisible();
    await expect(page).toHaveTitle("Payouts · Seller Center · Vendora");
    if (info.project.name === "phone") await page.getByRole("button", { name: "Menu" }).click();
    const nav = page.getByRole("navigation", { name: "Seller Center" });
    await expect(nav.getByRole("link", { name: "Payouts" })).toHaveAttribute("aria-current", "page");
    // "Dashboard" is only current on /seller itself, not on every Seller Center page.
    await expect(nav.getByRole("link", { name: "Dashboard" })).not.toHaveAttribute("aria-current", "page");
    // Figma's "Reviews" is hidden until the API has seller reviews (decided 2026-12-10).
    await expect(nav.getByRole("link")).toHaveText(["Dashboard", "Products", "Orders", "Payouts", "Store settings"]);
    await nav.getByRole("link", { name: "Store settings" }).click();
    await expect(page).toHaveURL(/\/seller\/store$/);
    await expect(page.getByRole("heading", { level: 1, name: "Store settings" })).toBeVisible();
    await expectNoSeriousA11yProblems(page, "seller");
  });

  test("admin menu and the dashboard search box", async ({ page }, info) => {
    desktopOnly(info.project.name);
    await fakeApi(page, { signedInAs: "ADMIN" });
    await page.goto("/admin/audit");
    const nav = page.getByRole("navigation", { name: "Admin" });
    await expect(nav.getByRole("link")).toHaveText(["Dashboard", "Seller approvals", "Stores", "Products", "Payouts & refunds", "Users", "Audit log"]);
    await page.getByRole("searchbox", { name: "Search orders, sellers, users" }).fill("maria");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/admin\/users\?q=maria$/);
    await page.getByRole("button", { name: "Ask your data" }).click();
    await expect(page.getByRole("dialog", { name: "Ask your data" })).toBeVisible(); // what it does: askData.spec.ts
    await expectNoSeriousA11yProblems(page, "admin");
  });
});

test("phones never scroll sideways (project rule: no horizontal page scroll)", async ({ page }, info) => {
  phoneOnly(info.project.name);
  for (const [path, role] of [
    ["/", null],
    ["/dev/ui", null],
    ["/sign-in", null],
    ["/sign-up", null],
    ["/sign-in?step=two-factor", null],
    ["/info/privacy", null],
    ["/checkout", "CUSTOMER"],
    ["/orders", "CUSTOMER"],
    ["/seller", "SELLER"],
    ["/admin/users", "ADMIN"]
  ] as const) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await fakeApi(page, { signedInAs: role });
    await page.goto(path);
    await expect(page.locator("main")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `${path} is ${overflow}px wider than the screen`).toBeLessThanOrEqual(0);
  }
});

test("a slow first answer shows 'Waking up the server…' until the API answers (Render's free plan sleeps)", async ({ page }, info) => {
  // The API is asleep: every request takes 7 seconds, like a cold start (shortened). (If anything answered quickly,
  // the website would rightly conclude the server is awake and show nothing.)
  const asleep = (body: unknown) => async (route: Route) => {
    await new Promise((r) => setTimeout(r, 7_000));
    return json(route, 200, body);
  };
  await fakeApi(page, { extra: { "GET /api/v1/auth/me": asleep({ user: user("CUSTOMER") }), "GET /api/v1/categories": asleep({ categories: [] }), "GET /api/v1/home": asleep(HOME) } });
  await page.goto("/");
  const notice = page.getByRole("status").filter({ hasText: "Waking up the server…" });
  await expect(notice).toBeHidden(); // nothing for the first 5 seconds
  await expect(notice).toBeVisible({ timeout: 6_000 });
  if (info.project.name === "phone") {
    // Above the tab bar, not under it.
    const box = await notice.getByText("Waking up the server…").locator("xpath=../..").boundingBox();
    const bar = await page.getByRole("navigation", { name: "Main" }).boundingBox();
    expect(box && bar && box.y + box.height <= bar.y).toBe(true);
  }
  await expect(page.getByRole("link", { name: /Hello, Maria/ }).or(page.getByRole("link", { name: "Account" }))).toBeVisible({ timeout: 5_000 });
  await expect(notice).toBeHidden();
});

test("pages run under the production Content-Security-Policy without anything blocked", async ({ page }) => {
  const blocked: string[] = [];
  page.on("console", (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) blocked.push(m.text());
  });
  await fakeApi(page, { signedInAs: "SELLER" });
  const res = await page.goto("/");
  expect(res?.headers()["content-security-policy"]).toContain("default-src 'self'");
  expect(res?.headers()["x-frame-options"]).toBe("DENY");
  for (const path of ["/sign-in", "/info/privacy", "/seller", "/dev/ui", "/checkout"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
  }
  await page.goto("/dev/ui");
  await page.getByRole("button", { name: "Open a delete confirmation" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(blocked).toEqual([]);
});
