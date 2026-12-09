import type { Page, Route } from "@playwright/test";
import { json } from "./fakeApi";
import { FakeCart } from "./fakeCart";

// A stand-in for checkout, orders and PayMongo with the real rules (backend orders.service.ts): the summary saves
// nothing; Place order checks the address, the cart, Express, the total the shopper saw and the cash-on-delivery limits
// (₱5,000, 2 open orders), and one Idempotency-Key gives one order; online orders wait 15 minutes for PayMongo, cash
// on delivery is placed at once; a paid order's items leave the cart. PayMongo's page is a small fake page at
// checkout.paymongo.com with "Pay" (→ the success URL) and "Back to Vendora" (→ the cancel URL).

type CartItem = { variantId: string; productId: string; title: string; variantName: string; image: { url: string } | null; quantity: number; unitPriceCentavos: number; lineTotalCentavos: number; issue: string | null };
type Group = { store: { slug: string; name: string }; items: CartItem[]; subtotalCentavos: number; freeDelivery: { qualifies: boolean } };
type Method = "GCASH" | "MAYA" | "CARD" | "COD";
type Option = "STANDARD" | "EXPRESS";

const address = (n: number, label: string | null, street: string, barangay: string, city: string, postalCode: string, isDefault: boolean) => ({
  id: `0193b2c4-0000-7000-8000-00000000090${n}`,
  label,
  fullName: "Maria Santos",
  phone: "+639175550142",
  region: "NCR",
  province: null,
  city,
  barangay,
  street,
  postalCode,
  isDefault,
  createdAt: `2026-11-0${n}T00:00:00.000Z`
});
export const HOME = address(1, "Home", "Unit 12B, 1501 Roxas Blvd", "669, Ermita", "Manila", "1000", true);
export const OFFICE = address(2, "Office", "9F, 123 Paseo de Roxas", "Bel-Air", "Makati City", "1226", false);

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const DAYS = { STANDARD: { min: 2, max: 5 }, EXPRESS: { min: 1, max: 2 } } as const;
const COD_MAX = 500_000;
const PAYMONGO = "https://checkout.paymongo.com";

export type FakeOrder = {
  id: string;
  number: string;
  status: "PENDING_PAYMENT" | "PLACED" | "COMPLETED" | "CANCELLED";
  createdAt: string;
  placedAt: string | null;
  cancelledAt: string | null;
  payment: { method: Method; status: "PENDING" | "AWAITING_ACTION" | "PAID" | "FAILED" | "EXPIRED" | "REFUNDED"; checkoutUrl: string | null; expiresAt: string | null; paidAt: string | null };
  packages: {
    id: string;
    store: { slug: string; name: string; logoUrl: null; rating: { avg: number; count: number } };
    status: "AWAITING_PAYMENT" | "PREPARING" | "CANCELLED";
    deliveryOption: Option;
    deliveryDays: { min: number; max: number };
    subtotalCentavos: number;
    deliveryCentavos: number;
    estimatedDelivery: { earliest: string; latest: string } | null;
    items: { id: string; productId: string; variantId: string; title: string; variantName: string; imageUrl: string | null; unitPriceCentavos: number; quantity: number; lineTotalCentavos: number }[];
  }[];
  itemCount: number;
  totals: { subtotalCentavos: number; deliveryCentavos: number; discountCentavos: number; totalCentavos: number };
  address: object;
};

export class FakeCheckout {
  addresses = [HOME, OFFICE];
  readonly orders = new Map<string, FakeOrder>();
  /** Every Place order: its Idempotency-Key and body. */
  readonly placed: { key: string | undefined; body: { addressId: string; delivery: Record<string, Option>; paymentMethod: Method; expectedTotalCentavos: number } }[] = [];
  readonly calls: string[] = [];
  /** Every checkout summary asked for: the address and delivery choices sent. */
  readonly summaries: { addressId?: string; delivery?: Record<string, Option> }[] = [];
  /** Stores whose items can't go Express. */
  readonly noExpress = new Set<string>();
  /** PayMongo can't be used (no key): online methods are off, cash on delivery still works. */
  online = true;
  /** Cash-on-delivery orders already on their way. */
  openCod = 0;
  /** Answer this many Place orders with "still being set up" first (a double click while PayMongo's page is made). */
  inProgress = 0;
  /** Refuse the next Place order like this (e.g. someone else bought the last ones). */
  refuseNext: { status: number; message: string; details: object } | null = null;
  private readonly keys = new Map<string, string>();
  private readonly sessions = new Map<string, string>();
  private next = 21458;
  private origin = "http://localhost:4173";

  constructor(
    readonly cart: FakeCart,
    readonly now: () => number = () => Date.now()
  ) {}

  /** The newest order (the one a test just placed). */
  get last(): FakeOrder {
    const all = [...this.orders.values()];
    const order = all[all.length - 1];
    if (!order) throw new Error("fakeCheckout: no order yet");
    return order;
  }

