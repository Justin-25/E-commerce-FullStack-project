import type { Page, Route } from "@playwright/test";
import { json } from "./fakeApi";

// Seller Center's orders list for the end-to-end tests: GET /seller/orders and its CSV answered like the API does it
// (backend seller/orders.service.ts list(): "To ship" the earliest ship-by first, the other tabs newest first, a search
// by order number or product name, 20 a page; `counts` and `alerts` for the whole store). Shapes from openapi.yaml
// (SellerOrderList). The time is fixed (NOW, a Tuesday 3 PM in Manila), so "Today, 6 PM" and "Late" don't drift.

export const NOW = new Date("2026-11-17T07:00:00.000Z");
/** Today's 6:00 PM in Manila: the ship-by cutoff (the API's manilaCutoff). */
const CUTOFF = new Date("2026-11-17T10:00:00.000Z");
const manila = (day: string, time: string) => new Date(`2026-${day}T${time}:00+08:00`).toISOString();
const SIX_PM = (day: string) => manila(day, "18:00");

type Status = "PREPARING" | "SHIPPED" | "DELIVERED" | "CANCELLED";
type Line = { title: string; variantName: string; quantity: number; imageUrl: string | null };
export type FakeOrder = {
  id: string;
  number: string;
  placedAt: string;
  customer: { name: string; city: string };
  lines: Line[];
  subtotalCentavos: number;
  status: Status;
  shipBy: string | null;
};

/** The byte-order mark the API puts first, so Excel reads the file as UTF-8. */
const BOM = String.fromCharCode(0xfeff);
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=", "base64");
export const orderId = (n: number) => `0193b2c4-0000-7000-8000-${String(n).padStart(12, "0")}`;
const photo = (name: string) => `https://res.cloudinary.com/e2e/image/upload/${name}.png`;
const aura = (variantName: string): Line => ({ title: "AuraSound Pro Wireless Headphones", variantName, quantity: 1, imageUrl: photo("aura") });
const boom = (quantity = 1): Line => ({ title: "Boom Mini Portable Speaker", variantName: "Dusty Blue", quantity, imageUrl: photo("boom") });

/** Figma's six orders, then 20 more to ship by later days: 23 to ship, so "To ship" has a second page. */
export function sampleOrders(): FakeOrder[] {
  const order = (n: number, number: string, placedAt: string, name: string, city: string, lines: Line[], subtotalCentavos: number, status: Status, shipBy: string | null): FakeOrder => ({
    id: orderId(n),
    number,
    placedAt,
    customer: { name, city },
    lines,
    subtotalCentavos,
    status,
    shipBy
  });
  return [
    order(1, "VD-21458", manila("11-17", "14:41"), "Maria S.", "Manila", [aura("Midnight Black"), boom()], 999_800, "PREPARING", SIX_PM("11-17")),
    order(2, "VD-21447", manila("11-17", "11:05"), "Paolo R.", "Cebu City", [aura("Sand")], 749_900, "PREPARING", SIX_PM("11-17")),
    order(3, "VD-21439", manila("11-14", "21:12"), "Lara M.", "Taguig City", [boom(2)], 499_800, "PREPARING", SIX_PM("11-16")),
    order(4, "VD-21420", manila("11-16", "16:30"), "Andrea L.", "Davao City", [boom()], 249_900, "SHIPPED", null),
    order(5, "VD-21398", manila("11-14", "13:15"), "Mark T.", "Quezon City", [{ ...aura("Black"), title: "QuietWave Travel ANC Headphones" }, aura("Sand"), boom()], 1_249_700, "DELIVERED", null),
    order(6, "VD-21377", manila("11-12", "19:48"), "Jessa D.", "Iloilo City", [boom()], 249_900, "CANCELLED", null),
    ...Array.from({ length: 20 }, (_, k) =>
      order(10 + k, `VD-${21300 + k}`, manila("11-16", `${String(10 + (k % 10)).padStart(2, "0")}:00`), "Rico B.", "Pasig City", [{ title: `Hydra Steel Bottle ${k + 1}`, variantName: "", quantity: 1, imageUrl: null }], 89_900, "PREPARING", SIX_PM(k < 10 ? "11-18" : "11-19"))
    )
  ];
}

const TAB: Record<string, Status | null> = { to_ship: "PREPARING", shipped: "SHIPPED", delivered: "DELIVERED", all: null };
const late = (o: FakeOrder) => o.status === "PREPARING" && o.shipBy !== null && new Date(o.shipBy) <= NOW;

/** The API's search: an order number ("VD-21458", "#21458", "21458") or words from a product's name. */
function matches(o: FakeOrder, q: string): boolean {
  if (!q) return true;
  const number = /^#?\s*(?:vd\s*-?\s*)?(\d{1,9})$/i.exec(q)?.[1];
  if (number && o.number === `VD-${number}`) return true;
  return o.lines.some((l) => l.title.toLowerCase().includes(q.toLowerCase()));
}

