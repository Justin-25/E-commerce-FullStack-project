import type { Page, Route } from "@playwright/test";
import { BEST_SELLERS, DEALS } from "./catalogData";
import { json } from "./fakeApi";
import { PRODUCT } from "./fakeProduct";

// A stand-in for the cart API (openapi.yaml Cart, /cart/*) with the real rules (backend cart.service.ts): one package per
// store, newest first; issues for unavailable, sold out and not enough stock; free delivery from ₱999 per store, else ₱49;
// at most 99 of one item and 50 different items; the guest preview and the merge at sign-in.

type Option = {
  variantId: string;
  productId: string;
  slug: string;
  title: string;
  variantName: string;
  image: { url: string; alt: string | null } | null;
  priceCentavos: number;
  compareAtCentavos: number | null;
  saleEndsAt: string | null;
  stock: number;
  store: { slug: string; name: string };
  visible: boolean;
};

const FREE_FROM = 99_900;
const FEE = 4_900;
const LOW_STOCK = 5;

/** Every option the fake sells: AuraSound's three (as on the fake Product page) and each one-option card's. */
export function cartOptions(): Map<string, Option> {
  const aura = DEALS[0]!;
  const options: Option[] = PRODUCT.variants.map((v, i) => ({
    variantId: v.id,
    productId: PRODUCT.id,
    slug: PRODUCT.slug,
    title: aura.title,
    variantName: v.name,
    image: aura.image,
    priceCentavos: v.priceCentavos,
    compareAtCentavos: v.compareAtCentavos,
    saleEndsAt: v.saleEndsAt,
    stock: [40, 3, 0][i] ?? 40,
    store: aura.store,
    visible: true
  }));
  for (const c of [...DEALS, ...BEST_SELLERS])
    if (c.onlyVariantId)
      options.push({
        variantId: c.onlyVariantId,
        productId: c.id,
        slug: c.slug,
        title: c.title,
        variantName: "Standard",
        image: c.image,
        priceCentavos: c.priceCentavos,
        compareAtCentavos: c.compareAtCentavos,
        saleEndsAt: c.saleEndsAt,
        stock: c.inStock ? 40 : 0,
        store: c.store,
        visible: true
      });
  return new Map(options.map((o) => [o.variantId, o]));
}

export type Line = { variantId: string; quantity: number; priceAtAddCentavos: number | null };

export class FakeCart {
  readonly options = cartOptions();
  /** The account cart (signed in), newest first. */
  lines: Line[] = [];
  readonly merges: { variantId: string; quantity: number }[][] = [];
  readonly calls: string[] = [];
  /** Hold the cart's answers (to see the page while it waits); call the returned function to let them through. */
  private held: Promise<void> | null = null;

  hold(): () => void {
    let release = () => {};
    this.held = new Promise((r) => (release = r));
    return () => {
      this.held = null;
      release();
    };
  }

  option(variantId: string): Option {
    const o = this.options.get(variantId);
    if (!o) throw new Error(`fakeCart: unknown option ${variantId}`);
    return o;
  }

  view(lines: Line[]) {
    const groups = new Map<string, { store: Option["store"]; items: object[]; subtotalCentavos: number; deliveryCentavos: number; freeDelivery: object; expressAvailable: boolean }>();
    let itemCount = 0;
    let savings = 0;
    let issueCount = 0;
    for (const line of lines) {
      const o = this.options.get(line.variantId);
      if (!o) continue;
      const issue = !o.visible ? "unavailable" : o.stock <= 0 ? "out_of_stock" : line.quantity > o.stock ? "not_enough_stock" : null;
      const stock = !o.visible || o.stock <= 0 ? { status: "out_of_stock" } : o.stock <= LOW_STOCK ? { status: "low_stock", left: o.stock } : { status: "in_stock" };
      const group = groups.get(o.store.slug) ?? { store: o.store, items: [], subtotalCentavos: 0, deliveryCentavos: 0, freeDelivery: {}, expressAvailable: true };
      groups.set(o.store.slug, group);
      const lineTotal = o.priceCentavos * line.quantity;
      group.items.push({
        variantId: o.variantId,
        productId: o.productId,
        slug: o.slug,
        title: o.title,
        variantName: o.variantName,
        image: o.image,
        quantity: line.quantity,
        unitPriceCentavos: o.priceCentavos,
        compareAtCentavos: o.compareAtCentavos,
        saleEndsAt: o.saleEndsAt,
        lineTotalCentavos: lineTotal,
        stock,
        maxQuantity: o.visible ? Math.max(0, Math.min(o.stock, 99)) : 0,
        priceChange: o.visible && line.priceAtAddCentavos !== null && line.priceAtAddCentavos !== o.priceCentavos ? { fromCentavos: line.priceAtAddCentavos, toCentavos: o.priceCentavos } : null,
        issue
      });
      if (issue) {
        issueCount++;
        continue;
      }
      itemCount += line.quantity;
      group.subtotalCentavos += lineTotal;
      if (o.compareAtCentavos !== null) savings += (o.compareAtCentavos - o.priceCentavos) * line.quantity;
    }
    for (const g of groups.values()) {
      const qualifies = g.subtotalCentavos >= FREE_FROM;
      g.deliveryCentavos = g.subtotalCentavos === 0 || qualifies ? 0 : FEE;
      g.freeDelivery = { thresholdCentavos: FREE_FROM, qualifies, remainingCentavos: Math.max(0, FREE_FROM - g.subtotalCentavos) };
    }
    const list = [...groups.values()];
    const subtotal = list.reduce((s, g) => s + g.subtotalCentavos, 0);
    const delivery = list.reduce((s, g) => s + g.deliveryCentavos, 0);
    return {
      groups: list,
      summary: { itemCount, subtotalCentavos: subtotal, savingsCentavos: savings, deliveryCentavos: delivery, totalCentavos: subtotal + delivery, issueCount, canCheckout: itemCount > 0 && issueCount === 0 }
    };
  }

