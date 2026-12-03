import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { fakeApi, json, user } from "./fakeApi";

// F2b-2: two-step verification and Google in Sign-in & security, and set-up during a seller's or admin's sign-in. The
// fake server keeps state and follows the API's rules (auth.service.ts, auth.routes.ts, google.service.ts).

const EMAIL = "maria.santos@example.com";
const err = (code: string, message: string, more: object = {}) => ({ error: { code, message, requestId: "e2e", ...more } });
const codes = (from: string) => Array.from({ length: 10 }, (_, i) => `${from}${i}mz-4hx2p`);
const KEY = "JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP";

type Options = { on?: boolean; confirmed?: boolean; role?: "CUSTOMER" | "SELLER"; hasPassword?: boolean; google?: boolean; at?: string; signingIn?: boolean };
async function server(page: Page, { on = false, confirmed = false, role = "CUSTOMER", hasPassword = true, google = false, at = "/account/security", signingIn = false }: Options = {}) {
  const s = { on, confirmed, google, signedIn: !signingIn, step: false, posts: [] as [string, Record<string, string>][] };
  const me = () => ({ ...user(role), twoFactorEnabled: s.on });
  const post = (path: string, answer: (r: Route, b: Record<string, string>) => unknown) => ({
    [`POST ${path}`]: (r: Route) => {
      const b = (r.request().postDataJSON() ?? {}) as Record<string, string>;
      s.posts.push([path, b]);
      return answer(r, b);
    }
  });
  const invalid = (r: Route) => json(r, 400, err("INVALID_CODE", "That code isn't right. Make sure the app shows Vendora and enter its newest code.", { details: { attemptsLeft: 4 } }));
  const reauth = (r: Route) => json(r, 403, err("REAUTH_REQUIRED", "Please confirm it's you to continue."));
  /** Set-up needs a confirmed sign-in, or the sign-in step of a seller or admin. */
  const blocked = (r: Route) => (s.step ? null : !s.signedIn ? json(r, 401, err("UNAUTHORIZED", "Please sign in.")) : s.confirmed ? null : reauth(r));
  await fakeApi(page, {
    extra: {
      "GET /api/v1/auth/me": (r) => (s.signedIn ? json(r, 200, { user: me() }) : json(r, 401, err("UNAUTHORIZED", "Please sign in."))),
      "GET /api/v1/auth/google": (r) => json(r, 200, { enabled: true }),
      "GET /api/v1/auth/google/start": (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<p>Google's account chooser</p>" }),
      "GET /api/v1/auth/sessions": (r) => json(r, 200, { sessions: [] }),
      "GET /api/v1/auth/activity": (r) => json(r, 200, { events: [], nextCursor: null }),
      "GET /api/v1/auth/security": (r) =>
        json(r, 200, {
          email: EMAIL, emailVerified: true, hasPassword, passwordChangedAt: null, accountCreatedAt: "2026-03-01T04:00:00.000Z",
          twoFactor: { enabled: s.on, enabledAt: s.on ? "2026-12-03T04:00:00.000Z" : null, required: role !== "CUSTOMER", backupCodesLeft: s.on ? 10 : 0 },
          confirmMethod: "password", google: { connected: s.google, email: s.google ? EMAIL : null }
        }),
      "GET /api/v1/auth/confirm": (r) => json(r, 200, { method: "password", confirmed: s.confirmed, expiresInSeconds: s.confirmed ? 500 : 0 }),
      ...post("/api/v1/auth/confirm", (r, b) => {
        if (b.password !== "right password") return json(r, 400, err("VALIDATION_ERROR", "Check the form.", { fields: [{ path: "password", message: "That's not your password." }] }));
        s.confirmed = true;
        return json(r, 200, { confirmed: true, expiresInSeconds: 600 });
      }),
      ...post("/api/v1/auth/login", (r) => {
        s.step = true;
        return json(r, 200, { status: "two_factor_setup_required", expiresInSeconds: 600 });
      }),
      ...post("/api/v1/auth/2fa/setup", (r) => blocked(r) ?? (s.on ? json(r, 409, err("CONFLICT", "Two-step verification is already on.")) : json(r, 200, { otpauthUri: "otpauth://totp/Vendora:maria?secret=JBSWY3DPEHPK3PXP&issuer=Vendora", manualKey: KEY }))),
      ...post("/api/v1/auth/2fa/enable", (r, b) => {
        const no = blocked(r);
        if (no) return no;
        if (b.code !== "482917") return invalid(r);
        s.on = true;
        if (!s.step) return json(r, 200, { backupCodes: codes("k") });
        s.step = false;
        s.signedIn = true;
        return json(r, 200, { status: "signed_in", user: me(), csrfToken: "rotated", backupCodes: codes("k") });
      }),
      ...post("/api/v1/auth/2fa/disable", (r, b) => {
        if (b.code !== "482917" && b.backupCode !== "kq7mz-4hx2p") return invalid(r);
        s.on = false;
        return json(r, 200, { enabled: false });
      }),
      ...post("/api/v1/auth/2fa/backup-codes", (r, b) => (b.code === "482917" ? json(r, 200, { backupCodes: codes("n") }) : invalid(r))),
      ...post("/api/v1/auth/google/disconnect", (r) => {
        if (!s.confirmed) return reauth(r);
        s.google = false;
        return json(r, 200, { connected: false });
      }),
      ...post("/api/v1/auth/forgot-password", (r, b) => json(r, 202, { status: "reset_link_sent", email: b.email, expiresInSeconds: 1800 }))
    }
  });
  await page.goto(at);
  return { s, sent: (path: string) => s.posts.filter(([p]) => p === path).map(([, b]) => b) };
}
const confirmWithPassword = async (page: Page) => {
  const dialog = page.getByRole("dialog", { name: "Confirm it's you" });
  await dialog.getByLabel("Password", { exact: true }).fill("right password");
  await dialog.getByRole("button", { name: "Confirm" }).click();
};
const APP_CODE = "6-digit code from the app";
/** The real field lies invisibly over the six boxes, so typing works even if they collapse: check they can be seen. */
const expectCodeBoxes = async (field: Locator) => {
  const box = await field.boundingBox();
  expect(box?.width ?? 0, "code boxes: width").toBeGreaterThan(260);
  expect(box?.height ?? 0, "code boxes: height").toBeGreaterThan(40);
};

test("turn on: confirm, scan or type the key, a wrong code, then save the codes before leaving", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const { sent } = await server(page);
  await page.getByRole("button", { name: "Turn on two-step verification" }).click();
  expect(sent("/api/v1/auth/2fa/setup")).toEqual([]); // nothing starts before the confirmation
  await confirmWithPassword(page);
  await expect(page).toHaveURL(/\/account\/security\/two-step$/);
  await expect(page.getByRole("img", { name: "QR code for your authenticator app" })).toBeVisible();
  await page.getByRole("button", { name: "Copy the key" }).click();
  await expect(page.getByText("Copied", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(KEY.replaceAll(" ", ""));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await expectNoSeriousA11yProblems(page, "set up two-step");

  const submit = page.getByRole("button", { name: "Turn on two-step verification" });
  await expectCodeBoxes(page.getByLabel(APP_CODE));
  await page.getByLabel(APP_CODE).fill("111111");
  await submit.click();
  await expect(page.getByLabel(APP_CODE)).toHaveAccessibleDescription(/That code isn't right/);
  await page.getByLabel(APP_CODE).fill("482917");
  await submit.click();

  await expect(page.getByRole("heading", { level: 1, name: "Save your backup codes" })).toBeFocused();
  await expect(page.getByRole("list", { name: "Your backup codes" }).getByRole("listitem")).toHaveCount(10);
  await expectNoSeriousA11yProblems(page, "backup codes");
  await page.getByRole("button", { name: "Copy codes" }).click();
  await expect(page.getByText("Codes copied")).toBeVisible();
  expect((await page.evaluate(() => navigator.clipboard.readText())).split(/\r?\n/)).toEqual(codes("k")); // Windows' clipboard uses \r\n
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download" }).click()]);
  expect(file.suggestedFilename()).toBe("vendora-backup-codes.txt");
  expect(readFileSync(await file.path(), "utf8")).toContain(codes("k").join("\n"));

  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByLabel("I saved my backup codes")).toHaveAccessibleDescription("Save your codes first, then tick this box");
  await page.getByLabel("I saved my backup codes").check();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page).toHaveURL(/\/account\/security$/);
  await expect(page.getByText("10 of 10 unused")).toBeVisible();
  expect(sent("/api/v1/auth/2fa/setup")).toHaveLength(1); // asking again would replace the secret behind the QR code
});

test("opened directly, the set-up page asks for the confirmation itself", async ({ page }) => {
  await server(page, { at: "/account/security/two-step" });
  await expect(page.getByText("Confirm it's you first")).toBeVisible();
  await expect(page.getByRole("img", { name: "QR code for your authenticator app" })).toHaveCount(0);
  await page.getByRole("button", { name: "Continue" }).click();
  await confirmWithPassword(page);
  await expect(page.getByRole("img", { name: "QR code for your authenticator app" })).toBeVisible();
});

test("the 10 minutes ran out before the code: confirm, and the same code goes again with the same QR code", async ({ page }) => {
  const { s, sent } = await server(page, { confirmed: true, at: "/account/security/two-step" });
  await page.getByLabel(APP_CODE).fill("482917");
  s.confirmed = false;
  await page.getByRole("button", { name: "Turn on two-step verification" }).click();
  await confirmWithPassword(page);
  await expect(page.getByRole("heading", { level: 1, name: "Save your backup codes" })).toBeVisible();
  expect(sent("/api/v1/auth/2fa/enable")).toEqual([{ code: "482917" }, { code: "482917" }]);
  expect(sent("/api/v1/auth/2fa/setup")).toHaveLength(1);
});

test("remove: a wrong code with the tries left, then a backup code, and it's off", async ({ page }) => {
  const { sent } = await server(page, { on: true });
  await page.getByRole("button", { name: "Remove authenticator app" }).click();
  const dialog = page.getByRole("dialog");
  await expectCodeBoxes(dialog.getByRole("textbox"));
  await dialog.getByRole("textbox").fill("111111");
  await dialog.getByRole("button", { name: "Turn off" }).click();
  await expect(dialog.getByRole("textbox")).toHaveAccessibleDescription("That code isn't right. 4 attempts left before a 15-minute pause.");
  await expectNoSeriousA11yProblems(page, "turn off two-step");
  await dialog.getByRole("button", { name: "Use a backup code instead" }).click();
  await dialog.getByLabel("Backup code").fill("kq7mz-4hx2p");
  await dialog.getByRole("button", { name: "Turn off" }).click();
  await expect(dialog).toHaveAccessibleName("Two-step verification is off");
  await dialog.getByRole("button", { name: "OK" }).click();
  await expect(page.getByText("Not set up")).toBeVisible();
  expect(sent("/api/v1/auth/2fa/disable")).toEqual([{ code: "111111" }, { backupCode: "kq7mz-4hx2p" }]);
});

test("get new codes: shown in the page's place, never in the address or the browser's history", async ({ page }) => {
  await server(page, { on: true });
  await page.getByRole("button", { name: "Get new codes" }).click();
  const dialog = page.getByRole("dialog", { name: "Get new backup codes?" });
  await expect(dialog.getByRole("button", { name: /backup code/i })).toHaveCount(0); // the API takes an app code only
  await expectCodeBoxes(dialog.getByRole("textbox"));
  await dialog.getByRole("textbox").fill("482917");
  await dialog.getByRole("button", { name: "Get new codes" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Save your backup codes" })).toBeVisible();
  await expect(page.getByText(codes("n")[0]!)).toBeVisible();
  const kept = await page.evaluate(() => JSON.stringify([location.href, history.state, { ...localStorage }, { ...sessionStorage }]));
  expect(kept).not.toContain("4hx2p");
  await page.getByLabel("I saved my backup codes").check();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sign-in & security" })).toBeVisible();
});

test("sellers can't remove it (it's required for them)", async ({ page }) => {
  await server(page, { on: true, role: "SELLER" });
  await expect(page.getByRole("button", { name: "Get new codes" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove authenticator app" })).toHaveCount(0);
});

test("connect Google: confirm, then Google; the result shows once and leaves the address", async ({ page }) => {
  await server(page);
  await page.getByRole("button", { name: "Connect Google" }).click();
  await confirmWithPassword(page);
  await expect(page.getByText("Google's account chooser")).toBeVisible();
  expect(page.url()).toContain("/api/v1/auth/google/start?mode=connect");
  for (const [query, name, text] of [
    ["google=connected", "Google connected", "signs you straight in"],
    ["error=google_already_used", "Google wasn't connected", "already connected to another Vendora account"],
    ["error=google_cancelled", "Google wasn't connected", "You cancelled at Google, so nothing changed."]
  ] as const) {
    await page.goto(`/account/security?${query}`);
    await expect(page.getByRole("dialog", { name })).toContainText(text);
    await page.getByRole("button", { name: "OK" }).click();
    await expect(page).toHaveURL(/\/account\/security$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
});

test("disconnect Google: confirm, be sure, done, and it can be connected again", async ({ page }) => {
  const { sent } = await server(page, { google: true });
  await page.getByRole("button", { name: "Disconnect Google" }).click();
  await confirmWithPassword(page);
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("Disconnect Google?");
  expect(sent("/api/v1/auth/google/disconnect")).toEqual([]); // confirming who you are isn't agreeing to it
  await dialog.getByRole("button", { name: "Disconnect" }).click();
  await expect(dialog).toHaveAccessibleName("Google disconnected");
  await dialog.getByRole("button", { name: "OK" }).click();
  await expect(page.getByRole("button", { name: "Connect Google" })).toBeVisible();
});

test("a Google-only account needs a password before it can disconnect", async ({ page }) => {
  const { sent } = await server(page, { google: true, hasPassword: false });
  await page.getByRole("button", { name: "Disconnect Google" }).click();
  await page.getByRole("dialog", { name: "Create a password first" }).getByRole("button", { name: "Create a password" }).click();
  await expect(page.getByRole("dialog", { name: "Check your inbox" })).toBeVisible();
  expect(sent("/api/v1/auth/forgot-password")).toEqual([{ email: EMAIL }]);
  expect(sent("/api/v1/auth/google/disconnect")).toEqual([]);
});

test("a seller without two-step sets it up while signing in, saves the codes, and goes on", async ({ page }) => {
  const { sent } = await server(page, { signingIn: true, role: "SELLER", at: "/sign-in?next=%2Forders" });
  await page.getByLabel("Email address").fill(EMAIL);
  await page.getByLabel("Password", { exact: true }).fill("right password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/step=two-factor-setup/);
  await expect(page.getByRole("img", { name: "QR code for your authenticator app" })).toBeVisible();
  await expect(page.getByText(KEY)).toBeVisible();
  await expectNoSeriousA11yProblems(page, "set up two-step at sign-in");
  await expectCodeBoxes(page.getByLabel(APP_CODE));
  await page.getByLabel(APP_CODE).fill("482917");
  await page.getByRole("button", { name: "Turn on and continue" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Save your backup codes" })).toBeVisible();
  await page.getByLabel("I saved my backup codes").check();
  await page.getByRole("button", { name: "Continue to Vendora" }).click();
  await expect(page).toHaveURL(/\/orders$/);
  expect(sent("/api/v1/auth/2fa/setup")).toHaveLength(1);
});

test("the sign-in step is over: says so, with a way back; and cancelling at Google isn't called a failure", async ({ page }) => {
  await server(page, { signingIn: true, at: "/sign-in?step=two-factor-setup" });
  await expect(page.getByRole("alert")).toContainText("Please sign in again");
  await page.getByRole("link", { name: "Back to sign in" }).click();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await page.goto("/sign-in?error=google_cancelled");
  await expect(page.getByRole("alert")).toContainText("You cancelled at Google, so you aren't signed in.");
});
