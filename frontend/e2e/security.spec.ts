import { expect, test, type Page, type Route } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { fakeApi, json, user } from "./fakeApi";

// F2b-1: Sign-in & security. The fake server keeps state and answers like the real one (security.service.ts and
// auth.service.ts), so each flow is tested from the click to what the page shows afterwards.

const EMAIL = "maria.santos@example.com";
const err = (code: string, message: string, more: object = {}) => ({ error: { code, message, requestId: "e2e", ...more } });
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const id = (n: number) => `0193b2c4-0000-7000-8000-${String(n).padStart(12, "0")}`;
const EVENT_TYPES = ["LOGIN_OK", "LOCKED", "PASSWORD_CHANGED", "LOGOUT_ALL", "PASSWORD_RESET", "EMAIL_CHANGED", "TWO_FA_ENABLED", "TWO_FA_DISABLED", "BACKUP_CODE_USED", "BACKUP_CODES_RENEWED", "SESSION_REVOKED", "TOKEN_REUSE_DETECTED", "GOOGLE_CONNECTED", "GOOGLE_DISCONNECTED", "PAYOUT_ACCOUNT_CHANGED"];

type Options = { method?: "app" | "password" | "email"; hasPassword?: boolean; confirmed?: boolean; extra?: Record<string, (r: Route) => unknown> };
async function securityServer(page: Page, { method = "password", hasPassword = true, confirmed = false, extra = {} }: Options = {}) {
  const s = {
    email: EMAIL,
    confirmed,
    codesSent: 0,
    posts: [] as [string, unknown][],
    devices: [
      { id: id(1), device: "Chrome on Windows", deviceType: "desktop", location: null, signedInAt: hoursAgo(30), lastActiveAt: hoursAgo(0), current: true },
      { id: id(2), device: "Safari on iPhone", deviceType: "mobile", location: "Quezon City, PH", signedInAt: hoursAgo(40), lastActiveAt: hoursAgo(2), current: false },
      { id: id(3), device: "Edge on Windows", deviceType: "desktop", location: null, signedInAt: hoursAgo(90), lastActiveAt: hoursAgo(73), current: false }
    ]
  };
  const me = () => ({ ...user("CUSTOMER"), email: s.email });
  const post = (path: string, answer: (body: Record<string, string>, r: Route) => unknown) => ({
    [`POST ${path}`]: (r: Route) => {
      const body = (r.request().postDataJSON() ?? {}) as Record<string, string>;
      s.posts.push([path, body]);
      return answer(body, r);
    }
  });
  await fakeApi(page, {
    extra: {
      "GET /api/v1/auth/me": (r) => json(r, 200, { user: me() }),
      "GET /api/v1/auth/security": (r) =>
        json(r, 200, {
          email: s.email, emailVerified: true, hasPassword, passwordChangedAt: hasPassword ? "2026-09-02T04:00:00.000Z" : null, accountCreatedAt: "2026-03-01T04:00:00.000Z",
          twoFactor: { enabled: method === "app", enabledAt: method === "app" ? "2026-11-02T04:00:00.000Z" : null, required: false, backupCodesLeft: method === "app" ? 8 : 0 },
          confirmMethod: method, google: { connected: !hasPassword, email: hasPassword ? null : EMAIL }
        }),
      "GET /api/v1/auth/sessions": (r) => json(r, 200, { sessions: s.devices }),
      "GET /api/v1/auth/activity": (r) => {
        const q = new URL(r.request().url()).searchParams;
        const from = q.get("before") ? EVENT_TYPES.findIndex((_, i) => id(100 + i) === q.get("before")) + 1 : 0;
        const limit = Number(q.get("limit"));
        const events = EVENT_TYPES.slice(from, from + limit).map((type, i) => ({ id: id(100 + from + i), type, device: "Chrome on Windows", deviceType: "desktop", location: null, createdAt: hoursAgo(from + i) }));
        return json(r, 200, { events, nextCursor: from + limit < EVENT_TYPES.length ? events.at(-1)!.id : null });
      },
      "GET /api/v1/auth/confirm": (r) => json(r, 200, { method, confirmed: s.confirmed, expiresInSeconds: s.confirmed ? 500 : 0 }),
      ...post("/api/v1/auth/confirm/send-code", (_, r) => { s.codesSent++; return json(r, 202, { status: "code_sent", email: "maria.s•••@example.com", expiresInSeconds: 600 }); }),
      ...post("/api/v1/auth/confirm", (b, r) => {
        if (method === "password" ? b.password !== "right password" : b.code !== "482917") {
          return method === "password"
            ? json(r, 400, err("VALIDATION_ERROR", "Check the form.", { fields: [{ path: "password", message: "That's not your password." }], details: { attemptsLeft: 4 } }))
            : json(r, 400, err("INVALID_CODE", "Wrong code."));
        }
        s.confirmed = true;
        return json(r, 200, { confirmed: true, expiresInSeconds: 600 });
      }),
      ...post("/api/v1/auth/email/change", (b, r) => {
        if (!s.confirmed) return json(r, 403, err("REAUTH_REQUIRED", "Confirm it's you first."));
        if (b.newEmail === "taken@example.com") return json(r, 400, err("VALIDATION_ERROR", "Check the form.", { fields: [{ path: "newEmail", message: "Another account already uses this email address." }] }));
        return json(r, 202, { status: "code_sent", email: b.newEmail, codeExpiresInSeconds: 600 });
      }),
      ...post("/api/v1/auth/email/change/confirm", (b, r) => {
        if (b.code !== "111222") return json(r, 400, err("INVALID_CODE", "Wrong code."));
        s.email = "maria.reyes@example.com";
        return json(r, 200, { user: me() });
      }),
      ...post("/api/v1/auth/change-password", (b, r) => {
        if (b.currentPassword !== "right password") return json(r, 400, err("VALIDATION_ERROR", "Check the form.", { fields: [{ path: "currentPassword", message: "That's not your current password." }], details: { attemptsLeft: 3 } }));
        s.devices = s.devices.filter((d) => d.current);
        return json(r, 200, { user: me() });
      }),
      ...post("/api/v1/auth/forgot-password", (b, r) => json(r, 202, { status: "reset_link_sent", email: b.email, expiresInSeconds: 1800 })),
      ...post("/api/v1/auth/sessions/sign-out-others", (_, r) => {
        const signedOut = s.devices.filter((d) => !d.current).length;
        s.devices = s.devices.filter((d) => d.current);
        return json(r, 200, { signedOut });
      }),
      ...post(`/api/v1/auth/sessions/${id(2)}/sign-out`, (_, r) => { s.devices = s.devices.filter((d) => d.id !== id(2)); return json(r, 200, { signedOut: true, current: false }); }),
      ...post(`/api/v1/auth/sessions/${id(3)}/sign-out`, (_, r) => { s.devices = s.devices.filter((d) => d.id !== id(3)); return json(r, 404, err("NOT_FOUND", "That device isn't signed in.")); }),
      ...extra
    }
  });
  await page.goto("/account/security");
  await expect(page.getByRole("heading", { level: 1, name: "Sign-in & security" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "This device" })).toBeVisible();
  const bodies = (path: string) => s.posts.filter(([p]) => p === path).map(([, b]) => b);
  return { s, bodies };
}
const OTP = (page: Page) => page.getByRole("dialog").getByRole("textbox");

