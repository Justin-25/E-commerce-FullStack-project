import { expect, test, type Page, type Route } from "@playwright/test";
import { expectNoSeriousA11yProblems } from "./a11y";
import { fakeApi, json, user } from "./fakeApi";

// F2a: signing in, creating an account, verifying the email, two-step, Google, forgot/reset password. The API is faked
// in the browser with the real answers' shapes (backend/openapi/openapi.yaml), so every state can be shown on demand.

const signedIn = { status: "signed_in", user: user("CUSTOMER"), csrfToken: "rotated-token" };
const nextStep = (status: string) => ({ status, expiresInSeconds: 300 });
const apiError = (code: string, message: string, details?: Record<string, unknown>) => ({ error: { code, message, requestId: "e2e", details } });
const TOKEN = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_ABCDE"; // 43 characters, like the API's reset tokens

/** Answers a POST once per entry in `answers` (the last one repeats) and records each JSON body. */
function sequence(answers: [number, unknown][]) {
  const bodies: Record<string, unknown>[] = [];
  const handler = (route: Route) => {
    bodies.push(route.request().postDataJSON() as Record<string, unknown>);
    const [status, body] = answers[Math.min(bodies.length - 1, answers.length - 1)];
    return json(route, status, body);
  };
  return { handler, bodies };
}

const signInWith = async (page: Page, email = "maria.santos@example.com", password = "correct horse battery") => {
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
};

test("sign in: keep me signed in, CSRF header, then back to the page you came from", async ({ page }) => {
  let csrf: string | null = null;
  const login = sequence([[200, signedIn]]);
  await fakeApi(page, {
    extra: {
      "POST /api/v1/auth/login": (route) => {
        csrf = route.request().headers()["x-csrf-token"] ?? null;
        return login.handler(route);
      }
    }
  });
  await page.goto("/sign-in?next=%2Forders");
  await expect(page).toHaveTitle("Welcome back · Vendora");
  await expect(page.getByLabel("Keep me signed in on this device")).toBeChecked();
  await expect(page.getByRole("link", { name: "Continue with Google" })).toHaveAttribute("href", "/api/v1/auth/google/start?mode=sign_in&keepSignedIn=true");
  await signInWith(page);
  await expect(page).toHaveURL(/\/orders$/);
  expect(login.bodies[0]).toEqual({ email: "maria.santos@example.com", password: "correct horse battery", keepSignedIn: true });
  expect(csrf).toBe("e2e-token");
});

test("sign in: empty fields and a wrong password are explained next to the fields", async ({ page }) => {
  const login = sequence([[401, apiError("INVALID_CREDENTIALS", "Email or password is incorrect.", { attemptsLeft: 2 })]]);
  const calls = await fakeApi(page, { extra: { "POST /api/v1/auth/login": login.handler } });
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByLabel("Email address")).toHaveAccessibleDescription("Enter your email address");
  await expect(page.getByLabel("Password", { exact: true })).toHaveAccessibleDescription("Enter your password");
  expect(calls).not.toContain("POST /api/v1/auth/login");
  await signInWith(page);
  const password = page.getByLabel("Password", { exact: true });
  await expect(password).toHaveAttribute("aria-invalid", "true");
  await expect(password).toHaveAccessibleDescription("Email or password is incorrect. 2 attempts left before a 15-minute pause.");
  await expectNoSeriousA11yProblems(page, "sign-in with an error");
});

test("sign in paused after too many attempts: a countdown, no sign-in button, reset password instead", async ({ page }) => {
  const login = sequence([[429, apiError("ACCOUNT_LOCKED", "Too many attempts.", { retryAfterSeconds: 899 })]]);
  await fakeApi(page, { extra: { "POST /api/v1/auth/login": login.handler } });
  await page.goto("/sign-in");
  await signInWith(page);
  await expect(page.getByText(/sign-in for this account is paused for 14:5\d/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Try again in 14:5\d/ })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Sign in" })).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Sign-in is paused for 15 minutes." })).toBeAttached();
  await page.getByRole("link", { name: "Reset password instead" }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  await expect(page.getByLabel("Email address")).toHaveValue("maria.santos@example.com");
});

