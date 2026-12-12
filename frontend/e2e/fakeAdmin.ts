import { expect, type Page, type Route } from "@playwright/test";
import { fakeApi, json, user } from "./fakeApi";
import { NOW } from "./fakeSellerOrders";

// What every Admin page needs in the end-to-end tests, answered like the API: a signed-in admin with some roles
// (backend admin/access.ts: a page that needs another role is a 403 "missing_role"), "Confirm it's you" with the
// authenticator app (auth/confirm: the code is 123456 here) and the dashboard's numbers (admin/dashboard.service.ts).
// The pages' own fakes (fakeApprovals.ts, …) add their endpoints with `on`. The clock is fixed at NOW, Tuesday
// Nov 17, 3 PM in Manila.

export type AdminRole = "SUPPORT" | "FINANCE" | "MODERATION";
const ROLE_NAME: Record<AdminRole, string> = { SUPPORT: "Support", FINANCE: "Finance", MODERATION: "Moderation" };
export const ADMIN_NAME = "Ops Admin";

type Body = Record<string, unknown>;
export type Call = { params: string[]; query: URLSearchParams; body: Body };
export const err = (code: string, message: string, more: Record<string, unknown> = {}) => ({ error: { code, message, requestId: "e2e", ...more } });
export const invalid = (path: string, message: string) => err("VALIDATION_ERROR", "Some fields are invalid", { fields: [{ path, message }] });
/** What a sensitive decision answers until "Confirm it's you" (checked after the other refusals, like the API). */
export const REAUTH = err("REAUTH_REQUIRED", "Please confirm it's you to continue.");

export type FakeAdmin = {
  roles: AdminRole[];
  /** "Confirm it's you" counts as done (it lasts 10 minutes). */
  confirmed: boolean;
  /** The next answers of any admin request that fails on purpose, by "METHOD /path": a status, once each. */
  fail: Record<string, number[]>;
  /** Every admin request, in order: "POST /admin/applications/…/approve". */
  calls: string[];
  codes: string[];
  /** Adds an endpoint under /api/v1/admin. `role`: who may use it. */
  on: (method: "GET" | "POST", path: RegExp, rule: { role?: AdminRole }, answer: (r: Route, call: Call) => unknown) => Promise<unknown>;
};

const ago = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000).toISOString();
const appId = (n: number) => `0193b2c4-0000-7000-a000-${String(n).padStart(12, "0")}`;

/** Figma's dashboard (November 1–17). */
export const dashboardData = () => ({
  admin: { name: ADMIN_NAME, roles: ["SUPPORT", "FINANCE", "MODERATION"] as AdminRole[] },
  month: "2026-11",
  sales: { gmvCentavos: 1_240_000_000, previousCentavos: 1_129_326_000, change: 9.8 as number | null },
  orders: { count: 8214, previous: 7742, change: 6.1 as number | null },
  waiting: {
    applications: 12,
    oldestApplicationAt: "2026-11-15T04:40:00.000Z" as string | null,
    changesRequested: 3,
    payoutAccountsToCheck: 3,
    flaggedListings: 23,
    refundsNeedingAPerson: 2,
    refundsRetrying: 4,
    payoutsInProgress: 41,
    payoutsInProgressCentavos: 128_460_000
  },
  ordersPerDay: [512, 548, 530, 601, 644, 690, 577, 559, 603, 628, 671, 712, 698, 641].map((orders, i) => ({ day: `2026-11-${String(4 + i).padStart(2, "0")}`, orders })),
  queues: {
    applications: [
      { storeId: appId(1), name: "Lumen Home Studio", businessType: "REGISTERED_BUSINESS", category: "Home & Kitchen" as string | null, submittedAt: "2026-11-15T04:40:00.000Z" as string | null },
      { storeId: appId(2), name: "Kalye Kicks", businessType: "INDIVIDUAL", category: "Fashion", submittedAt: ago(30) },
      { storeId: appId(3), name: "Mabuhay Snacks Co.", businessType: "REGISTERED_BUSINESS", category: "Food & Grocery", submittedAt: ago(25) },
      { storeId: appId(4), name: "TechPinoy Gadgets", businessType: "REGISTERED_BUSINESS", category: "Electronics", submittedAt: ago(5) }
    ],
    flaggedListings: [
      { id: appId(901), source: "BUYER_REPORT", reason: "COUNTERFEIT", createdAt: ago(60), product: { id: appId(801), title: "Smart Watch Ultra 49mm", store: "GadgetHub Manila" } },
      { id: appId(902), source: "AI", reason: "MISLEADING", createdAt: ago(40), product: { id: appId(802), title: "Rose Veil EDP 100ml", store: "Scent & Co." } },
      { id: appId(903), source: "BUYER_REPORT", reason: "MISSING_PERMIT", createdAt: ago(20), product: { id: appId(803), title: "Whitening Serum 50ml", store: "Glowup Manila" } }
    ]
  }
});
export type DashboardData = ReturnType<typeof dashboardData>;

