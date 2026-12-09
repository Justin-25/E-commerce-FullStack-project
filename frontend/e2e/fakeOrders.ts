import type { Page, Route } from "@playwright/test";
import { BEST_SELLERS, DEALS, NOW } from "./catalogData";
import { json } from "./fakeApi";
import type { FakeCart } from "./fakeCart";
import { PRODUCT } from "./fakeProduct";

// A stand-in for "Your orders" and the order page (openapi.yaml OrderList, Order) with the real rules (backend
// orders.service.ts): newest first, 10 a page; a tab holds the orders with a package in that state; the search finds a
// number (VD-21458, 21458) or words from a product's name; Cancel order within an hour of paying cancels and refunds
// what hasn't shipped; Order received only for a shipped package (the order is completed when nothing is on its way);
// Buy again adds the items to the cart, skipping what can't be bought. Times are near NOW (catalogData.ts) and between
// 1 and 15 o'clock UTC, so their days are the same in Manila and in CI (UTC).

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

type Method = "GCASH" | "MAYA" | "CARD" | "COD";
type PackageStatus = "AWAITING_PAYMENT" | "PREPARING" | "SHIPPED" | "DELIVERED" | "CANCELLED";
type Item = { productId: string; variantId: string; title: string; variantName: string; imageUrl: string; priceCentavos: number; store: { slug: string; name: string } };
type Cancellation = { by: "seller" | "buyer" | "system"; reason: string; message: string };
type Refund = { amountCentavos: number; status: "processing" | "sent" | "delayed"; sentAt: string | null };

type Pkg = {
  id: string;
  store: { slug: string; name: string };
  status: PackageStatus;
  items: { item: Item; quantity: number }[];
  courier: string | null;
  trackingNumber: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  deliveryConfirmedBy: "buyer" | "auto" | null;
  cancelledAt: string | null;
  cancellation: Cancellation | null;
  refund: Refund | null;
  updates: { message: string; location: string | null; at: string }[];
};
export type Model = {
  id: string;
  number: string;
  status: "PENDING_PAYMENT" | "PLACED" | "COMPLETED" | "CANCELLED";
  method: Method;
  createdAt: string;
  placedAt: string | null;
  cancelledAt: string | null;
  paymentStatus: "AWAITING_ACTION" | "PAID" | "PENDING" | "EXPIRED";
  expiresAt: string | null;
  packages: Pkg[];
};

const item = (c: (typeof DEALS)[number], variantName = "Standard", variantId = c.onlyVariantId ?? ""): Item => ({
  productId: c.id,
  variantId,
  title: c.title,
  variantName,
  imageUrl: c.image.url,
  priceCentavos: c.priceCentavos,
  store: c.store
});
export const ITEMS = {
  headphones: item(DEALS[0]!, "Midnight Black", PRODUCT.variants[0]!.id),
  serum: item(DEALS[4]!),
  lamp: item(DEALS[3]!),
  backpack: item(BEST_SELLERS[0]!),
  pourOver: item(BEST_SELLERS[1]!),
  speaker: item(BEST_SELLERS[3]!),
  bottle: item(BEST_SELLERS[4]!),
  yoga: item(BEST_SELLERS[5]!),
  /** Sold out (Buy again skips it). */
  cloth: item(BEST_SELLERS[6]!)
};

const ADDRESS = { label: "Home", fullName: "Maria Santos", phone: "+639175550142", region: "NCR", province: null, city: "Manila", barangay: "669, Ermita", street: "Unit 12B, 1501 Roxas Blvd", postalCode: "1000" };
const METHOD_NAME: Record<Method, string> = { GCASH: "GCash", MAYA: "Maya", CARD: "card", COD: "cash on delivery" };
const pesos = (c: number) => `₱${(c / 100).toLocaleString("en-PH", { maximumFractionDigits: 2 })}`;

let packageSeq = 0;
function pkg(status: PackageStatus, items: [Item, number][], more: Partial<Pkg> = {}): Pkg {
  const store = items[0]![0].store;
  return {
    id: `0193d1de-0000-7000-b000-${String(++packageSeq).padStart(12, "0")}`,
    store,
    status,
    items: items.map(([i, quantity]) => ({ item: i, quantity })),
    courier: null,
    trackingNumber: null,
    shippedAt: null,
    deliveredAt: null,
    deliveryConfirmedBy: null,
    cancelledAt: null,
    cancellation: null,
    refund: null,
    updates: [],
    ...more
  };
}
function order(n: number, method: Method, status: Model["status"], createdAt: string, packages: Pkg[], more: Partial<Model> = {}): Model {
  return {
    id: `0193d0de-0000-7000-a000-${String(n).padStart(12, "0")}`,
    number: `VD-${n}`,
    status,
    method,
    createdAt,
    placedAt: status === "PENDING_PAYMENT" ? null : createdAt,
    cancelledAt: null,
    paymentStatus: status === "PENDING_PAYMENT" ? "AWAITING_ACTION" : method === "COD" ? "PENDING" : "PAID",
    expiresAt: null,
    packages,
    ...more
  };
}

