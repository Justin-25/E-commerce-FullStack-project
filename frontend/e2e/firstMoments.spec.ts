import { expect, test, type Page, type Route } from "@playwright/test";
import { json, user } from "./fakeApi";
import { PRODUCT, fakeProduct } from "./fakeProduct";
import { fakeStore, type Follow } from "./fakeStore";

// Right after a page loads, GET /auth/me hasn't answered yet, so the site doesn't know who's there. A button that needs
// an account then waits for that answer: it never sends a signed-in person to sign in (useSignedInAction.ts).

const main = (page: Page) => page.getByRole("main");
const heart = (page: Page) => main(page).getByRole("button", { name: "Save to wishlist", exact: true });
const signInUrl = (path: string) => new RegExp(`/sign-in\\?next=${encodeURIComponent(path)}$`);

/** GET /auth/me that answers when the test says who it is: an account, or nobody. */
function lateMe() {
  let tell!: (signedIn: boolean) => void;
  const who = new Promise<boolean>((resolve) => (tell = resolve));
  return {
    tell,
    "GET /api/v1/auth/me": async (r: Route) => ((await who) ? json(r, 200, { user: user("CUSTOMER") }) : json(r, 401, { error: { code: "UNAUTHORIZED", message: "Please sign in to continue." } }))
  };
}

function savedList() {
  const saved = new Set<string>();
  return {
    saved,
    "GET /api/v1/wishlist/ids": (r: Route) => json(r, 200, { productIds: [...saved] }),
    [`PUT /api/v1/wishlist/${PRODUCT.id}`]: (r: Route) => {
      saved.add(PRODUCT.id);
      return json(r, 200, { saved: true, count: saved.size });
    }
  };
}

test("a heart pressed before the site knows who you are still saves for a signed-in person", async ({ page }) => {
  const { tell, ...me } = lateMe();
  const { saved, ...wishlist } = savedList();
  await fakeProduct(page, { extra: { ...me, ...wishlist } });
  await page.goto(`/products/${PRODUCT.id}`);
  await heart(page).click();
  await page.waitForTimeout(300); // long enough to see the sign-in page, if it opened
  await expect(page).toHaveURL(`/products/${PRODUCT.id}`);
  tell(true);
  await expect(heart(page)).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => [...saved]).toEqual([PRODUCT.id]);
  await expect(page).toHaveURL(`/products/${PRODUCT.id}`);
});

test("a visitor is sent to sign in once that's known, and comes back to the page", async ({ page }) => {
  const { tell, ...me } = lateMe();
  const { saved, ...wishlist } = savedList();
  await fakeProduct(page, { extra: { ...me, ...wishlist } });
  await page.goto(`/products/${PRODUCT.id}`);
  await heart(page).click();
  tell(false);
  await expect(page).toHaveURL(signInUrl(`/products/${PRODUCT.id}`));
  expect([...saved]).toEqual([]);
});

test("someone who left the page meanwhile isn't pulled to sign in", async ({ page }) => {
  const { tell, ...me } = lateMe();
  await fakeProduct(page, { extra: { ...me } });
  await page.goto(`/products/${PRODUCT.id}`);
  await heart(page).click();
  await main(page).getByRole("link", { name: /SoundCraft Audio/ }).first().click();
  await expect(page).toHaveURL("/stores/soundcraft-audio");
  tell(false);
  await page.waitForTimeout(500);
  await expect(page).toHaveURL("/stores/soundcraft-audio");
});

test("Report this listing opens its form for a signed-in person", async ({ page }) => {
  const { tell, ...me } = lateMe();
  await fakeProduct(page, { extra: { ...me } });
  await page.goto(`/products/${PRODUCT.id}`);
  await main(page).getByRole("button", { name: "Report this listing" }).click();
  tell(true);
  await expect(page.getByRole("dialog", { name: "Report this listing" })).toBeVisible();
  await expect(page).toHaveURL(`/products/${PRODUCT.id}`);
});

test("the API can't say who you are: the buttons work like a visitor's", async ({ page }) => {
  const follow: Follow = { following: false, followerCount: 999 };
  await fakeStore(page, { follow, extra: { "GET /api/v1/auth/me": (r: Route) => json(r, 500, { error: { code: "INTERNAL", message: "Something went wrong." } }) } });
  await page.goto("/stores/soundcraft-audio");
  const button = main(page).getByRole("button", { name: "Follow", exact: true });
  await expect(button).not.toHaveAttribute("aria-disabled", "true", { timeout: 10_000 }); // the site asks three times first
  await button.click();
  await expect(page).toHaveURL(signInUrl("/stores/soundcraft-audio"), { timeout: 10_000 });
  expect(follow.following).toBe(false);
});

test("Follow is dimmed until it's known who you are, then follows for a signed-in person", async ({ page }) => {
  const { tell, ...me } = lateMe();
  const follow: Follow = { following: false, followerCount: 999 };
  await fakeStore(page, { signedInAs: "CUSTOMER", follow, extra: { ...me } });
  await page.goto("/stores/soundcraft-audio");
  const button = main(page).getByRole("button", { name: /^(Follow|Following)$/ });
  await expect(button).toHaveAttribute("aria-disabled", "true");
  tell(true);
  await button.click(); // waits until it can be pressed
  await expect(button).toHaveText("Following");
  await expect.poll(() => follow.following).toBe(true);
  await expect(page).toHaveURL("/stores/soundcraft-audio");
});