function shown(orders: FakeOrder[], q: URLSearchParams, defaultTab: string): FakeOrder[] {
  const tab = q.get("tab") ?? defaultTab;
  const list = orders.filter((o) => (TAB[tab] === null || o.status === TAB[tab]) && matches(o, (q.get("q") ?? "").trim()));
  return tab === "to_ship"
    ? list.sort((a, b) => (a.shipBy ?? "").localeCompare(b.shipBy ?? "") || a.placedAt.localeCompare(b.placedAt))
    : list.sort((a, b) => b.placedAt.localeCompare(a.placedAt));
}

const row = (o: FakeOrder) => {
  const [first] = o.lines;
  return {
    id: o.id,
    number: o.number,
    placedAt: o.placedAt,
    customer: o.customer,
    items: { first: first ?? { title: "", variantName: "", imageUrl: null, quantity: 0 }, moreLines: o.lines.length - 1, units: o.lines.reduce((n, l) => n + l.quantity, 0) },
    subtotalCentavos: o.subtotalCentavos,
    deliveryOption: "STANDARD",
    paymentMethod: "GCASH",
    status: o.status,
    shipBy: o.shipBy,
    late: late(o),
    courier: o.status === "PREPARING" || o.status === "CANCELLED" ? null : "J&T Express",
    trackingNumber: o.status === "PREPARING" || o.status === "CANCELLED" ? null : "JT0001234567",
    shippedAt: o.status === "SHIPPED" || o.status === "DELIVERED" ? manila("11-16", "18:00") : null,
    deliveredAt: o.status === "DELIVERED" ? manila("11-17", "10:00") : null
  };
};

type Answer = "ok" | "fail" | "expired";

/**
 * `list` / `csv`: the next answers to give, in order ("fail" a 500, "expired" a 401 that the sign-in refresh fixes);
 * after them, "ok". The CSV starts with a byte-order mark, like the API's.
 */
export async function fakeSellerOrders(page: Page, { orders = sampleOrders(), list = [] as Answer[], csv = [] as Answer[] } = {}) {
  const s = { orders, list: [...list], csv: [...csv], requests: [] as URLSearchParams[], exports: [] as URLSearchParams[], refreshes: 0 };
  const failed = (r: Route, answer: Answer | undefined) => {
    if (answer === "fail") return json(r, 500, { error: { code: "INTERNAL", message: "Something went wrong on our side. Please try again.", requestId: "e2e" } }).then(() => true);
    if (answer === "expired") return json(r, 401, { error: { code: "UNAUTHORIZED", message: "Please sign in to continue.", requestId: "e2e" } }).then(() => true);
    return Promise.resolve(false);
  };
  await page.route("https://res.cloudinary.com/**", (r) => r.fulfill({ status: 200, contentType: "image/png", body: PIXEL }));
  await page.route(
    (url) => url.pathname === "/api/v1/auth/refresh",
    (r) => {
      s.refreshes++;
      return json(r, 200, { ok: true });
    }
  );
  await page.route(
    (url) => url.pathname === "/api/v1/seller/orders",
    async (r) => {
      const q = new URL(r.request().url()).searchParams;
      s.requests.push(q);
      if (await failed(r, s.list.shift())) return;
      const page = Number(q.get("page") ?? 1);
      const found = shown(s.orders, q, "to_ship");
      const toShip = s.orders.filter((o) => o.status === "PREPARING");
      return json(r, 200, {
        items: found.slice((page - 1) * 20, page * 20).map(row),
        counts: {
          toShip: toShip.length,
          shipped: s.orders.filter((o) => o.status === "SHIPPED").length,
          delivered: s.orders.filter((o) => o.status === "DELIVERED").length,
          all: s.orders.length
        },
        alerts: {
          dueToday: toShip.filter((o) => o.shipBy && new Date(o.shipBy) > NOW && new Date(o.shipBy) <= CUTOFF).length,
          dueBy: CUTOFF.toISOString(),
          late: toShip.filter(late).length
        },
        page,
        pageSize: 20,
        totalItems: found.length,
        totalPages: Math.ceil(found.length / 20)
      });
    }
  );
  await page.route(
    (url) => url.pathname === "/api/v1/seller/orders/export",
    async (r) => {
      const q = new URL(r.request().url()).searchParams;
      s.exports.push(q);
      if (await failed(r, s.csv.shift())) return;
      // The file is newest first in every tab (openapi.yaml exportSellerOrders).
      const lines = shown(s.orders, q, "all").sort((a, b) => b.placedAt.localeCompare(a.placedAt)).map((o) => `${o.number},${o.customer.name},${o.status},${(o.subtotalCentavos / 100).toFixed(2)}`);
      return r.fulfill({
        status: 200,
        headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="vendora-orders-2026-11-17.csv"' },
        body: `${BOM}Order,Customer,Status,Total (PHP)\n${lines.join("\n")}\n`
      });
    }
  );
  return s;
}