/** Figma's orders (#VD-21458, #VD-20931, #VD-19804) and a few more: 12 in all, so there's a second page. */
export function sampleOrders(): Model[] {
  return [
    order(21460, "GCASH", "PENDING_PAYMENT", ago(2 * MINUTE), [pkg("AWAITING_PAYMENT", [[ITEMS.serum, 1]])], { expiresAt: new Date(NOW.getTime() + 13 * MINUTE).toISOString() }),
    // Paid 20 minutes ago: it can still be cancelled (for 40 more minutes).
    order(21458, "GCASH", "PLACED", ago(20 * MINUTE), [
      pkg("PREPARING", [
        [ITEMS.headphones, 1],
        [ITEMS.speaker, 1]
      ]),
      pkg("PREPARING", [[ITEMS.bottle, 2]]),
      pkg("PREPARING", [[ITEMS.serum, 1]])
    ]),
    order(21310, "COD", "PLACED", ago(23 * HOUR), [pkg("PREPARING", [[ITEMS.lamp, 1]])]),
    order(20931, "MAYA", "PLACED", ago(3 * DAY), [
      pkg(
        "SHIPPED",
        [
          [ITEMS.bottle, 1],
          [ITEMS.yoga, 1]
        ],
        {
          courier: "LBC",
          trackingNumber: "8841 2201",
          shippedAt: ago(1 * DAY + 20 * MINUTE),
          updates: [{ message: "Arrived at Manila sorting hub", location: "Pasay City", at: ago(1 * HOUR) }]
        }
      )
    ]),
    order(
      20702,
      "GCASH",
      "CANCELLED",
      "2026-11-17T03:00:00.000Z",
      [
        pkg(
          "CANCELLED",
          [
            [ITEMS.headphones, 1],
            [ITEMS.speaker, 1]
          ],
          {
            cancelledAt: "2026-11-18T02:05:00.000Z",
            cancellation: { by: "seller", reason: "OUT_OF_STOCK", message: "Cancelled by the seller · out of stock" },
            refund: { amountCentavos: 999_800, status: "sent", sentAt: "2026-11-18T06:00:00.000Z" }
          }
        )
      ],
      { cancelledAt: "2026-11-18T02:05:00.000Z" }
    ),
    // Never paid: closed after its 15 minutes (its items stayed in the cart).
    order(20510, "MAYA", "CANCELLED", "2026-11-10T04:00:00.000Z", [pkg("CANCELLED", [[ITEMS.yoga, 1]], { cancelledAt: "2026-11-10T04:15:00.000Z" })], {
      placedAt: null,
      cancelledAt: "2026-11-10T04:15:00.000Z",
      paymentStatus: "EXPIRED"
    }),
    order(19804, "CARD", "COMPLETED", "2026-10-28T03:00:00.000Z", [
      pkg("DELIVERED", [[ITEMS.backpack, 1]], { courier: "J&T Express", trackingNumber: "JT0045 7781", shippedAt: "2026-10-30T08:00:00.000Z", deliveredAt: "2026-11-02T05:00:00.000Z", deliveryConfirmedBy: "buyer" })
    ]),
    ...[ITEMS.serum, ITEMS.bottle, ITEMS.yoga, ITEMS.backpack].map((i, k) =>
      order(19005 - k, "GCASH", "COMPLETED", `2026-10-0${5 - k}T03:00:00.000Z`, [
        pkg("DELIVERED", [[i, 1]], { courier: "LBC", trackingNumber: `LBC 10${k}`, shippedAt: `2026-10-0${6 - k}T03:00:00.000Z`, deliveredAt: `2026-10-0${8 - k}T03:00:00.000Z`, deliveryConfirmedBy: "auto" })
      ])
    ),
    order(19001, "CARD", "COMPLETED", "2026-10-01T03:00:00.000Z", [
      pkg("DELIVERED", [[ITEMS.pourOver, 1]], { shippedAt: "2026-10-02T03:00:00.000Z", deliveredAt: "2026-10-04T03:00:00.000Z", deliveryConfirmedBy: "buyer" }),
      pkg("DELIVERED", [[ITEMS.cloth, 2]], { shippedAt: "2026-10-02T03:00:00.000Z", deliveredAt: "2026-10-04T03:00:00.000Z", deliveryConfirmedBy: "buyer" })
    ])
  ];
}

