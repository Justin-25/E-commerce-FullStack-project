import { expect, test, type Page, type Route } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { fakeApi, json } from "./fakeApi";

// F2c-2: two pages people open from emails, signed out: /unsubscribe?token=… (price-drop emails) and
// /account/two-step-reset#token=… (Support's reset of two-step verification). The fake API answers like
// notifications.routes.ts and security.service.ts.

const err = (code: string, message: string, more: object = {}) => ({ error: { code, message, requestId: "e2e", ...more } });
const TOKEN = `0193b2c4-0000-7000-8000-000000000001.${"ab".repeat(32)}`;
const RESET = "Zm9vYmFyYmF6cXV4cXV1eGNvcmdlZ3JhdWx0Z2FycGx5"; // 43 characters, like the API's

async function unsubscribeServer(page: Page, answer: (token: string | null, r: Route) => unknown = (_, r) => json(r, 200, { priceDrops: false })) {
  const asked: (string | null)[] = [];
  await fakeApi(page, {
    extra: {
      "POST /api/v1/notifications/unsubscribe": (r) => {
        const token = new URL(r.request().url()).searchParams.get("token");
        asked.push(token);
        return answer(token, r);
      }
    }
  });
  return asked;
}

test.describe("Unsubscribe", () => {
  test("nothing happens on opening; one button turns price-drop emails off, then OK goes home", async ({ page }) => {
    const asked = await unsubscribeServer(page);
    await page.goto(`/unsubscribe?token=${TOKEN}`);
    await expect(page).toHaveTitle("Stop price-drop emails · Vendora");
    await expect(page.getByRole("heading", { level: 1, name: "Stop price-drop emails?" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Keep getting them" })).toHaveAttribute("href", "/");
    await expectNoSeriousA11yProblems(page, "unsubscribe");
    expect(asked).toEqual([]); // email scanners open links: opening must change nothing

    await page.getByRole("button", { name: "Stop price-drop emails" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toHaveAccessibleName("Price-drop emails are off");
    await expect(dialog).toHaveAccessibleDescription("You won't get them anymore. Emails about your orders and your account still arrive.");
    expect(asked).toEqual([TOKEN]);
    await dialog.getByRole("button", { name: "OK" }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("a changed or cut-off link says so; a link without its token isn't sent at all", async ({ page }) => {
    const asked = await unsubscribeServer(page, (_, r) => json(r, 400, err("VALIDATION_ERROR", "This unsubscribe link isn't valid. Use the Unsubscribe link in your latest price-drop email.")));
    await page.goto(`/unsubscribe?token=${TOKEN.slice(0, -1)}0`);
    const button = page.getByRole("button", { name: "Stop price-drop emails" });
    await button.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toHaveAccessibleName("This link isn't valid");
    await expect(dialog).toHaveAccessibleDescription("It may be cut off or changed. Use the Unsubscribe link in your latest price-drop email.");
    await expectNoSeriousA11yProblems(page, "unsubscribe link not valid");
    await dialog.getByRole("button", { name: "OK" }).click();
    await expect(button).toBeFocused();
    await expect(page).toHaveURL(/\/unsubscribe\?token=/); // stays

    await page.goto("/unsubscribe");
    await page.getByRole("button", { name: "Stop price-drop emails" }).click();
    await expect(page.getByRole("dialog")).toHaveAccessibleName("This link isn't valid");
    expect(asked).toHaveLength(1);
  });

  test("Vendora can't be reached: it says so, and the button works again afterwards", async ({ page }) => {
    let down = true;
    await unsubscribeServer(page, (_, r) => (down ? r.abort("connectionrefused") : json(r, 200, { priceDrops: false })));
    await page.goto(`/unsubscribe?token=${TOKEN}`);
    await page.getByRole("button", { name: "Stop price-drop emails" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toHaveAccessibleName("That didn't work");
    await expect(dialog).toHaveAccessibleDescription(/Can't reach Vendora/);
    await dialog.getByRole("button", { name: "OK" }).click();
    down = false;
    await page.getByRole("button", { name: "Stop price-drop emails" }).click();
    await expect(dialog).toHaveAccessibleName("Price-drop emails are off");
  });
});

async function resetServer(page: Page, answer: (token: string, r: Route) => unknown, signedIn = false) {
  const asked: string[] = [];
  await fakeApi(page, {
    signedInAs: signedIn ? "CUSTOMER" : null,
    extra: {
      "POST /api/v1/auth/two-factor-reset": (r) => {
        const token = String((r.request().postDataJSON() as { token?: string }).token);
        asked.push(token);
        return answer(token, r);
      }
    }
  });
  return asked;
}

test.describe("Confirm two-step reset", () => {
  test("opens signed out, takes the token out of the address bar, and after the reset goes to Sign in", async ({ page }) => {
    const asked = await resetServer(page, (_, r) => json(r, 200, { reset: true }));
    await page.goto(`/account/two-step-reset#token=${RESET}`);
    await expect(page.getByRole("heading", { level: 1, name: "Reset two-step verification?" })).toBeVisible();
    await expect(page).toHaveURL(/\/account\/two-step-reset$/); // no #token= left in the address bar or history
    await expect(page.getByText("You'll be signed out everywhere")).toBeVisible();
    await expectNoSeriousA11yProblems(page, "confirm two-step reset");
    expect(asked).toEqual([]);

    await page.getByRole("button", { name: "Reset two-step verification" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toHaveAccessibleName("Two-step verification is off");
    expect(asked).toEqual([RESET]);
    await expectNoSeriousA11yProblems(page, "two-step reset done");
    await dialog.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
    await expect(page.getByRole("heading", { level: 1, name: "Welcome back" })).toBeVisible();
  });

  test("an expired or used link says so; a link without its token isn't sent at all", async ({ page }) => {
    const asked = await resetServer(page, (_, r) => json(r, 400, err("INVALID_LINK", "This reset link has expired or was already used. Request a new one.")));
    await page.goto(`/account/two-step-reset#token=${RESET}`);
    const button = page.getByRole("button", { name: "Reset two-step verification" });
    await button.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toHaveAccessibleName("This link doesn't work anymore");
    await expect(dialog).toHaveAccessibleDescription("It expired after 24 hours, was already used, or a newer request replaced it. Contact Vendora support for a new one.");
    await dialog.getByRole("button", { name: "OK" }).click();
    await expect(button).toBeFocused();

    await page.goto("/account/two-step-reset");
    await page.getByRole("button", { name: "Reset two-step verification" }).click();
    await expect(page.getByRole("dialog")).toHaveAccessibleName("This link doesn't work anymore");
    expect(asked).toHaveLength(1);
  });

  test("a suspended account hears why; someone still signed in here is signed out by the reset too", async ({ page }) => {
    let suspended = true;
    let resetDone = false;
    await resetServer(
      page,
      (_, r) => {
        if (suspended) return json(r, 403, err("ACCOUNT_SUSPENDED", "This account is suspended. Contact Vendora support for help."));
        resetDone = true;
        return json(r, 200, { reset: true });
      },
      true
    );
    // The reset ends every sign-in, this browser's too: afterwards the API answers "signed out".
    await page.route("**/api/v1/auth/me", (r) => (resetDone ? json(r, 401, err("UNAUTHORIZED", "Please sign in to continue.")) : r.fallback()));
    await page.goto(`/account/two-step-reset#token=${RESET}`);
    await expect(page.getByRole("heading", { level: 1, name: "Reset two-step verification?" })).toBeVisible(); // not sent to the account pages
    await page.getByRole("button", { name: "Reset two-step verification" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toHaveAccessibleName("That didn't work");
    await expect(dialog).toHaveAccessibleDescription("This account is suspended. Contact Vendora support for help.");
    await dialog.getByRole("button", { name: "OK" }).click();

    suspended = false;
    await page.getByRole("button", { name: "Reset two-step verification" }).click();
    await dialog.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
    await expect(page.getByRole("heading", { level: 1, name: "Welcome back" })).toBeVisible(); // signed out: the form, not a redirect away
  });
});
