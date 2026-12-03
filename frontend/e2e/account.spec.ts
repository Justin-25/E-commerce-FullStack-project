import { expect, test, type Page, type Route } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { fakeApi, json, user } from "./fakeApi";

// The account menu sits beside the page from 1024px up. Below that it's hidden, so /account shows it as a page: without
// it, phones and tablets had no way to sign out (missed in F2a, which only tested signing out on desktop).

/** A fake server that remembers the sign-out, like the real one: /auth/me answers 401 afterwards. */
async function signedInShopper(page: Page) {
  const state = { signedOut: false, csrf: undefined as string | undefined };
  await fakeApi(page, {
    extra: {
      "POST /api/v1/auth/logout": (route: Route) => {
        state.csrf = route.request().headers()["x-csrf-token"];
        state.signedOut = true;
        return json(route, 200, { csrfToken: "after-logout" });
      },
      "GET /api/v1/auth/me": (route: Route) =>
        state.signedOut ? json(route, 401, { error: { code: "UNAUTHORIZED", message: "Please sign in to continue." } }) : json(route, 200, { user: user("CUSTOMER") })
    }
  });
  return state;
}

for (const [name, width, height] of [
  ["a small phone", 360, 740],
  ["a tablet held upright", 820, 1180],
  ["the last size without the side menu", 1023, 768]
] as const) {
  test(`${name} (${width}px): the Account tab opens the menu, and Sign out signs out`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const server = await signedInShopper(page);
    await page.goto("/");
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Account" }).click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByRole("heading", { level: 1, name: "Account" })).toBeVisible();
    const main = page.getByRole("main");
    // The desktop menu holds the address too, hidden at this size.
    await expect(main.getByText("maria.santos@example.com").filter({ visible: true })).toHaveCount(1);
    for (const [label, href] of [
      ["Orders", "/orders"],
      ["Addresses", "/account/addresses"],
      ["Wishlist", "/wishlist"],
      ["Sign-in & security", "/account/security"]
    ]) {
      await expect(main.getByRole("link", { name: label })).toHaveAttribute("href", href);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await expectNoSeriousA11yProblems(page, `account menu at ${width}px`);

    await main.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/);
    expect(server.signedOut).toBe(true);
    expect(server.csrf).toBe("e2e-token"); // the API refuses a sign-out without it
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Account" })).toHaveAttribute("href", "/sign-in");
  });
}

test("from 1024px the menu is beside the page: /account opens Sign-in & security, with one Sign out", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await signedInShopper(page);
  await page.goto("/account");
  await expect(page).toHaveURL(/\/account\/security$/);
  await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
});

test("turning a tablet sideways on the menu page moves on to Sign-in & security", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await signedInShopper(page);
  await page.goto("/account");
  await expect(page.getByRole("heading", { level: 1, name: "Account" })).toBeVisible();
  await page.setViewportSize({ width: 1180, height: 820 });
  await expect(page).toHaveURL(/\/account\/security$/);
});

test("a phone that can't reach Vendora says you're still signed in", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fakeApi(page, { signedInAs: "CUSTOMER", extra: { "POST /api/v1/auth/logout": (route: Route) => route.abort("internetdisconnected") } });
  await page.goto("/account");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("dialog", { name: "You're still signed in" })).toBeVisible();
  await expect(page).toHaveURL(/\/account$/);
});

test("signed out, /account asks you to sign in and comes back", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/account");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Faccount$/);
});