const subtotal = (p: Pkg) => p.items.reduce((s, l) => s + l.item.priceCentavos * l.quantity, 0);
const deliveryFee = (p: Pkg) => (subtotal(p) >= 99_900 ? 0 : 4_900);
const plus = (iso: string, ms: number) => new Date(Date.parse(iso) + ms).toISOString();

export class FakeOrders {
  readonly calls: string[] = [];
  /** Refuse the next change (Order received or Cancel order) like this. */
  refuseNext: { status: number; message: string; details: object } | null = null;
  /** The list can't be loaded (a network failure) this many more times. */
  failList = 0;

  constructor(
    readonly orders: Model[] = sampleOrders(),
    readonly cart: FakeCart | null = null,
    /** The server's clock (the hour to cancel runs on it). */
    public now: () => number = () => NOW.getTime()
  ) {}

  find(number: string): Model {
    const o = this.orders.find((m) => m.number === number);
    if (!o) throw new Error(`fakeOrders: no ${number}`);
    return o;
  }

  private canCancel(o: Model) {
    const until = o.status === "PLACED" && o.placedAt && o.packages.some((p) => p.status === "PREPARING") ? plus(o.placedAt, HOUR) : null;
    return until && this.now() <= Date.parse(until) ? until : null;
  }

  private events(o: Model, p: Pkg) {
    const events: { type: string; message: string; location: string | null; at: string }[] = [];
    if (o.placedAt) events.push({ type: "placed", message: o.method === "COD" ? "Order placed · pay cash on delivery" : `Order placed and paid with ${METHOD_NAME[o.method]}`, location: null, at: o.placedAt });
    else events.push({ type: "placed", message: "Order placed · waiting for payment", location: null, at: o.createdAt });
    if (p.shippedAt) events.push({ type: "shipped", message: `Shipped${p.courier ? ` with ${p.courier}${p.trackingNumber ? ` · tracking ${p.trackingNumber}` : ""}` : ""}`, location: null, at: p.shippedAt });
    for (const u of p.updates) events.push({ type: "update", ...u });
    if (p.deliveredAt)
      events.push({
        type: "delivered",
        message: `Delivered${p.deliveryConfirmedBy === "buyer" ? " · you confirmed you received it" : p.deliveryConfirmedBy === "auto" ? " · confirmed automatically 7 days after shipping" : ""}`,
        location: null,
        at: p.deliveredAt
      });
    if (p.cancelledAt) events.push({ type: "cancelled", message: p.cancellation?.message ?? "Order cancelled", location: null, at: p.cancelledAt });
    if (p.refund?.sentAt) events.push({ type: "refund", message: `Refund of ${pesos(p.refund.amountCentavos)} sent${o.method === "COD" ? "" : ` to your ${METHOD_NAME[o.method]}`}`, location: null, at: p.refund.sentAt });
    return events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  }

  private totals(o: Model) {
    const sub = o.packages.reduce((s, p) => s + subtotal(p), 0);
    const delivery = o.packages.reduce((s, p) => s + deliveryFee(p), 0);
    return { subtotalCentavos: sub, deliveryCentavos: delivery, discountCentavos: 0, totalCentavos: sub + delivery };
  }

  private itemCount = (o: Model) => o.packages.reduce((s, p) => s + p.items.reduce((n, l) => n + l.quantity, 0), 0);

  private estimate(o: Model, p: Pkg) {
    if (!o.placedAt || (p.status !== "PREPARING" && p.status !== "SHIPPED")) return null;
    return { earliest: plus(o.placedAt, 2 * DAY), latest: plus(o.placedAt, 5 * DAY) };
  }