  private quote(choices: Record<string, Option>) {
    const view = this.cart.view(this.cart.lines);
    const groups = view.groups as unknown as Group[];
    const refused: Group["store"][] = [];
    const packages = groups
      .filter((g) => g.subtotalCentavos > 0)
      .map((g) => {
        const standard = g.freeDelivery.qualifies ? 0 : 4_900;
        const express = !this.noExpress.has(g.store.slug);
        if (choices[g.store.slug] === "EXPRESS" && !express) refused.push(g.store);
        const option: Option = choices[g.store.slug] === "EXPRESS" && express ? "EXPRESS" : "STANDARD";
        const options = [
          { option: "STANDARD" as const, feeCentavos: standard, days: DAYS.STANDARD, available: true },
          { option: "EXPRESS" as const, feeCentavos: 12_900, days: DAYS.EXPRESS, available: express }
        ];
        const fee = option === "EXPRESS" ? 12_900 : standard;
        return { store: g.store, items: g.items.filter((i) => !i.issue), subtotalCentavos: g.subtotalCentavos, delivery: { option, feeCentavos: fee, days: DAYS[option], options } };
      });
    const subtotal = packages.reduce((s, p) => s + p.subtotalCentavos, 0);
    const delivery = packages.reduce((s, p) => s + p.delivery.feeCentavos, 0);
    return { view, packages, refused, totals: { subtotalCentavos: subtotal, deliveryCentavos: delivery, discountCentavos: 0, totalCentavos: subtotal + delivery, savingsCentavos: view.summary.savingsCentavos } };
  }

  private methods(total: number) {
    return (["GCASH", "MAYA", "CARD", "COD"] as const).map((method) => {
      if (method === "COD") {
        if (total > COD_MAX) return { method, available: false, reason: "Not available for orders over ₱5,000" };
        if (this.openCod >= 2) return { method, available: false, reason: "You already have 2 cash-on-delivery orders on the way" };
        return { method, available: true, reason: null };
      }
      return this.online ? { method, available: true, reason: null } : { method, available: false, reason: "Online payment is unavailable right now" };
    });
  }

  private codRefusal(total: number) {
    if (total > COD_MAX) return { status: 409, message: "Cash on delivery is only available for orders up to ₱5,000.", details: { reason: "cod_over_limit" } };
    if (this.openCod >= 2) return { status: 409, message: "You already have 2 cash-on-delivery orders on the way. Please pay online for this one.", details: { reason: "cod_too_many" } };
    return null;
  }

  private startPayment(order: FakeOrder, method: Method) {
    const session = `cs_fake_${order.number.slice(3)}_${this.sessions.size + 1}`;
    this.sessions.set(session, order.id);
    order.payment = { method, status: "AWAITING_ACTION", checkoutUrl: `${PAYMONGO}/${session}`, expiresAt: order.payment.expiresAt, paidAt: null };
  }

  /** Paid or cash on delivery: preparing, with its delivery dates; its items leave the cart. */
  private confirm(order: FakeOrder, paid: boolean) {
    const at = new Date(this.now()).toISOString();
    order.status = "PLACED";
    order.placedAt = at;
    order.payment = { ...order.payment, status: paid ? "PAID" : "PENDING", paidAt: paid ? at : null, checkoutUrl: paid ? order.payment.checkoutUrl : null };
    for (const p of order.packages) {
      p.status = "PREPARING";
      p.estimatedDelivery = { earliest: new Date(this.now() + p.deliveryDays.min * DAY).toISOString(), latest: new Date(this.now() + p.deliveryDays.max * DAY).toISOString() };
    }
    for (const i of order.packages.flatMap((p) => p.items)) {
      const line = this.cart.lines.find((l) => l.variantId === i.variantId);
      if (line) line.quantity -= i.quantity;
    }
    this.cart.lines = this.cart.lines.filter((l) => l.quantity > 0);
    if (!paid) this.openCod++;
  }

  /** PayMongo confirms the payment (what the shopper paying on its page leads to). */
  pay(orderId: string) {
    const order = this.orders.get(orderId);
    if (!order) throw new Error(`fakeCheckout: no order ${orderId}`);
    if (order.status === "PENDING_PAYMENT") this.confirm(order, true);
  }

  private cancelUnpaid(order: FakeOrder, payment: "EXPIRED" | "FAILED") {
    order.status = "CANCELLED";
    order.cancelledAt = new Date(this.now()).toISOString();
    order.payment = { ...order.payment, status: payment };
    for (const p of order.packages) p.status = "CANCELLED";
  }

