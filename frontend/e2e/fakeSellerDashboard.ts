import type { Page, Route } from "@playwright/test";
import { json } from "./fakeApi";
import { NOW, row, sampleOrders } from "./fakeSellerOrders";

// Seller Center's dashboard for the end-to-end tests: GET /seller/dashboard?period=7d|30d answered like the API
// (backend seller/dashboard.service.ts): sales, orders, visits and rating against the period before, sales per
// Philippine day ending today, the 5 latest orders and the tasks. Shapes from openapi.yaml (SellerDashboard). The clock
// is fixed at NOW (Tuesday Nov 17, 3 PM in Manila), like the orders tests.

const DAY = 24 * 60 * 60 * 1000;
/** "2026-11-17": a Philippine day, `back` days before today. */
const manilaDay = (back: number) => new Date(NOW.getTime() + 8 * 60 * 60 * 1000 - back * DAY).toISOString().slice(0, 10);

/** Figma's week (₱184,250): Wed … Mon, then today. */
const WEEK = [2_140_000, 2_490_000, 1_980_000, 2_830_000, 3_175_000, 3_360_000, 2_450_000];

type Dashboard = ReturnType<typeof dashboard>;

export function dashboard(days: 7 | 30) {
  const sales = days === 7 ? WEEK : Array.from({ length: 30 }, (_, i) => (i === 29 ? 2_450_000 : 1_000_000 + (i % 7) * 250_000));
  const chartDays = sales.map((salesCentavos, i) => ({ day: manilaDay(days - 1 - i), salesCentavos }));
  const total = sales.reduce((s, v) => s + v, 0);
  const best = chartDays.reduce((b, d) => (d.salesCentavos > b.salesCentavos ? d : b));
  const orders = sampleOrders();
  return {
    store: { name: "SoundCraft Audio", status: "APPROVED" as string },
    period: { days, from: new Date(`${manilaDay(days - 1)}T00:00:00+08:00`).toISOString(), to: NOW.toISOString() },
    stats: {
      sales: days === 7 ? { centavos: total, previousCentavos: 16_392_000, change: 12.4 as number | null } : { centavos: total, previousCentavos: 0, change: null },
      orders: days === 7 ? { count: 96, previous: 89, change: 8.1 as number | null, toShipToday: 3 } : { count: 402, previous: 380, change: 5.8, toShipToday: 3 },
      visits: days === 7 ? { count: 8412, previous: 8690, change: -3.2 as number | null } : { count: 30_115, previous: 0, change: null },
      rating: { average: 4.9, count: 12_841, change: 0.1 as number | null }
    },
    chart: { days: chartDays, totalCentavos: total, bestDay: best.day as string | null },
    // The newest first, like the API (createdAt desc): Figma's five.
    recentOrders: orders.slice(0, 6).sort((a, b) => b.placedAt.localeCompare(a.placedAt)).slice(0, 5).map(row),
    tasks: [
      { kind: "late", count: 1, title: "1 order is late", detail: "Ship or cancel: not shipped by Nov 19, 6:00 PM, they're cancelled automatically." },
      { kind: "ship_today", count: 2, title: "2 orders to ship today", detail: "Ship by Nov 17, 6:00 PM." },
      { kind: "low_stock", count: 3, title: "3 items are running low", detail: "Fewer than 10 left." }
    ] as { kind: string; count: number; title: string; detail: string }[]
  };
}

type Answer = "ok" | "fail" | "expired";

/**
 * `answers`: the next answers, in order ("fail" a 500, "expired" a 401 that the sign-in refresh fixes); then "ok".
 * `change` edits what's answered (a new store, nothing to do…).
 */
export async function fakeSellerDashboard(page: Page, { answers = [] as Answer[], change = undefined as ((d: Dashboard) => void) | undefined } = {}) {
  const s = { answers: [...answers], periods: [] as string[], refreshes: 0 };
  await page.route(
    (url) => url.pathname === "/api/v1/auth/refresh",
    (r) => {
      s.refreshes++;
      return json(r, 200, { ok: true });
    }
  );
  await page.route(
    (url) => url.pathname === "/api/v1/seller/dashboard",
    async (r: Route) => {
      const period = new URL(r.request().url()).searchParams.get("period") ?? "7d";
      s.periods.push(period);
      const answer = s.answers.shift();
      if (answer === "fail") return json(r, 500, { error: { code: "INTERNAL", message: "Something went wrong on our side. Please try again.", requestId: "e2e" } });
      if (answer === "expired") return json(r, 401, { error: { code: "UNAUTHORIZED", message: "Please sign in to continue.", requestId: "e2e" } });
      if (period !== "7d" && period !== "30d") return json(r, 400, { error: { code: "VALIDATION_ERROR", message: "Some fields are invalid", requestId: "e2e", fields: [{ path: "period", message: "Choose 7d or 30d" }] } });
      const d = dashboard(period === "30d" ? 30 : 7);
      change?.(d);
      return json(r, 200, d);
    }
  );
  return s;
}