  /** The order page's Order. */
  view(o: Model) {
    const until = this.canCancel(o);
    return {
      id: o.id,
      number: o.number,
      status: o.status,
      createdAt: o.createdAt,
      placedAt: o.placedAt,
      cancelledAt: o.cancelledAt,
      canCancel: until !== null,
      cancelUntil: until,
      payment: {
        method: o.method,
        status: o.paymentStatus,
        checkoutUrl: o.status === "PENDING_PAYMENT" ? `https://checkout.paymongo.com/cs_fake_${o.number.slice(3)}_1` : null,
        expiresAt: o.status === "PENDING_PAYMENT" ? o.expiresAt : null,
        paidAt: o.paymentStatus === "PAID" ? o.placedAt : null
      },
      packages: o.packages.map((p) => ({
        id: p.id,
        store: { ...p.store, logoUrl: null, rating: { avg: 4.8, count: 1204 } },
        status: p.status,
        deliveryOption: "STANDARD",
        deliveryDays: { min: 2, max: 5 },
        subtotalCentavos: subtotal(p),
        deliveryCentavos: deliveryFee(p),
        courier: p.courier,
        trackingNumber: p.trackingNumber,
        shipBy: o.placedAt && p.status === "PREPARING" ? plus(o.placedAt, 2 * DAY) : null,
        shippedAt: p.shippedAt,
        deliveredAt: p.deliveredAt,
        cancelledAt: p.cancelledAt,
        canConfirmReceived: p.status === "SHIPPED",
        autoConfirmAt: p.status === "SHIPPED" && p.shippedAt ? plus(p.shippedAt, 7 * DAY) : null,
        deliveryConfirmedBy: p.deliveryConfirmedBy,
        cancellation: p.cancellation,
        refund: p.refund,
        estimatedDelivery: this.estimate(o, p),
        steps: [
          { step: "ORDERED", at: o.createdAt },
          { step: "PREPARING", at: p.status !== "AWAITING_PAYMENT" && o.placedAt ? o.placedAt : null },
          { step: "SHIPPED", at: p.shippedAt },
          { step: "DELIVERED", at: p.deliveredAt }
        ],
        events: this.events(o, p),
        items: p.items.map((l, k) => ({
          id: `${p.id.slice(0, -2)}${String(k).padStart(2, "0")}`,
          productId: l.item.productId,
          variantId: l.item.variantId,
          title: l.item.title,
          variantName: l.item.variantName,
          imageUrl: l.item.imageUrl,
          unitPriceCentavos: l.item.priceCentavos,
          quantity: l.quantity,
          lineTotalCentavos: l.item.priceCentavos * l.quantity,
          review: null,
          canReview: p.deliveredAt !== null
        }))
      })),
      itemCount: this.itemCount(o),
      totals: this.totals(o),
      address: ADDRESS
    };
  }

  /** A card on "Your orders". */
  private card(o: Model) {
    return {
      id: o.id,
      number: o.number,
      status: o.status,
      createdAt: o.createdAt,
      placedAt: o.placedAt,
      cancelledAt: o.cancelledAt,
      paymentMethod: o.method,
      totalCentavos: this.totals(o).totalCentavos,
      itemCount: this.itemCount(o),
      packages: o.packages.map((p) => ({
        id: p.id,
        store: p.store,
        status: p.status,
        itemCount: p.items.reduce((n, l) => n + l.quantity, 0),
        items: p.items.slice(0, 3).map((l) => ({ title: l.item.title, variantName: l.item.variantName, imageUrl: l.item.imageUrl, quantity: l.quantity })),
        moreItems: Math.max(0, p.items.length - 3),
        estimatedDelivery: this.estimate(o, p),
        courier: p.courier,
        trackingNumber: p.trackingNumber,
        shippedAt: p.shippedAt,
        deliveredAt: p.deliveredAt,
        canConfirmReceived: p.status === "SHIPPED",
        reviewableItems: p.deliveredAt ? p.items.length : 0
      }))
    };
  }

