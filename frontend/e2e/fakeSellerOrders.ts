import type { Page, Route } from "@playwright/test";
import { json } from "./fakeApi";

// Seller Center's orders for the end-to-end tests, answered like the API does it (backend seller/orders.service.ts):
// - the list, GET /seller/orders, and its CSV (list(): "To ship" the earliest ship-by first, the other tabs newest first,
//   a search by order number or product name, 20 a page; `counts` and `alerts` for the whole store);
// - one order, GET /seller/orders/:id (load(): the full address only while it's to ship or on its way, the timeline and
//   what's next in the API's words, the earnings), "Mark as shipped" (PUT …/shipment, ship()) and "Cancel order"
//   (POST …/cancel, cancel()).
// Shapes from openapi.yaml (SellerOrderList, SellerOrder). The time is fixed (NOW, a Tuesday 3 PM in Manila), so
// "Today, 6 PM" and "Late" don't drift.

export const NOW = new Date("2026-11-17T07:00:00.000Z");
/** Today's 6:00 PM in Manila: the ship-by cutoff (the API's manilaCutoff). */
const CUTOFF = new Date("2026-11-17T10:00:00.000Z");
const manila = (day: string, time: string) => new Date(`2026-${day}T${time}:00+08:00`).toISOString();
const SIX_PM = (day: string) => manila(day, "18:00");
const DAY = 24 * 60 * 60 * 1000;
const later = (iso: string, days: number) => new Date(new Date(iso).getTime() + days * DAY).toISOString();
/** Standard delivery for one package (what a cancelled, paid package refunds besides its items). */
const DELIVERY_CENTAVOS = 4_900;

type Status = "PREPARING" | "SHIPPED" | "DELIVERED" | "CANCELLED";
type Line = { title: string; variantName: string; quantity: number; imageUrl: string | null; sku: string; priceCentavos: number; weightGrams: number | null };
export type FakeOrder = {
  id: string;
  number: string;
  placedAt: string;
  /** What the list shows ("Maria S.") and the buyer's full name (the order page's Ship to). */
  customer: { name: string; city: string };
  fullName: string;
  lines: Line[];
  subtotalCentavos: number;
  status: Status;
  shipBy: string | null;
  payment: "GCASH" | "MAYA" | "CARD" | "COD";
  shipment: { courier: string; trackingNumber: string; packageWeightGrams: number | null } | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  confirmedBy: "buyer" | "auto" | null;
  cancel: { by: "seller" | "buyer" | "system"; reason: string; at: string } | null;
  /** The buyer's orders with this store ("3 orders with your store"). */
  ordersWithStore: number;
  /** The store's first 30 days: no Vendora fee. */
  freeFee?: boolean;
};

/** The byte-order mark the API puts first, so Excel reads the file as UTF-8. */
const BOM = String.fromCharCode(0xfeff);
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=", "base64");
export const orderId = (n: number) => `0193b2c4-0000-7000-8000-${String(n).padStart(12, "0")}`;
const photo = (name: string) => `https://res.cloudinary.com/e2e/image/upload/${name}.png`;
const aura = (variantName: string): Line => ({
  title: "AuraSound Pro Wireless Headphones",
  variantName,
  quantity: 1,
  imageUrl: photo("aura"),
  sku: `AURA-${variantName.replace(/\s+/g, "").toUpperCase()}`,
  priceCentavos: 749_900,
  weightGrams: 400
});
const boom = (quantity = 1): Line => ({ title: "Boom Mini Portable Speaker", variantName: "Dusty Blue", quantity, imageUrl: photo("boom"), sku: "BOOM-DUSTYBLUE", priceCentavos: 249_900, weightGrams: 500 });
const FULL_NAME: Record<string, string> = {
  "Maria S.": "Maria Santos",
  "Paolo R.": "Paolo Reyes",
  "Lara M.": "Lara Mendoza",
  "Andrea L.": "Andrea Lim",
  "Mark T.": "Mark Tan",
  "Jessa D.": "Jessa Dizon",
  "Rico B.": "Rico Bautista"
};
/** Where the cities are (no province in Metro Manila: the API's NCR addresses have none). */
const AREA: Record<string, { province: string | null; region: string }> = {
  Manila: { province: null, region: "NCR" },
  "Cebu City": { province: "Cebu", region: "Central Visayas" },
  "Taguig City": { province: null, region: "NCR" },
  "Davao City": { province: "Davao del Sur", region: "Davao Region" },
  "Quezon City": { province: null, region: "NCR" },
  "Iloilo City": { province: "Iloilo", region: "Western Visayas" },
  "Pasig City": { province: null, region: "NCR" }
};