test("the page: details, devices, activity and the Delete account card", async ({ page }) => {
  await securityServer(page, { method: "app" });
  const main = page.getByRole("main");
  await expect(main.getByText("Last changed Sep 2, 2026")).toBeVisible();
  await expect(main.getByText("8 of 10 unused")).toBeVisible();
  await expect(main.getByText("Quezon City, PH · 2 hours ago")).toBeVisible();
  await expect(main.getByText("3 days ago", { exact: true })).toBeVisible(); // no place known: no stray dot
  await expect(main.getByText("Signed in · Chrome on Windows")).toBeVisible();
  const danger = main.getByRole("region", { name: "Delete account" });
  await expect(danger.getByText("Permanently delete your account and personal details. Past orders are kept without your name. You'll confirm it's you first.")).toBeVisible();
  await expect(danger.getByRole("button", { name: "Delete account" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await expectNoSeriousA11yProblems(page, "sign-in & security");
});

test("change email: confirm with the password, a taken address, a wrong code, then changed everywhere", async ({ page }) => {
  const { s, bodies } = await securityServer(page);
  const opener = page.getByRole("button", { name: "Change email address" });
  await opener.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("Confirm it's you");
  const password = dialog.getByLabel("Password", { exact: true });
  await expect(password).toBeFocused();
  await password.fill("wrong");
  await password.press("Enter");
  await expect(password).toHaveAccessibleDescription("That's not your password. 4 attempts left before a 15-minute pause.");
  await expectNoSeriousA11yProblems(page, "confirm it's you");
  await password.fill("right password");
  await dialog.getByRole("button", { name: "Confirm" }).click();

  await expect(dialog).toHaveAccessibleName("Change your email");
  const address = dialog.getByLabel("New email address");
  await expect(address).toBeFocused();
  await address.fill("taken@example.com");
  await dialog.getByRole("button", { name: "Send code" }).click();
  await expect(address).toHaveAccessibleDescription("Another account already uses this email address.");
  await address.fill("maria.reyes@example.com");
  await dialog.getByRole("button", { name: "Send code" }).click();

  await expect(dialog).toHaveAccessibleName("Check your new inbox");
  await expect(dialog.getByText(/we sent to maria\.r•••@example\.com/)).toBeVisible();
  await OTP(page).fill("999999");
  await dialog.getByRole("button", { name: "Change email" }).click();
  await expect(OTP(page)).toHaveAccessibleDescription(/That code isn't right/);
  await OTP(page).fill("111222");
  await dialog.getByRole("button", { name: "Change email" }).click();

  await expect(dialog).toHaveAccessibleName("Email address changed");
  await dialog.getByRole("button", { name: "OK" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused(); // keyboard users keep their place
  await expect(page.getByRole("main").getByText("maria.reyes@example.com").filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByRole("main").getByText(EMAIL)).toHaveCount(0); // the side menu too
  expect(s.email).toBe("maria.reyes@example.com");
  expect(bodies("/api/v1/auth/confirm")).toEqual([{ password: "wrong" }, { password: "right password" }]);
});

test("confirm it's you with the authenticator app, and not again within its 10 minutes", async ({ page }) => {
  const { bodies } = await securityServer(page, { method: "app" });
  const opener = page.getByRole("button", { name: "Change email address" });
  await opener.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("enter the 6-digit code from your authenticator app", { exact: false })).toBeVisible();
  await OTP(page).fill("482917");
  await dialog.getByRole("button", { name: "Confirm" }).click();
  await expect(dialog).toHaveAccessibleName("Change your email");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await opener.click();
  await expect(dialog).toHaveAccessibleName("Change your email"); // already confirmed
  expect(bodies("/api/v1/auth/confirm")).toEqual([{ code: "482917" }]);
});

test("a Google-only account: one emailed code to confirm, and Create a password sends the link", async ({ page }) => {
  const { s, bodies } = await securityServer(page, { method: "email", hasPassword: false });
  await expect(page.getByText("Not set — you sign in with Google")).toBeVisible();
  await page.getByRole("button", { name: "Change email address" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/emailed a 6-digit code to maria\.s•••@example\.com/)).toBeVisible();
  await expect(dialog.getByText(/Resend in (1:00|0:5\d)/)).toBeVisible();
  expect(s.codesSent).toBe(1);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);

  await page.getByRole("button", { name: "Create a password" }).click();
  await expect(dialog).toHaveAccessibleName("Check your inbox");
  expect(bodies("/api/v1/auth/forgot-password")).toEqual([{ email: EMAIL }]);
  await dialog.getByRole("button", { name: "OK" }).click();
  await expect(page.getByRole("button", { name: "Create a password" })).toBeFocused();
});

test("the 10 minutes ran out while typing the address: asked again, and the address is kept", async ({ page }) => {
  const { s } = await securityServer(page, { confirmed: true });
  await page.getByRole("button", { name: "Change email address" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("New email address").fill("maria.reyes@example.com");
  s.confirmed = false;
  await dialog.getByRole("button", { name: "Send code" }).click();
  await expect(dialog).toHaveAccessibleName("Confirm it's you");
  await dialog.getByLabel("Password", { exact: true }).fill("right password");
  await dialog.getByRole("button", { name: "Confirm" }).click();
  await expect(dialog.getByLabel("New email address")).toHaveValue("maria.reyes@example.com");
});

test("change password: errors by their fields, other devices gone, and an empty form next time", async ({ page }) => {
  const { bodies } = await securityServer(page);
  const opener = page.getByRole("button", { name: "Change password" });
  await opener.click();
  const dialog = page.getByRole("dialog");
  const [current, next, again] = [dialog.getByLabel("Current password"), dialog.getByLabel("New password", { exact: true }), dialog.getByLabel("Confirm new password")];
  await expect(current).toBeFocused();
  await current.fill("wrong");
  await next.fill("Mango-Rice-Bowl7");
  await again.fill("different");
  await dialog.getByRole("button", { name: "Change password" }).click();
  await expect(again).toHaveAccessibleDescription("The two passwords don't match");
  expect(bodies("/api/v1/auth/change-password")).toEqual([]);
  await again.fill("Mango-Rice-Bowl7");
  await dialog.getByRole("button", { name: "Change password" }).click();
  await expect(current).toHaveAccessibleDescription("That's not your current password. 3 attempts left before a 15-minute pause.");
  await expectNoSeriousA11yProblems(page, "change password");
  await current.fill("right password");
  await dialog.getByRole("button", { name: "Change password" }).click();
  await expect(dialog).toHaveAccessibleName("Password changed");
  await dialog.getByRole("button", { name: "OK" }).click();
  await expect(page.getByText("Safari on iPhone")).toHaveCount(0);
  await expect(opener).toBeFocused();
  await opener.click();
  await expect(current).toHaveValue("");
});

test("devices: sign out one, one that was already gone, then nothing left to sign out", async ({ page }) => {
  await securityServer(page);
  await page.getByRole("button", { name: "Sign out Safari on iPhone" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Safari on iPhone was signed out." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out Safari on iPhone" })).toHaveCount(0);
  await page.getByRole("button", { name: "Sign out Edge on Windows" }).click(); // the API answers 404: already signed out
  await expect(page.getByRole("button", { name: "Sign out Edge on Windows" })).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sign out of all other devices" })).toHaveCount(0);
});

test("devices: sign out of all others; if Vendora can't be reached, it says so and keeps the list", async ({ page }) => {
  let offline = true;
  const { s } = await securityServer(page, {
    extra: {
      "POST /api/v1/auth/sessions/sign-out-others": (r) => {
        if (offline) return r.abort("internetdisconnected");
        s.devices = s.devices.filter((d) => d.current);
        return json(r, 200, { signedOut: 2 });
      }
    }
  });
  const all = page.getByRole("button", { name: "Sign out of all other devices" });
  await all.click();
  await expect(page.getByRole("dialog", { name: "That device is still signed in" })).toBeVisible();
  await page.getByRole("button", { name: "OK" }).click();
  await expect(page.getByText("Safari on iPhone")).toBeVisible();
  offline = false;
  await all.click();
  await expect(page.getByRole("status").filter({ hasText: "Signed out of 2 other devices." })).toBeVisible();
  await expect(all).toHaveCount(0);
});

test("activity: every kind of event has a title, older ones load on request, and Not you? opens the password change", async ({ page }) => {
  await securityServer(page);
  const card = page.locator("section").filter({ has: page.getByRole("heading", { name: "Recent security activity" }) });
  const more = card.getByRole("button", { name: "Show more activity" });
  await expect(card.getByRole("listitem")).toHaveCount(5);
  await more.click();
  await expect(card.getByRole("listitem")).toHaveCount(10);
  await more.click();
  await expect(card.getByRole("listitem")).toHaveCount(EVENT_TYPES.length);
  await expect(more).toHaveCount(0);
  for (const row of await card.getByRole("listitem").all()) await expect(row).not.toHaveText(/undefined|^\s*$/);
  await expect(card.getByRole("button", { name: "Not you?" })).toHaveCount(2); // the two warnings
  await card.getByRole("button", { name: "Not you?" }).first().click();
  await expect(page.getByRole("dialog", { name: "Change your password" })).toBeVisible();
});

test("a part that can't load says so and can be tried again; the rest still works", async ({ page }) => {
  let broken = true;
  await securityServer(page, {
    extra: { "GET /api/v1/auth/activity": (r) => (broken ? json(r, 503, err("SERVICE_UNAVAILABLE", "Try again soon.")) : json(r, 200, { events: [], nextCursor: null })) }
  });
  await expect(page.getByText("We couldn't load your security activity")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Safari on iPhone")).toBeVisible();
  broken = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Nothing yet. Sign-ins and security changes will show here.")).toBeVisible();
});

test("phones: a way back to the account menu, and the tab icons follow Figma", async ({ page }, info) => {
  test.skip(info.project.name !== "phone", "phone layout");
  await securityServer(page);
  const tabs = page.getByRole("navigation", { name: "Main" });
  const color = (tab: string) => tabs.getByRole("link", { name: tab }).locator("svg").evaluate((el) => getComputedStyle(el).color);
  const [navy, grey] = ["rgb(15, 23, 42)", "rgb(100, 116, 139)"]; // #0f172a and #64748b, measured in the Figma export
  expect(await color("Account")).toBe(navy);
  expect(await color("Home")).toBe(grey);
  expect(await color("Categories")).toBe(grey);
  expect(await color("Cart")).toBe(navy); // always
  await page.getByRole("link", { name: "Back to Account" }).click();
  await expect(page).toHaveURL(/\/account$/);
});

// --- F2b-3: Delete account -----------------------------------------------------------------------------------------

const order = (n: number) => ({ id: id(500 + n), number: `VD-${n}` });
const preview = (more: object = {}) => ({ canDelete: true, blocks: [], reviews: 0, draftStore: null, ...more });
const SIGNED_OUT = err("UNAUTHORIZED", "Please sign in to continue.");
const deleteButton = (page: Page) => page.getByRole("main").getByRole("button", { name: "Delete account" });

test("delete account: what's in the way comes first, before anything is asked", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => asked.push(`${r.method()} ${new URL(r.url()).pathname}`));
  await securityServer(page, {
    extra: {
      "GET /api/v1/auth/account/deletion": (r) =>
        json(r, 200, preview({ canDelete: false, blocks: [{ reason: "open_orders", total: 7, orders: [21460, 21459, 21458, 21457, 21456].map(order) }, { reason: "unfinished_refunds", total: 1, orders: [order(21397)] }] }))
    }
  });
  await deleteButton(page).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("You can't delete your account yet");
  await expect(dialog).toHaveAccessibleDescription("Take care of what's listed below first. Then you can delete your account here.");
  await expect(dialog.getByText("Orders that aren't finished")).toBeVisible();
  await expect(dialog.getByText("VD-21460, VD-21459, VD-21458, VD-21457, VD-21456 and 2 more. Pay or cancel unpaid orders, and wait for the others to arrive.")).toBeVisible();
  // A phone once broke "VD-" / "21456" across two lines.
  expect(await dialog.getByText("VD-21456", { exact: true }).evaluate((el) => getComputedStyle(el).whiteSpace)).toBe("nowrap");
  await expect(dialog.getByText("A refund that isn't finished")).toBeVisible();
  await expect(dialog.getByText("VD-21397. The money is on its way back to you. We'll email you when it's sent.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Contact support" })).toHaveCount(0); // only for a store
  await expectNoSeriousA11yProblems(page, "can't delete yet");
  await dialog.getByRole("button", { name: "OK" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(deleteButton(page)).toBeFocused();
  expect(asked.filter((a) => a.includes("/auth/confirm") || a.startsWith("DELETE"))).toEqual([]);
});

test("delete account: a store sends you to support", async ({ page }) => {
  await securityServer(page, { extra: { "GET /api/v1/auth/account/deletion": (r) => json(r, 200, preview({ canDelete: false, blocks: [{ reason: "has_store" }] })) } });
  await deleteButton(page).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Your account has a store")).toBeVisible();
  await expect(dialog.getByText(/Vendora support closes stores/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Contact support" })).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(deleteButton(page)).toBeFocused();
});

test("delete account: confirm it's you, see what goes and what stays, then Home says it's done (once)", async ({ page }) => {
  let deleted = 0;
  let token = "";
  await securityServer(page, {
    extra: {
      "GET /api/v1/auth/account/deletion": (r) => json(r, 200, preview({ reviews: 3, draftStore: "Dina Crafts" })),
      "GET /api/v1/auth/me": (r) => (deleted ? json(r, 401, SIGNED_OUT) : json(r, 200, { user: user("CUSTOMER") })),
      "DELETE /api/v1/auth/account": (r) => {
        deleted++;
        token = r.request().headers()["x-csrf-token"] ?? "";
        return json(r, 200, { deleted: true, csrfToken: "rotated" });
      }
    }
  });
  await deleteButton(page).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("Confirm it's you");
  await expect(dialog).toHaveAccessibleDescription(/^To delete your account, enter your password again\./);
  await dialog.getByLabel("Password", { exact: true }).fill("right password");
  await dialog.getByRole("button", { name: "Confirm" }).click();

  await expect(dialog).toHaveAccessibleName("Delete your account?");
  await expect(dialog).toHaveAccessibleDescription("This can't be undone. You'll be signed out on every device, and we'll email you a receipt.");
  for (const line of ["Your name, email address, phone number and password", "Saved addresses, cart, wishlist and followed stores", "Sign-in history, Google sign-in and Vendora AI chats", "Your store set-up “Dina Crafts” and its documents", "Past orders and payments, for the sellers' and our records", "Your 3 reviews, shown as “Deleted user”", "To remove your reviews too, delete them from your orders first."]) {
    await expect(dialog.getByText(line, { exact: true })).toBeVisible();
  }
  await expectNoSeriousA11yProblems(page, "delete your account?");
  expect(deleted).toBe(0);
  await dialog.getByRole("button", { name: "Delete account" }).click();

  await expect(page).toHaveURL(/\/$/);
  const done = page.getByRole("dialog");
  await expect(done).toHaveAccessibleName("Your account was deleted");
  await expect(done).toHaveAccessibleDescription("You're signed out on every device. We emailed a receipt to maria.s•••@example.com.");
  expect(deleted).toBe(1);
  expect(token).toBe("e2e-token");
  await expectNoSeriousA11yProblems(page, "account deleted");
  await done.getByRole("button", { name: "OK" }).click();
  await expect(done).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0); // shown once
});

test("delete account: refused at the last step because an order came in meanwhile, it shows what's in the way", async ({ page }) => {
  let ordered = false;
  await securityServer(page, {
    confirmed: true, // within the 10 minutes: nothing to ask
    extra: {
      "GET /api/v1/auth/account/deletion": (r) => json(r, 200, ordered ? preview({ canDelete: false, blocks: [{ reason: "open_orders", total: 1, orders: [order(21470)] }] }) : preview()),
      "DELETE /api/v1/auth/account": (r) => {
        ordered = true; // placed in another tab a moment ago
        return json(r, 409, err("CONFLICT", "You have orders that aren't finished yet.", { details: { reason: "open_orders" } }));
      }
    }
  });
  await deleteButton(page).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("Delete your account?");
  await expect(dialog.getByText("What stays, without your name")).toBeVisible();
  await expect(dialog.getByText(/shown as “Deleted user”/)).toHaveCount(0); // no reviews
  await dialog.getByRole("button", { name: "Delete account" }).click();
  await expect(dialog).toHaveAccessibleName("You can't delete your account yet");
  await expect(dialog.getByText("An order that isn't finished")).toBeVisible();
  await expect(dialog.getByText("VD-21470. Pay or cancel it if it's unpaid, or wait for it to arrive.")).toBeVisible();
  await expect(page).toHaveURL(/\/account\/security$/);
});

test("delete account: the 10 minutes ran out before the last click, so it asks again, then deletes", async ({ page }) => {
  let tries = 0;
  const server = await securityServer(page, {
    confirmed: true,
    extra: {
      "GET /api/v1/auth/account/deletion": (r) => json(r, 200, preview()),
      "DELETE /api/v1/auth/account": (r) => {
        if (++tries === 1) {
          server.s.confirmed = false;
          return json(r, 403, err("REAUTH_REQUIRED", "Please confirm it's you to continue."));
        }
        return json(r, 200, { deleted: true, csrfToken: "rotated" });
      }
    }
  });
  await deleteButton(page).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Delete account" }).click();
  await expect(dialog).toHaveAccessibleName("Confirm it's you");
  await dialog.getByLabel("Password", { exact: true }).fill("right password");
  await dialog.getByRole("button", { name: "Confirm" }).click();
  await expect(dialog).toHaveAccessibleName("Delete your account?");
  await dialog.getByRole("button", { name: "Delete account" }).click();
  await expect(page.getByRole("dialog")).toHaveAccessibleName("Your account was deleted");
  expect(tries).toBe(2);
});