  async handle(route: Route) {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    this.calls.push(`${req.method()} ${path}${url.search}`);
    const refuse = (r: { status: number; message: string; details: object }) =>
      json(route, r.status, { error: { code: r.status === 404 ? "NOT_FOUND" : "CONFLICT", message: r.message, details: r.details } });

    if (req.method() === "GET" && path === "/api/v1/orders") {
      if (this.failList > 0) {
        this.failList--;
        return route.abort("internetdisconnected");
      }
      const tab = url.searchParams.get("tab") ?? "all";
      const q = (url.searchParams.get("q") ?? "").trim();
      const page = Number(url.searchParams.get("page") ?? "1");
      const has = (o: Model, s: PackageStatus) => o.packages.some((p) => p.status === s);
      const inTab: Record<string, (o: Model) => boolean> = { all: () => true, to_ship: (o) => has(o, "PREPARING"), on_the_way: (o) => has(o, "SHIPPED"), delivered: (o) => has(o, "DELIVERED") };
      const number = /^#?\s*(?:vd\s*-?\s*)?(\d{1,9})$/i.exec(q)?.[1];
      const matches = (o: Model) => !q || o.number === `VD-${number}` || o.packages.some((p) => p.items.some((l) => l.item.title.toLowerCase().includes(q.toLowerCase())));
      const newest = [...this.orders].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      const found = newest.filter((o) => (inTab[tab] ?? inTab.all!)(o) && matches(o));
      const count = (t: string) => newest.filter(inTab[t]!).length;
      return json(route, 200, {
        items: found.slice((page - 1) * 10, page * 10).map((o) => this.card(o)),
        counts: { all: count("all"), toShip: count("to_ship"), onTheWay: count("on_the_way"), delivered: count("delivered") },
        page,
        pageSize: 10,
        totalItems: found.length,
        totalPages: Math.ceil(found.length / 10)
      });
    }

    const match = path.match(/^\/api\/v1\/orders\/([^/]+)(\/cancel|\/buy-again|\/packages\/([^/]+)\/received)?$/);
    const o = match ? this.orders.find((m) => m.id === match[1]) : undefined;
    if (!match || !o) return refuse({ status: 404, message: "This order doesn't exist.", details: {} });
    const action = match[2];
    if (req.method() === "GET" && !action) return json(route, 200, { order: this.view(o) });
    if (req.method() === "POST" && this.refuseNext && action !== "/buy-again") {
      const r = this.refuseNext;
      this.refuseNext = null;
      return refuse(r);
    }

    if (req.method() === "POST" && action?.endsWith("/received")) {
      const p = o.packages.find((x) => x.id === match[3]);
      if (!p) return refuse({ status: 404, message: "This package doesn't exist.", details: {} });
      if (p.status !== "SHIPPED") return refuse({ status: 409, message: "This package hasn't been shipped yet.", details: { reason: "not_shipped" } });
      p.status = "DELIVERED";
      p.deliveredAt = new Date(this.now()).toISOString();
      p.deliveryConfirmedBy = "buyer";
      if (!o.packages.some((x) => x.status === "PREPARING" || x.status === "SHIPPED")) o.status = "COMPLETED";
      return json(route, 200, { order: this.view(o) });
    }

    if (req.method() === "POST" && action === "/cancel") {
      if (!this.canCancel(o))
        return refuse({ status: 409, message: "It's been more than an hour since you paid, so this order can't be cancelled here any more. Ask the seller to cancel it.", details: { reason: "cancel_window_over" } });
      const at = new Date(this.now()).toISOString();
      for (const p of o.packages.filter((x) => x.status === "PREPARING")) {
        p.status = "CANCELLED";
        p.cancelledAt = at;
        p.cancellation = { by: "buyer", reason: "BUYER_CANCELLED", message: "You cancelled this order" };
        p.refund = o.method === "COD" ? null : { amountCentavos: subtotal(p) + deliveryFee(p), status: "processing", sentAt: null };
      }
      if (o.packages.every((x) => x.status === "CANCELLED")) {
        o.status = "CANCELLED";
        o.cancelledAt = at;
      }
      return json(route, 200, { order: this.view(o) });
    }

    if (req.method() === "POST" && action === "/buy-again") {
      if (o.status === "PENDING_PAYMENT") return refuse({ status: 409, message: "This order is still waiting for payment.", details: { reason: "not_paid" } });
      if (!this.cart) throw new Error("fakeOrders: Buy again needs the fake cart");
      const merge = { added: 0, adjusted: [] as object[], skipped: [] as object[] };
      for (const l of o.packages.flatMap((p) => p.items)) {
        const option = this.cart.options.get(l.item.variantId);
        if (!option || !option.visible) merge.skipped.push({ variantId: l.item.variantId, reason: "unavailable" });
        else if (option.stock <= 0) merge.skipped.push({ variantId: l.item.variantId, reason: "sold_out" });
        else {
          const existing = this.cart.lines.find((x) => x.variantId === l.item.variantId);
          const wanted = (existing?.quantity ?? 0) + l.quantity;
          const quantity = Math.min(wanted, option.stock, 99);
          if (quantity < wanted) merge.adjusted.push({ variantId: l.item.variantId, quantity });
          if (existing) existing.quantity = quantity;
          else this.cart.lines.unshift({ variantId: l.item.variantId, quantity, priceAtAddCentavos: option.priceCentavos });
          merge.added++;
        }
      }
      return json(route, 200, { cart: this.cart.view(this.cart.lines), merge });
    }
    return json(route, 404, { error: { code: "NOT_FOUND", message: `Not faked: ${req.method()} ${path}` } });
  }
}

/** "Your orders" and the order page on this page (after fakeApi and fakeCart: the newest route wins). */
export async function fakeOrders(page: Page, orders: FakeOrders) {
  await page.route(/\/api\/v1\/orders(?:[/?]|$)/, (route) => orders.handle(route));
  return orders;
}
