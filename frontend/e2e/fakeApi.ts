import type { Page, Route } from "@playwright/test";
import { HOME } from "./catalogData";

type Role = "CUSTOMER" | "SELLER" | "ADMIN";
export const user = (role: Role = "CUSTOMER") => ({
  id: "0193b2c4-0000-7000-8000-000000000001",
  email: "maria.santos@example.com",
  name: "Maria Santos",
  role,
  emailVerified: true,
  twoFactorEnabled: role !== "CUSTOMER",
  // An admin with every role (fakeAdmin.ts gives other ones).
  adminRoles: role === "ADMIN" ? ["SUPPORT", "FINANCE", "MODERATION"] : [],
  createdAt: "2026-03-01T00:00:00.000Z"
});

/** The header's category menu (GET /categories), shaped like the real answer. */
export const categories = [
  ["electronics", "Electronics"],
  ["fashion", "Fashion"],
  ["home-kitchen", "Home & Kitchen"],
  ["beauty", "Beauty"]
].map(([slug, name], i) => ({ id: `0193b2c4-0000-7000-8000-00000000000${i}`, slug, name, productCount: 12, children: [] }));

export const EMPTY_CART = {
  groups: [],
  summary: { itemCount: 0, subtotalCentavos: 0, savingsCentavos: 0, deliveryCentavos: 0, totalCentavos: 0, issueCount: 0, canCheckout: false }
};

export const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

/**
 * Fakes the API inside the browser: GET /auth/me answers as `signedInAs` (or 401 when signed out), GET /auth/csrf gives a
 * token, GET /categories gives four categories, GET /home the Home page (catalogData.ts) and, signed in, an empty
 * wishlist (price-drop emails on), an empty cart (and its checkout), no addresses, no orders and no store (fakeSeller.ts
 * fakes one); anything else not given in `extra` is a 404, so a test can't reach a real server by accident.
 */