/** "Confirm it's you" with the authenticator app's code. */
export async function confirmItsMe(page: Page, why: string) {
  const dialog = page.getByRole("dialog", { name: "Confirm it's you" });
  await expect(dialog).toContainText(`To ${why}, enter the 6-digit code from your authenticator app.`);
  await dialog.getByRole("textbox").first().pressSequentially("123456");
  await dialog.getByRole("button", { name: "Confirm" }).click();
}

export async function fakeAdmin(page: Page, { roles = ["SUPPORT", "FINANCE", "MODERATION"] as AdminRole[], confirmed = false, dashboard = dashboardData() } = {}): Promise<FakeAdmin & { dashboard: DashboardData }> {
  await page.clock.setFixedTime(NOW);
  await fakeApi(page, {
    signedInAs: "ADMIN",
    extra: {
      "GET /api/v1/auth/me": (r) => json(r, 200, { user: { ...user("ADMIN"), name: ADMIN_NAME, email: "ops@vendora.example", adminRoles: s.roles } }),
      "GET /api/v1/auth/confirm": (r) => json(r, 200, { method: "app", confirmed: s.confirmed, expiresInSeconds: s.confirmed ? 500 : 0 }),
      "POST /api/v1/auth/confirm": (r) => {
        const code = String((r.request().postDataJSON() as Body | null)?.code ?? "");
        s.codes.push(code);
        if (code !== "123456") return json(r, 400, err("INVALID_CODE", "That code isn't right, or it has expired."));
        s.confirmed = true;
        return json(r, 200, { confirmed: true, expiresInSeconds: 600 });
      }
    }
  });
  const s: FakeAdmin & { dashboard: DashboardData } = {
    roles,
    confirmed,
    fail: {},
    calls: [],
    codes: [],
    dashboard,
    on: (method, path, rule, answer) =>
      page.route(
        (url) => url.pathname.startsWith("/api/v1/admin/") && path.test(url.pathname.slice("/api/v1/admin".length)),
        (r) => {
          const req = r.request();
          if (req.method() !== method) return r.fallback();
          const url = new URL(req.url());
          const short = url.pathname.slice("/api/v1".length);
          s.calls.push(`${method} ${short}`);
          if (method === "POST" && req.headers()["x-csrf-token"] !== "e2e-token") return json(r, 403, err("CSRF_INVALID", "Your session changed. Please try again."));
          const status = s.fail[`${method} ${short}`]?.shift();
          if (status) return json(r, status, err("INTERNAL", "Something went wrong on our side. Please try again."));
          if (rule.role && !s.roles.includes(rule.role)) return json(r, 403, err("FORBIDDEN", `This needs the ${ROLE_NAME[rule.role]} role.`, { details: { reason: "missing_role", role: rule.role } }));
          return answer(r, { params: path.exec(url.pathname.slice("/api/v1/admin".length))!.slice(1), query: url.searchParams, body: (method === "POST" ? (req.postDataJSON() as Body | null) : null) ?? {} });
        }
      )
  };
  await s.on("GET", /^\/dashboard$/, {}, (r) => json(r, 200, { ...s.dashboard, admin: { ...s.dashboard.admin, roles: s.roles } }));
  return s;
}