  async handle(route: Route) {
    const req = route.request();
    const url = new URL(req.url());
    this.origin = url.origin;
    const path = url.pathname;
    this.calls.push(`${req.method()} ${path}`);
    const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
    const refuse = (r: { status: number; message: string; details: object }, headers: Record<string, string> = {}) =>
      route.fulfill({ status: r.status, contentType: "application/json", headers, body: JSON.stringify({ error: { code: r.status === 404 ? "NOT_FOUND" : r.status === 503 ? "SERVICE_UNAVAILABLE" : "CONFLICT", message: r.message, details: r.details } }) });

    if (req.method() === "POST" && path === "/api/v1/checkout/summary") {
      this.summaries.push(body);
      const wanted = typeof body.addressId === "string" ? body.addressId : undefined;
      const sorted = [...this.addresses].sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
      const chosen = wanted ? this.addresses.find((a) => a.id === wanted) : sorted[0];
      if (wanted && !chosen) return refuse({ status: 404, message: "This address doesn't exist.", details: {} });
      const q = this.quote((body.delivery ?? {}) as Record<string, Option>);
      const blockers: string[] = [];
      if (q.view.summary.itemCount === 0 && q.view.summary.issueCount === 0) blockers.push("cart_empty");
      if (q.view.summary.issueCount > 0) blockers.push("cart_issues");
      if (!chosen) blockers.push("no_address");
      return json(route, 200, { packages: q.packages, address: chosen ?? null, paymentMethods: this.methods(q.totals.totalCentavos), totals: q.totals, canPlaceOrder: blockers.length === 0, blockers });
    }

    if (req.method() === "POST" && path === "/api/v1/orders") {
      const key = req.headers()["idempotency-key"];
      const input = body as (typeof this.placed)[number]["body"];
      this.placed.push({ key, body: input });
      if (this.inProgress > 0) {
        this.inProgress--;
        return refuse({ status: 409, message: "Your order is still being set up. Please wait a moment.", details: { reason: "request_in_progress", retryAfterSeconds: 1 } }, { "Retry-After": "1" });
      }
      const replay = key ? this.keys.get(key) : undefined;
      const earlier = replay ? this.orders.get(replay) : undefined;
      if (earlier) return json(route, 200, { order: earlier, nextAction: earlier.status === "PENDING_PAYMENT" && earlier.payment.checkoutUrl ? { type: "redirect", url: earlier.payment.checkoutUrl } : null });
      const chosen = this.addresses.find((a) => a.id === input.addressId);
      if (!chosen) return refuse({ status: 404, message: "This address doesn't exist.", details: {} });
      const q = this.quote(input.delivery ?? {});
      if (!q.view.summary.canCheckout) {
        const empty = q.view.summary.itemCount === 0 && q.view.summary.issueCount === 0;
        return refuse({ status: 409, message: empty ? "Your cart is empty." : "Some items in your cart need attention first.", details: { reason: empty ? "cart_empty" : "cart_issues" } });
      }
      const [no] = q.refused;
      if (no) return refuse({ status: 409, message: `Express delivery isn't available for the items from ${no.name}. Choose Standard delivery.`, details: { reason: "express_unavailable", store: no.slug } });
      if (q.totals.totalCentavos !== input.expectedTotalCentavos)
        return refuse({ status: 409, message: "Prices or delivery changed since you looked. Please check your order again.", details: { reason: "total_changed", totalCentavos: q.totals.totalCentavos } });
      const cod = input.paymentMethod === "COD";
      if (!cod && !this.online) return refuse({ status: 503, message: "Online payment is unavailable right now. Try again in a few minutes, or choose cash on delivery.", details: {} });
      const codNo = cod ? this.codRefusal(q.totals.totalCentavos) : null;
      if (codNo) return refuse(codNo);
      if (this.refuseNext) {
        const r = this.refuseNext;
        this.refuseNext = null;
        return refuse(r);
      }

      const n = this.next++;
      const id = `0193d0de-0000-7000-a000-${String(n).padStart(12, "0")}`;
      const at = new Date(this.now()).toISOString();
      const order: FakeOrder = {
        id,
        number: `VD-${n}`,
        status: "PENDING_PAYMENT",
        createdAt: at,
        placedAt: null,
        cancelledAt: null,
        payment: { method: input.paymentMethod, status: "PENDING", checkoutUrl: null, expiresAt: cod ? null : new Date(this.now() + 15 * MINUTE).toISOString(), paidAt: null },
        packages: q.packages.map((p, i) => ({
          id: `package-${n}-${i}`,
          store: { ...p.store, logoUrl: null, rating: { avg: 4.8, count: 120 } },
          status: "AWAITING_PAYMENT",
          deliveryOption: p.delivery.option,
          deliveryDays: p.delivery.days,
          subtotalCentavos: p.subtotalCentavos,
          deliveryCentavos: p.delivery.feeCentavos,
          estimatedDelivery: null,
          items: p.items.map((it, j) => ({
            id: `item-${n}-${i}-${j}`,
            productId: it.productId,
            variantId: it.variantId,
            title: it.title,
            variantName: it.variantName,
            imageUrl: it.image?.url ?? null,
            unitPriceCentavos: it.unitPriceCentavos,
            quantity: it.quantity,
            lineTotalCentavos: it.lineTotalCentavos
          }))
        })),
        itemCount: q.view.summary.itemCount,
        totals: { subtotalCentavos: q.totals.subtotalCentavos, deliveryCentavos: q.totals.deliveryCentavos, discountCentavos: 0, totalCentavos: q.totals.totalCentavos },
        address: { fullName: chosen.fullName, phone: chosen.phone, region: chosen.region, province: chosen.province, city: chosen.city, barangay: chosen.barangay, street: chosen.street, postalCode: chosen.postalCode, label: chosen.label }
      };
      this.orders.set(id, order);
      if (key) this.keys.set(key, id);
      if (cod) this.confirm(order, false);
      else this.startPayment(order, input.paymentMethod);
      return json(route, 201, { order, nextAction: order.payment.checkoutUrl && !cod ? { type: "redirect", url: order.payment.checkoutUrl } : null });
    }

    const match = path.match(/^\/api\/v1\/orders\/([^/]+)(\/payment|\/cancel)?$/);
    const order = match ? this.orders.get(match[1] ?? "") : undefined;
    if (match && !order) return refuse({ status: 404, message: "This order doesn't exist.", details: {} });
    if (order && req.method() === "GET" && !match?.[2]) {
      // Past its 15 minutes: closed when asked (like the API).
      if (order.status === "PENDING_PAYMENT" && order.payment.expiresAt && Date.parse(order.payment.expiresAt) <= this.now()) this.cancelUnpaid(order, "EXPIRED");
      return json(route, 200, { order });
    }
    if (order && req.method() === "POST" && match?.[2] === "/payment") {
      const method = body.paymentMethod as Method;
      if (order.status === "PLACED") return json(route, 200, { order, nextAction: null });
      if (order.status !== "PENDING_PAYMENT") return refuse({ status: 409, message: "This order can no longer be paid. Its items are back in stock; place a new order from your cart.", details: { reason: "order_closed" } });
      if (method !== "COD" && !this.online) return refuse({ status: 503, message: "Online payment is unavailable right now. Try again in a few minutes, or choose cash on delivery.", details: {} });
      if (method === "COD") {
        const no = this.codRefusal(order.totals.totalCentavos);
        if (no) return refuse(no);
        order.payment = { ...order.payment, method: "COD" };
        this.confirm(order, false);
        return json(route, 200, { order, nextAction: null });
      }
      this.startPayment(order, method);
      return json(route, 200, { order, nextAction: { type: "redirect", url: order.payment.checkoutUrl } });
    }
    if (order && req.method() === "POST" && match?.[2] === "/cancel") {
      if (order.status !== "PENDING_PAYMENT") return refuse({ status: 409, message: "This order can't be cancelled.", details: { reason: "not_pending" } });
      this.cancelUnpaid(order, "EXPIRED");
      return json(route, 200, { order });
    }
    return json(route, 404, { error: { code: "NOT_FOUND", message: `Not faked: ${req.method()} ${path}` } });
  }