export async function fakeApi(page: Page, { signedInAs = null as Role | null, extra = {} as Record<string, (route: Route) => unknown> } = {}) {
  const calls: string[] = [];
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    calls.push(`${req.method()} ${path}`);
    const handler = extra[`${req.method()} ${path}`];
    if (handler) return handler(route);
    if (path === "/api/v1/auth/me") return signedInAs ? json(route, 200, { user: user(signedInAs) }) : json(route, 401, { error: { code: "UNAUTHORIZED", message: "Please sign in to continue." } });
    if (path === "/api/v1/auth/refresh") return json(route, 401, { error: { code: "UNAUTHORIZED", message: "Please sign in to continue." } });
    if (path === "/api/v1/auth/csrf") return json(route, 200, { csrfToken: "e2e-token" });
    if (path === "/api/v1/categories") return json(route, 200, { categories });
    if (path === "/api/v1/home") return json(route, 200, HOME);
    if (path === "/api/v1/wishlist/ids" && signedInAs) return json(route, 200, { productIds: [] });
    if (path === "/api/v1/wishlist" && signedInAs) return json(route, 200, { items: [], count: 0, priceDrops: { count: 0, dealsEndAt: null } });
    if (path === "/api/v1/notifications/preferences" && req.method() === "GET" && signedInAs) return json(route, 200, { priceDrops: true });
    // The header asks for these on every page once signed in (cart count, "Deliver to"): empty unless a test fakes them.
    if (path === "/api/v1/cart" && req.method() === "GET" && signedInAs) return json(route, 200, { cart: EMPTY_CART });
    if (path === "/api/v1/addresses" && req.method() === "GET" && signedInAs) return json(route, 200, { addresses: [] });
    // No orders yet (a test with orders fakes them: fakeOrders.ts).
    if (path === "/api/v1/orders" && req.method() === "GET" && signedInAs)
      return json(route, 200, { items: [], counts: { all: 0, toShip: 0, onTheWay: 0, delivered: 0 }, page: 1, pageSize: 10, totalItems: 0, totalPages: 0 });
    // "Open your store" not started (a test with a store fakes it: fakeSeller.ts).
    if (path === "/api/v1/seller/store" && req.method() === "GET" && signedInAs) {
      const twoFactorEnabled = user(signedInAs).twoFactorEnabled;
      return json(route, 200, {
        twoFactorEnabled,
        store: null,
        steps: { storeDetails: false, verification: false, payoutAccount: false },
        missing: [...(twoFactorEnabled ? [] : ["two_factor"]), "store_details", "verification", "gov_id", "payout_account"],
        canSubmit: false
      });
    }
    // No products yet (a test with products fakes them: fakeProducts.ts).
    if (path === "/api/v1/seller/products" && req.method() === "GET" && signedInAs === "SELLER")
      return json(route, 200, { items: [], counts: { all: 0, active: 0, drafts: 0, out_of_stock: 0 }, page: 1, pageSize: 20, totalItems: 0, totalPages: 0 });
    // No orders for the store yet (a test with orders fakes them: fakeSellerOrders.ts).
    if (path === "/api/v1/seller/orders" && req.method() === "GET" && signedInAs === "SELLER")
      return json(route, 200, {
        items: [],
        counts: { toShip: 0, shipped: 0, delivered: 0, all: 0 },
        alerts: { dueToday: 0, dueBy: "2026-11-17T10:00:00.000Z", late: 0 },
        page: 1,
        pageSize: 20,
        totalItems: 0,
        totalPages: 0
      });
    // A new store's dashboard: nothing sold yet (a test with numbers fakes them: fakeSellerDashboard.ts).
    if (path === "/api/v1/seller/dashboard" && req.method() === "GET" && signedInAs === "SELLER") {
      const days = new URL(req.url()).searchParams.get("period") === "30d" ? 30 : 7;
      const today = new Date();
      return json(route, 200, {
        store: { name: "SoundCraft Audio", status: "APPROVED" },
        period: { days, from: today.toISOString(), to: today.toISOString() },
        stats: {
          sales: { centavos: 0, previousCentavos: 0, change: null },
          orders: { count: 0, previous: 0, change: null, toShipToday: 0 },
          visits: { count: 0, previous: 0, change: null },
          rating: { average: 0, count: 0, change: null }
        },
        chart: { days: Array.from({ length: days }, (_, i) => ({ day: new Date(today.getTime() - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10), salesCentavos: 0 })), totalCentavos: 0, bestDay: null },
        recentOrders: [],
        tasks: []
      });
    }
    // A new store's payouts: nothing yet and no payout account (a test with payouts fakes them: fakeSellerPayouts.ts).
    if (path === "/api/v1/seller/payouts" && req.method() === "GET" && signedInAs === "SELLER")
      return json(route, 200, {
        available: { centavos: 0 },
        waiting: { centavos: 0, orders: 0 },
        paidThisMonth: { month: "2026-11", centavos: 0, previousCentavos: 0, change: null },
        account: null,
        schedule: { nextAutomaticAt: "2026-11-23T01:00:00.000Z", minimumCentavos: 10000 },
        canRequest: false,
        cannotRequest: { reason: "no_account", message: "Add a payout account first." },
        history: { items: [], page: 1, pageSize: 20, totalItems: 0, totalPages: 0 }
      });
    // Checkout with that empty cart (a test with a cart fakes checkout itself: fakeCheckout.ts).
    if (path === "/api/v1/checkout/summary" && req.method() === "POST" && signedInAs)
      return json(route, 200, { packages: [], address: null, paymentMethods: [], totals: { subtotalCentavos: 0, deliveryCentavos: 0, discountCentavos: 0, totalCentavos: 0, savingsCentavos: 0 }, canPlaceOrder: false, blockers: ["cart_empty", "no_address"] });
    return json(route, 404, { error: { code: "NOT_FOUND", message: `Not faked in this test: ${req.method()} ${path}` } });
  });
  return calls;
}