/** Figma's six orders, then 20 more to ship by later days: 23 to ship, so "To ship" has a second page. */
export function sampleOrders(): FakeOrder[] {
  const order = (n: number, number: string, placedAt: string, name: string, city: string, lines: Line[], status: Status, shipBy: string | null, more: Partial<FakeOrder> = {}): FakeOrder => {
    const shipped = status === "SHIPPED" || status === "DELIVERED";
    return {
      id: orderId(n),
      number,
      placedAt,
      customer: { name, city },
      fullName: FULL_NAME[name] ?? name,
      lines,
      subtotalCentavos: lines.reduce((sum, l) => sum + l.priceCentavos * l.quantity, 0),
      status,
      shipBy,
      payment: "GCASH",
      shipment: shipped ? { courier: "J&T Express", trackingNumber: "JT0001234567", packageWeightGrams: 500 } : null,
      shippedAt: shipped ? manila("11-16", "18:00") : null,
      deliveredAt: status === "DELIVERED" ? manila("11-17", "10:00") : null,
      confirmedBy: status === "DELIVERED" ? "buyer" : null,
      cancel: status === "CANCELLED" ? { by: "seller", reason: "BUYER_ASKED", at: manila("11-13", "09:30") } : null,
      ordersWithStore: 1,
      ...more
    };
  };
  return [
    order(1, "VD-21458", manila("11-17", "14:41"), "Maria S.", "Manila", [aura("Midnight Black"), boom()], "PREPARING", SIX_PM("11-17"), { ordersWithStore: 3 }),
    order(2, "VD-21447", manila("11-17", "11:05"), "Paolo R.", "Cebu City", [aura("Sand")], "PREPARING", SIX_PM("11-17"), { payment: "COD" }),
    order(3, "VD-21439", manila("11-14", "21:12"), "Lara M.", "Taguig City", [boom(2)], "PREPARING", SIX_PM("11-16"), { payment: "MAYA" }),
    order(4, "VD-21420", manila("11-16", "16:30"), "Andrea L.", "Davao City", [boom()], "SHIPPED", null),
    order(5, "VD-21398", manila("11-14", "13:15"), "Mark T.", "Quezon City", [{ ...aura("Black"), title: "QuietWave Travel ANC Headphones", sku: "QW-BLACK", priceCentavos: 249_900 }, aura("Sand"), boom()], "DELIVERED", null, {
      shippedAt: manila("11-15", "10:00"),
      deliveredAt: manila("11-16", "15:20"),
      shipment: { courier: "LBC", trackingNumber: "LBC123456789", packageWeightGrams: 1_300 }
    }),
    order(6, "VD-21377", manila("11-12", "19:48"), "Jessa D.", "Iloilo City", [boom()], "CANCELLED", null, { freeFee: true }),
    ...Array.from({ length: 20 }, (_, k) =>
      order(
        10 + k,
        `VD-${21300 + k}`,
        manila("11-16", `${String(10 + (k % 10)).padStart(2, "0")}:00`),
        "Rico B.",
        "Pasig City",
        [{ title: `Hydra Steel Bottle ${k + 1}`, variantName: "", quantity: 1, imageUrl: null, sku: `HYDRA-${k + 1}`, priceCentavos: 89_900, weightGrams: null }],
        "PREPARING",
        SIX_PM(k < 10 ? "11-18" : "11-19")
      )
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

/** A list row (SellerOrderList item), as the orders list and the dashboard's Recent orders get it. */
export const row = (o: FakeOrder) => {
  const [first] = o.lines;
  return {
    id: o.id,
    number: o.number,
    placedAt: o.placedAt,
    customer: o.customer,
    items: {
      first: first ? { title: first.title, variantName: first.variantName, imageUrl: first.imageUrl, quantity: first.quantity } : { title: "", variantName: "", imageUrl: null, quantity: 0 },
      moreLines: o.lines.length - 1,
      units: o.lines.reduce((n, l) => n + l.quantity, 0)
    },
    subtotalCentavos: o.subtotalCentavos,
    deliveryOption: "STANDARD",
    paymentMethod: o.payment,
    status: o.status,
    shipBy: o.shipBy,
    late: late(o),
    courier: o.shipment?.courier ?? null,
    trackingNumber: o.shipment?.trackingNumber ?? null,
    shippedAt: o.shippedAt,
    deliveredAt: o.deliveredAt
  };
};

// --- one order (load()) ---

const METHOD_NAME = { GCASH: "GCash", MAYA: "Maya", CARD: "card" } as const;
const SHORT_REASON: Record<string, string> = { OUT_OF_STOCK: "out of stock", CANNOT_SHIP_TO_ADDRESS: "can't ship to this address", BUYER_ASKED: "the buyer asked to cancel" };
const cancelMessage = (c: NonNullable<FakeOrder["cancel"]>) =>
  c.by === "seller" ? `You cancelled it · ${SHORT_REASON[c.reason] ?? c.reason}` : c.by === "buyer" ? "The buyer cancelled it (within an hour of paying)" : "Cancelled automatically · not shipped in time";

export function detail(o: FakeOrder) {
  const hidden = o.status !== "PREPARING" && o.status !== "SHIPPED";
  const area = AREA[o.customer.city] ?? { province: null, region: "NCR" };
  const weights = o.lines.map((l) => (l.weightGrams ? l.weightGrams * l.quantity : null));
  const fee = o.freeFee ? 0 : Math.round(o.subtotalCentavos * 0.05);
  const availableAt = o.deliveredAt ? later(o.deliveredAt, 7) : null;
  const earnings = o.status === "CANCELLED" ? "cancelled" : !o.deliveredAt ? "after_delivery" : availableAt && new Date(availableAt) > NOW ? "on_hold" : "available";
  const autoConfirmAt = o.status === "SHIPPED" && o.shippedAt ? later(o.shippedAt, 7) : null;

  const timeline: { type: string; message: string; at: string }[] = [
    o.payment === "COD"
      ? { type: "placed", message: "Ordered with cash on delivery (the courier collects the payment)", at: o.placedAt }
      : { type: "paid", message: `Paid with ${METHOD_NAME[o.payment]}`, at: o.placedAt }
  ];
  if (o.shippedAt) timeline.push({ type: "shipped", message: `Shipped with ${o.shipment?.courier ?? "the courier"} · tracking ${o.shipment?.trackingNumber ?? "—"}`, at: o.shippedAt });
  if (o.deliveredAt) {
    const how = o.confirmedBy === "buyer" ? " · the buyer confirmed it" : o.confirmedBy === "auto" ? " · confirmed automatically 7 days after shipping" : "";
    timeline.push({ type: "delivered", message: `Delivered${how}`, at: o.deliveredAt });
  }
  if (o.cancel) timeline.push({ type: "cancelled", message: cancelMessage(o.cancel), at: o.cancel.at });
  const next =
    o.status === "PREPARING" && o.shipBy
      ? { message: late(o) ? "Late: ship it as soon as you can" : "Waiting for you to ship", by: o.shipBy }
      : autoConfirmAt
        ? { message: "Waiting for the buyer to confirm delivery", by: autoConfirmAt }
        : earnings === "on_hold" && availableAt
          ? { message: "Your earnings are released to your payout balance", by: availableAt }
          : null;

  return {
    id: o.id,
    number: o.number,
    status: o.status,
    late: late(o),
    placedAt: o.placedAt,
    paymentMethod: o.payment,
    deliveryOption: "STANDARD",
    shipBy: o.shipBy,
    shippedAt: o.shippedAt,
    deliveredAt: o.deliveredAt,
    deliveryConfirmedBy: o.confirmedBy,
    autoConfirmAt,
    shipment: o.shipment,
    suggestedWeightGrams: weights.every((w) => w !== null) ? weights.reduce<number>((s, w) => s + (w ?? 0), 0) : null,
    canShip: o.status === "PREPARING",
    canEditShipment: o.status === "SHIPPED",
    canCancel: o.status === "PREPARING",
    cancelRefundCentavos: o.status === "PREPARING" && o.payment !== "COD" ? o.subtotalCentavos + DELIVERY_CENTAVOS : null,
    autoCancelAt: o.status === "PREPARING" && o.shipBy ? later(o.shipBy, 3) : null,
    cancellation: o.cancel ? { ...o.cancel, message: cancelMessage(o.cancel) } : null,
    items: o.lines.map((l, i) => ({
      id: `${o.id.slice(0, -4)}${String(i).padStart(4, "0")}`,
      productId: orderId(900 + i),
      variantId: orderId(950 + i),
      title: l.title,
      variantName: l.variantName,
      sku: l.sku,
      imageUrl: l.imageUrl,
      unitPriceCentavos: l.priceCentavos,
      quantity: l.quantity,
      lineTotalCentavos: l.priceCentavos * l.quantity
    })),
    customer: { name: o.customer.name, ordersWithStore: o.ordersWithStore },
    shipTo: {
      name: hidden ? o.customer.name : o.fullName,
      phone: hidden ? null : "+639175550142",
      street: hidden ? null : "Unit 12B, 1501 Roxas Blvd",
      barangay: hidden ? null : "Ermita",
      city: o.customer.city,
      province: area.province,
      region: area.region,
      postalCode: hidden ? null : "1000",
      hidden
    },
    earnings: {
      subtotalCentavos: o.subtotalCentavos,
      feeCentavos: fee,
      feePercent: fee > 0 ? 5 : 0,
      netCentavos: o.subtotalCentavos - fee,
      status: earnings,
      availableAt
    },
    timeline,
    next,
    store: { name: "SoundCraft", shipsFrom: "Manila" }
  };
}

// --- Mark as shipped and Cancel order (shipmentSchema, sellerCancelSchema, ship(), cancel()) ---

const COURIERS = ["J&T Express", "LBC", "Ninja Van", "Flash Express", "2GO Express", "GoGo Xpress"];
const REASONS = ["OUT_OF_STOCK", "CANNOT_SHIP_TO_ADDRESS", "BUYER_ASKED"];
type Field = { path: string; message: string };
const invalid = (r: Route, fields: Field[]) => json(r, 400, { error: { code: "VALIDATION_ERROR", message: "Some fields are invalid", requestId: "e2e", fields } });
const conflict = (r: Route, reason: string, message: string, field?: Field) =>
  json(r, 409, { error: { code: "CONFLICT", message, requestId: "e2e", details: { reason }, ...(field ? { fields: [field] } : {}) } });

function checkShipment(body: Record<string, unknown>): { fields: Field[]; value?: NonNullable<FakeOrder["shipment"]> } {
  const fields: Field[] = [];
  const extra = Object.keys(body).filter((k) => !["courier", "trackingNumber", "packageWeightGrams"].includes(k));
  for (const k of extra) fields.push({ path: k, message: `Unrecognized key: "${k}"` });
  const courier = typeof body.courier === "string" && COURIERS.includes(body.courier) ? body.courier : null;
  if (!courier) fields.push({ path: "courier", message: "Choose a courier" });
  let trackingNumber: string | null = null;
  if (typeof body.trackingNumber !== "string") fields.push({ path: "trackingNumber", message: "Enter the tracking number" });
  else if (body.trackingNumber.length > 60) fields.push({ path: "trackingNumber", message: "Enter the tracking number from the courier's receipt" });
  else {
    trackingNumber = body.trackingNumber.replace(/[\s-]/g, "").toUpperCase();
    if (!/^[A-Z0-9]{6,30}$/.test(trackingNumber)) fields.push({ path: "trackingNumber", message: "Enter the tracking number from the courier's receipt: 6–30 letters and digits" });
  }
  const w = body.packageWeightGrams ?? null;
  if (w !== null && (typeof w !== "number" || !Number.isInteger(w) || w < 1)) fields.push({ path: "packageWeightGrams", message: "Enter the weight in grams" });
  else if (typeof w === "number" && w > 100_000) fields.push({ path: "packageWeightGrams", message: "A package can weigh up to 100 kg" });
  if (fields.length || !courier || !trackingNumber) return { fields };
  return { fields, value: { courier, trackingNumber, packageWeightGrams: w as number | null } };
}

type Answer = "ok" | "fail" | "expired";

/**
 * `list` / `csv` / `order`: the next answers to give, in order ("fail" a 500, "expired" a 401 that the sign-in refresh
 * fixes); after them, "ok". The CSV starts with a byte-order mark, like the API's. A tracking number in `takenTracking`
 * is another package's (409 tracking_in_use). `beforeWrite` changes an order just before a write is answered: what
 * another tab, the buyer or the system did meanwhile.
 */
export async function fakeSellerOrders(
  page: Page,
  {
    orders = sampleOrders(),
    list = [] as Answer[],
    csv = [] as Answer[],
    order = [] as Answer[],
    writes = [] as Answer[],
    takenTracking = ["JT0009999999"],
    beforeWrite = undefined as ((o: FakeOrder) => void) | undefined
  } = {}
) {
  const s = {
    orders,
    list: [...list],
    csv: [...csv],
    order: [...order],
    writes: [...writes],
    requests: [] as URLSearchParams[],
    exports: [] as URLSearchParams[],
    views: [] as string[],
    shipments: [] as { id: string; body: unknown }[],
    cancels: [] as { id: string; body: unknown }[],
    refreshes: 0
  };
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
  // One order, and its writes. "export" is the CSV (the API registers it first); any other id that isn't a UUID is a 400.
  await page.route(
    (url) => url.pathname.startsWith("/api/v1/seller/orders/") && url.pathname !== "/api/v1/seller/orders/export",
    async (r) => {
      const req = r.request();
      const m = /^\/api\/v1\/seller\/orders\/([^/]+)(\/shipment|\/cancel)?$/.exec(new URL(req.url()).pathname);
      const [, id = "", action] = m ?? [];
      const write = action === "/shipment" ? "PUT" : action === "/cancel" ? "POST" : "GET";
      if (!m || req.method() !== write) return json(r, 404, { error: { code: "NOT_FOUND", message: "Not found", requestId: "e2e" } });
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) return invalid(r, [{ path: "id", message: "Invalid UUID" }]);
      const o = s.orders.find((x) => x.id === id);

      if (write === "GET") {
        s.views.push(id);
        if (await failed(r, s.order.shift())) return;
        if (!o) return json(r, 404, { error: { code: "NOT_FOUND", message: "This order doesn't exist.", requestId: "e2e" } });
        return json(r, 200, { order: detail(o) });
      }

      const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
      (write === "PUT" ? s.shipments : s.cancels).push({ id, body });
      if (await failed(r, s.writes.shift())) return;
      if (write === "PUT") {
        const { fields, value } = checkShipment(body);
        if (fields.length || !value) return invalid(r, fields);
        if (!o) return json(r, 404, { error: { code: "NOT_FOUND", message: "This order doesn't exist.", requestId: "e2e" } });
        beforeWrite?.(o);
        if (takenTracking.includes(value.trackingNumber)) {
          return conflict(r, "tracking_in_use", "This tracking number is already used for another package.", {
            path: "trackingNumber",
            message: "This tracking number is already used for another package. Check the courier's receipt."
          });
        }
        if (o.status === "CANCELLED") return conflict(r, "cancelled", "This order was cancelled, so it can't be shipped.");
        if (o.status === "DELIVERED") return conflict(r, "already_delivered", "This package was already delivered, so its shipping details can't change.");
        if (o.status === "PREPARING") {
          o.status = "SHIPPED";
          o.shippedAt = NOW.toISOString();
        }
        o.shipment = value;
        return json(r, 200, { order: detail(o) });
      }

      const reason = typeof body.reason === "string" && REASONS.includes(body.reason) ? body.reason : null;
      if (!reason || Object.keys(body).some((k) => k !== "reason")) return invalid(r, [{ path: "reason", message: "Choose a reason" }]);
      if (!o) return json(r, 404, { error: { code: "NOT_FOUND", message: "This order doesn't exist.", requestId: "e2e" } });
      beforeWrite?.(o);
      if (o.status === "PREPARING") o.cancel = { by: "seller", reason, at: NOW.toISOString() };
      if (o.status === "PREPARING") o.status = "CANCELLED";
      if (o.status !== "CANCELLED") return conflict(r, "already_shipped", "This package has already shipped, so it can't be cancelled.");
      return json(r, 200, { order: detail(o) });
    }
  );
  return s;
}