  /** PayMongo's hosted page: "Pay" confirms the payment and goes to the success URL; "Back to Vendora" to the cancel URL. */
  async handlePayMongo(route: Route) {
    const url = new URL(route.request().url());
    const [session = "", action] = url.pathname.slice(1).split("/");
    const orderId = this.sessions.get(session);
    if (!orderId) return route.fulfill({ status: 404, contentType: "text/html; charset=utf-8", body: "<!doctype html><title>Not found</title><h1>No such checkout</h1>" });
    const back = `${this.origin}/checkout/payment?order=${orderId}`;
    if (action === "pay") {
      this.pay(orderId);
      return route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: `<!doctype html><title>Paid</title><script>location.replace(${JSON.stringify(back)})</script>` });
    }
    const order = this.orders.get(orderId);
    return route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: `<!doctype html><html lang="en"><title>PayMongo test checkout</title><main><h1>PayMongo test checkout</h1><p>${order?.payment.method} · ${order?.number}</p><a href="/${session}/pay">Pay</a> <a href="${back}&amp;cancelled=1">Back to Vendora</a></main></html>`
    });
  }
}

/** Checkout, orders and PayMongo on this page (after fakeApi and fakeCart: the newest route wins). */
export async function fakeCheckout(page: Page, cart: FakeCart, checkout = new FakeCheckout(cart)) {
  await page.route(/\/api\/v1\/(checkout\/summary|orders)(\/|$)/, (route) => checkout.handle(route));
  await page.route(`${PAYMONGO}/**`, (route) => checkout.handlePayMongo(route));
  return checkout;
}