  /** Lines in the order a guest's browser sends them ("id:2,id:1"). */
  static parseItems(items: string): Line[] {
    const out = new Map<string, number>();
    for (const pair of items.split(",").filter(Boolean)) {
      const [variantId = "", q = "1"] = pair.split(":");
      out.set(variantId, (out.get(variantId) ?? 0) + Number(q));
    }
    return [...out].map(([variantId, quantity]) => ({ variantId, quantity: Math.min(quantity, 99), priceAtAddCentavos: null }));
  }

  async handle(route: Route) {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    this.calls.push(`${req.method()} ${path}${url.search}`);
    if (this.held) await this.held;
    const body = (req.postDataJSON() ?? {}) as { variantId?: string; quantity?: number; items?: { variantId: string; quantity: number }[] };
    const refuse = (status: number, message: string, details?: object) => json(route, status, { error: { code: status === 404 ? "NOT_FOUND" : "CONFLICT", message, details } });

    if (req.method() === "GET" && path === "/api/v1/cart") return json(route, 200, { cart: this.view(this.lines) });
    if (req.method() === "GET" && path === "/api/v1/cart/preview") return json(route, 200, { cart: this.view(FakeCart.parseItems(url.searchParams.get("items") ?? "")) });
    if (req.method() === "GET" && path === "/api/v1/cart/recommendations") {
      const inCart = new Set([...this.lines, ...FakeCart.parseItems(url.searchParams.get("items") ?? "")].map((l) => this.options.get(l.variantId)?.productId));
      const items = BEST_SELLERS.filter((c) => c.inStock && !inCart.has(c.id)).slice(0, 5);
      const any = inCart.size > 0;
      return json(route, 200, { basedOn: any ? "cart" : "popular", items, seeAll: any ? { categorySlug: "electronics", categoryName: "Electronics" } : null });
    }
    if (req.method() === "POST" && path === "/api/v1/cart/items") {
      const o = this.options.get(body.variantId ?? "");
      if (!o || !o.visible) return refuse(404, "This item isn't available.");
      const quantity = body.quantity ?? 1;
      const existing = this.lines.find((l) => l.variantId === o.variantId);
      const inCart = existing?.quantity ?? 0;
      if (o.stock <= 0) return refuse(409, "This item is sold out.");
      if (!existing && this.lines.length >= 50) return refuse(409, "Your cart is full (50 different items). Check out or remove something first.");
      if (inCart + quantity > 99) return refuse(409, "You can buy up to 99 of one item.", { inCart });
      if (inCart + quantity > o.stock) return refuse(409, inCart > 0 ? `Only ${o.stock} left, and ${inCart} ${inCart === 1 ? "is" : "are"} already in your cart.` : `Only ${o.stock} left.`, { left: o.stock, inCart });
      if (existing) existing.quantity += quantity;
      else this.lines.unshift({ variantId: o.variantId, quantity, priceAtAddCentavos: o.priceCentavos });
      return json(route, 200, { cart: this.view(this.lines) });
    }
    const item = path.match(/^\/api\/v1\/cart\/items\/([0-9a-f-]+)$/)?.[1];
    if (item && req.method() === "PATCH") {
      const line = this.lines.find((l) => l.variantId === item);
      if (!line) return refuse(404, "This item isn't in your cart.");
      const o = this.option(item);
      if (!o.visible) return refuse(409, "This item is no longer available. Remove it from your cart.");
      if ((body.quantity ?? 1) > o.stock) return refuse(409, `Only ${o.stock} left.`, { left: o.stock, inCart: line.quantity });
      line.quantity = body.quantity ?? 1;
      line.priceAtAddCentavos = o.priceCentavos; // the shopper has seen today's price
      return json(route, 200, { cart: this.view(this.lines) });
    }
    if (item && req.method() === "DELETE") {
      this.lines = this.lines.filter((l) => l.variantId !== item);
      return json(route, 200, { cart: this.view(this.lines) });
    }
    if (req.method() === "POST" && path === "/api/v1/cart/merge") {
      const items = body.items ?? [];
      this.merges.push(items);
      const merge = { added: 0, adjusted: [] as object[], skipped: [] as object[] };
      for (const i of items) {
        const o = this.options.get(i.variantId);
        if (!o || !o.visible) {
          merge.skipped.push({ variantId: i.variantId, reason: "unavailable" });
          continue;
        }
        if (o.stock <= 0) {
          merge.skipped.push({ variantId: i.variantId, reason: "sold_out" });
          continue;
        }
        const existing = this.lines.find((l) => l.variantId === i.variantId);
        const wanted = (existing?.quantity ?? 0) + i.quantity;
        const quantity = Math.min(wanted, o.stock, 99);
        if (quantity < wanted) merge.adjusted.push({ variantId: i.variantId, quantity });
        if (existing) existing.quantity = quantity;
        else this.lines.unshift({ variantId: i.variantId, quantity, priceAtAddCentavos: o.priceCentavos });
        merge.added++;
      }
      return json(route, 200, { cart: this.view(this.lines), merge });
    }
    return json(route, 404, { error: { code: "NOT_FOUND", message: `Not faked: ${req.method()} ${path}` } });
  }
}

/** The fake cart on this page (after fakeApi: the newest route wins). */
export async function fakeCart(page: Page, cart = new FakeCart()) {
  await page.route("**/api/v1/cart**", (route) => cart.handle(route));
  return cart;
}