test("not verified yet: the right password leads to the code screen, then signed in", async ({ page }) => {
  const login = sequence([[403, apiError("EMAIL_NOT_VERIFIED", "Please verify your email first.")]]);
  const verify = sequence([
    [400, apiError("INVALID_CODE", "That code isn't valid.")],
    [200, signedIn]
  ]);
  await fakeApi(page, { extra: { "POST /api/v1/auth/login": login.handler, "POST /api/v1/auth/verify-email": verify.handler } });
  await page.goto("/sign-in");
  await signInWith(page);
  await expect(page).toHaveURL(/\/verify-email$/);
  await expect(page.getByText("We sent a 6-digit code to maria.s•••@example.com.", { exact: false })).toBeVisible();
  const code = page.getByLabel("6-digit code from the email");
  await code.fill("111111");
  await page.getByRole("button", { name: "Verify email" }).click();
  await expect(code).toHaveAccessibleDescription(/That code isn't right, or it has expired/);
  await code.fill("48 29 17"); // pasted with spaces: only the digits count
  await expect(code).toHaveValue("482917");
  await page.getByRole("button", { name: "Verify email" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("link", { name: /Hello, Maria/ }).or(page.getByRole("link", { name: "Account" }))).toBeVisible();
  expect(verify.bodies[1]).toEqual({ email: "maria.santos@example.com", code: "482917", keepSignedIn: true });
});

test("verify email: a new code only after a minute, and a reload still knows the address", async ({ page }) => {
  await page.clock.install();
  const resend = sequence([[202, { status: "verification_sent", email: "maria.santos@example.com", codeExpiresInSeconds: 600 }]]);
  const register = sequence([[202, { status: "verification_sent", email: "maria.santos@example.com", codeExpiresInSeconds: 600 }]]);
  await fakeApi(page, { extra: { "POST /api/v1/auth/register": register.handler, "POST /api/v1/auth/resend-verification": resend.handler } });
  await page.goto("/sign-up");
  await page.getByLabel("Full name").fill("Maria Santos");
  await page.getByLabel("Email address").fill("maria.santos@example.com");
  await page.getByLabel("Password", { exact: true }).fill("mangoes in manila");
  await page.getByLabel(/I agree to the/).check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText(/Resend in 0:(59|60)|Resend in 1:00/)).toBeVisible();
  await page.reload();
  await expect(page.getByText("We sent a 6-digit code to maria.s•••@example.com.", { exact: false })).toBeVisible();
  await page.clock.fastForward("01:01");
  await page.getByRole("button", { name: "Resend code" }).click();
  await expect(page.getByRole("status").filter({ hasText: "We sent a new code." })).toBeAttached();
  expect(resend.bodies).toEqual([{ email: "maria.santos@example.com" }]);
  await expect(page.getByText(/Resend in 0:[56]\d|Resend in 1:00/)).toBeVisible();
});

test("two-step: a wrong code, then a backup code instead, trusting this device", async ({ page }) => {
  const login = sequence([[200, nextStep("two_factor_required")]]);
  const verify = sequence([
    [400, apiError("INVALID_CODE", "Wrong code.", { attemptsLeft: 4 })],
    [200, signedIn]
  ]);
  await fakeApi(page, { extra: { "POST /api/v1/auth/login": login.handler, "POST /api/v1/auth/2fa/verify": verify.handler } });
  await page.goto("/sign-in?next=%2Fwishlist");
  await signInWith(page);
  await expect(page).toHaveURL(/\/sign-in\?step=two-factor&next=%2Fwishlist$/);
  await expect(page.getByRole("heading", { name: "Two-step verification" })).toBeVisible();
  await expectNoSeriousA11yProblems(page, "two-step code");
  const code = page.getByLabel("6-digit code from your authenticator app");
  await expect(code).toBeFocused();
  await code.fill("123456");
  await page.getByLabel("Trust this device for 30 days").check();
  await page.getByRole("button", { name: "Verify and sign in" }).click();
  await expect(code).toHaveAccessibleDescription("That code isn't right. 4 tries left.");
  await page.getByRole("button", { name: "Use a backup code instead" }).click();
  await expect(page.getByRole("heading", { name: "Use a backup code" })).toBeVisible();
  await page.getByLabel("Backup code").fill("kq7mz-4hx2p");
  await page.getByRole("button", { name: "Verify and sign in" }).click();
  await expect(page).toHaveURL(/\/wishlist$/);
  expect(verify.bodies).toEqual([
    { code: "123456", trustDevice: true },
    { backupCode: "kq7mz-4hx2p", trustDevice: true }
  ]);
});

test("two-step that took too long: back to sign in, with a note", async ({ page }) => {
  const verify = sequence([[400, apiError("CHALLENGE_EXPIRED", "Please sign in again.")]]);
  await fakeApi(page, { extra: { "POST /api/v1/auth/2fa/verify": verify.handler } });
  await page.goto("/sign-in?step=two-factor");
  await page.getByLabel("6-digit code from your authenticator app").fill("123456");
  await page.getByRole("button", { name: "Verify and sign in" }).click();
  await expect(page.getByText("That took a while, so for your security the sign-in started over.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
});

test("Google: start, come back to the page you wanted; errors and the connect step", async ({ page }) => {
  let signedInNow = false;
  const link = sequence([
    [401, apiError("INVALID_CREDENTIALS", "Email or password is incorrect.", { attemptsLeft: 3 })],
    [200, nextStep("two_factor_required")]
  ]);
  await fakeApi(page, {
    extra: {
      "GET /api/v1/auth/google/start": (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<p>Google's account chooser</p>" }),
      "GET /api/v1/auth/me": (route) => (signedInNow ? json(route, 200, { user: user("CUSTOMER") }) : json(route, 401, apiError("UNAUTHORIZED", "Please sign in."))),
      "POST /api/v1/auth/google/link": link.handler
    }
  });
  // Leaving for Google keeps the wanted page in this tab; coming back signed in to "/" opens it.
  await page.goto("/sign-in?next=%2Forders");
  await page.getByRole("link", { name: "Continue with Google" }).click();
  await expect(page.getByText("Google's account chooser")).toBeVisible();
  signedInNow = true;
  await page.goto("/");
  await expect(page).toHaveURL(/\/orders$/);

  // The callback's errors and steps.
  signedInNow = false;
  await page.goto("/sign-in?error=google_account_mismatch");
  await expect(page.getByRole("alert")).toContainText("connected to a different Google account");
  await page.goto("/sign-in?step=google-link");
  await expect(page.getByRole("heading", { name: "Connect Google to your account" })).toBeVisible();
  const password = page.getByLabel("Password", { exact: true });
  await password.fill("wrong password");
  await page.getByRole("button", { name: "Connect and sign in" }).click();
  await expect(password).toHaveAccessibleDescription("That password isn't right. 3 attempts left before a 15-minute pause.");
  await password.fill("correct horse battery");
  await page.getByRole("button", { name: "Connect and sign in" }).click();
  await expect(page).toHaveURL(/\/sign-in\?step=two-factor$/);
  expect(link.bodies.at(-1)).toEqual({ password: "correct horse battery" });
});

test("Google switched off on the server: no Google buttons", async ({ page }) => {
  await fakeApi(page, { extra: { "GET /api/v1/auth/google": (route) => json(route, 200, { enabled: false }) } });
  await page.goto("/sign-in");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Continue with Google" })).toHaveCount(0);
  await expect(page.getByText("or sign in with email")).toHaveCount(0);
  await page.goto("/sign-up");
  await expect(page.getByRole("button", { name: "Create account" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign up with Google" })).toHaveCount(0);
});

test("create account: strength meter, rules, terms required, a leaked password refused, then the code screen", async ({ page }) => {
  const register = sequence([
    [400, { error: { code: "VALIDATION_ERROR", message: "Check the highlighted fields.", requestId: "e2e", fields: [{ path: "password", message: "This password has appeared in a data breach. Choose another." }] } }],
    [202, { status: "verification_sent", email: "maria.santos@example.com", codeExpiresInSeconds: 600 }]
  ]);
  const calls = await fakeApi(page, { extra: { "POST /api/v1/auth/register": register.handler } });
  await page.goto("/sign-up");
  await expect(page).toHaveTitle("Create your account · Vendora");
  const password = page.getByLabel("Password", { exact: true });
  await password.fill("abc");
  await expect(page.getByText("Weak — add more characters")).toBeVisible();
  await expect(page.getByRole("list", { name: "Password rules" }).getByRole("listitem").first()).toHaveText("At least 8 characters (not yet)");
  await password.fill("mangoes in manila");
  await expect(page.getByText("Strong password")).toBeVisible();
  await expect(page.getByRole("list", { name: "Password rules" }).getByRole("listitem").first()).toHaveText("At least 8 characters (done)");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");

  await page.getByLabel("Full name").fill("Maria Santos");
  await page.getByLabel("Email address").fill("maria.santos@example.com");
  await page.getByRole("button", { name: "Create account" }).click();
  const terms = page.getByRole("checkbox", { name: /I agree to the/ });
  await expect(terms).toHaveAccessibleDescription("Please agree to the Terms and Privacy Policy to continue");
  expect(calls).not.toContain("POST /api/v1/auth/register");
  await expectNoSeriousA11yProblems(page, "create account with errors");

  await terms.check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(password).toHaveAccessibleDescription(/This password has appeared in a data breach/);
  await password.fill("Mango-Rice-Bowl7");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/verify-email$/);
  expect(register.bodies.at(-1)).toEqual({ name: "Maria Santos", email: "maria.santos@example.com", password: "Mango-Rice-Bowl7" });
});

test("forgot password: the same answer whether or not the account exists", async ({ page }) => {
  const forgot = sequence([[202, { status: "reset_link_sent", email: "maria.santos@example.com", expiresInSeconds: 1800 }]]);
  await fakeApi(page, { extra: { "POST /api/v1/auth/forgot-password": forgot.handler } });
  await page.goto("/forgot-password");
  await page.getByLabel("Email address").fill("maria.santos@example.com");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
  await expect(page.getByText("If an account exists for maria.santos@example.com, you'll get a reset link in a few minutes.", { exact: false })).toBeVisible();
  await expect(page.getByText(/Resend in 0:[56]\d|Resend in 1:00/)).toBeVisible();
  expect(forgot.bodies).toEqual([{ email: "maria.santos@example.com" }]);
});

test("reset password: the token leaves the address bar, passwords must match, then signed in", async ({ page }) => {
  const reset = sequence([[200, signedIn]]);
  await fakeApi(page, { extra: { "POST /api/v1/auth/reset-password": reset.handler } });
  await page.goto(`/reset-password#token=${TOKEN}`);
  await expect(page.getByRole("heading", { name: "Create a new password" })).toBeVisible();
  await expect(page).toHaveURL(/\/reset-password$/); // no #token=… left behind
  await page.getByLabel("New password", { exact: true }).fill("Mango-Rice-Bowl7");
  await page.getByLabel("Confirm new password").fill("Mango-Rice-Bowl8");
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByLabel("Confirm new password")).toHaveAccessibleDescription("The two passwords don't match");
  await page.getByLabel("Confirm new password").fill("Mango-Rice-Bowl7");
  await expect(page.getByLabel("Confirm new password")).toHaveAccessibleDescription("Passwords match");
  await expectNoSeriousA11yProblems(page, "reset password");
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(reset.bodies).toEqual([{ token: TOKEN, password: "Mango-Rice-Bowl7", keepSignedIn: false }]);
});

test("reset password: an old or incomplete link asks for a new one", async ({ page }) => {
  const reset = sequence([[400, apiError("INVALID_LINK", "This link has expired.")]]);
  await fakeApi(page, { extra: { "POST /api/v1/auth/reset-password": reset.handler } });
  await page.goto(`/reset-password#token=${TOKEN}`);
  await page.getByLabel("New password", { exact: true }).fill("Mango-Rice-Bowl7");
  await page.getByLabel("Confirm new password").fill("Mango-Rice-Bowl7");
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByText("This reset link has expired or was already used.", { exact: false })).toBeVisible();
  await page.getByRole("link", { name: "Get a new reset link" }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  // Opened without its token (a link cut short by an email app). A fresh page load: going from /reset-password to
  // /reset-password#token=… only changes the part after #, which doesn't reload the page.
  await page.goto("/reset-password");
  await expect(page.getByText("This reset link is incomplete. Please ask for a new one.")).toBeVisible();
});

test("no open redirect: ?next= pointing at another website ends on Vendora's home page", async ({ page }) => {
  const login = sequence([[200, signedIn]]);
  await fakeApi(page, { extra: { "POST /api/v1/auth/login": login.handler } });
  await page.goto("/sign-in?next=%2F%2Fevil.example%2Fphish");
  await signInWith(page);
  await expect(page).toHaveURL("/");
});

test("signed-in people skip the sign-in pages, and the header's Sign in comes back to the page", async ({ page }, info) => {
  await fakeApi(page, { signedInAs: "CUSTOMER" });
  await page.goto("/sign-in?next=%2Forders");
  await expect(page).toHaveURL(/\/orders$/);
  if (info.project.name !== "desktop") return; // the header's account link is the desktop header's
  // Signed out now: a newer fake answers instead (Playwright tries the last added route first). Removing the old one
  // first left a gap where the page's requests reached the real proxy.
  await fakeApi(page);
  await page.goto("/info/privacy");
  await expect(page.getByRole("link", { name: /Hello, sign in/ })).toHaveAttribute("href", "/sign-in?next=%2Finfo%2Fprivacy");
});

test("every sign-in page: no serious accessibility problems", async ({ page }) => {
  await fakeApi(page);
  for (const path of ["/sign-in", "/sign-up", "/verify-email", "/forgot-password", `/reset-password#token=${TOKEN}`, "/sign-in?step=google-link", "/sign-in?step=two-factor-setup"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoSeriousA11yProblems(page, path);
  }
});
