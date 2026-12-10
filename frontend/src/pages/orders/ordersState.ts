import type { components } from "@/api/schema";
import type { IconName } from "@/components/icons/Icon";
import type { BadgeVariant } from "@/components/ui/Badge";
import { peso } from "@/lib/money";
import { formatArrival, formatDate, formatDay, formatDayTime, formatTime } from "@/lib/time";
import { METHODS, type Order, type OrderPackage, type PaymentMethod } from "@/pages/checkout/checkoutApi";

export type OrderCard = components["schemas"]["OrderCard"];
export type OrderList = components["schemas"]["OrderList"];
export type CardPackage = OrderCard["packages"][number];
export type PackageStatus = NonNullable<OrderPackage["status"]>;

// --- "Your orders": the tab, search and page live in the address (/orders?tab=to_ship&q=serum&page=2) ---

export const ORDER_TABS = ["all", "to_ship", "on_the_way", "delivered"] as const;
export type OrdersTab = (typeof ORDER_TABS)[number];
export type OrdersView = { tab: OrdersTab; q: string; page: number };
export const FIRST_PAGE: OrdersView = { tab: "all", q: "", page: 1 };

const TAB_LABEL: Record<OrdersTab, string> = { all: "All", to_ship: "To ship", on_the_way: "On the way", delivered: "Delivered" };
const TAB_COUNT: Record<OrdersTab, keyof OrderList["counts"]> = { all: "all", to_ship: "toShip", on_the_way: "onTheWay", delivered: "delivered" };
/** The API's limits (GET /orders): 50 pages, 100 characters. */
const MAX_PAGE = 50;
const MAX_Q = 100;

export function parseOrdersView(params: URLSearchParams): OrdersView {
  const tab = params.get("tab") ?? "";
  const page = Number(params.get("page"));
  return {
    tab: (ORDER_TABS as readonly string[]).includes(tab) ? (tab as OrdersTab) : "all",
    q: (params.get("q") ?? "").trim().slice(0, MAX_Q),
    page: Number.isInteger(page) && page >= 1 ? Math.min(page, MAX_PAGE) : 1
  };
}

/** The defaults are left out: "/orders", "/orders?tab=delivered", "/orders?q=serum&page=2". */
export function ordersHref(view: OrdersView): string {
  const params = new URLSearchParams();
  if (view.tab !== "all") params.set("tab", view.tab);
  if (view.q) params.set("q", view.q);
  if (view.page > 1) params.set("page", String(view.page));
  const query = params.toString();
  return query ? `/orders?${query}` : "/orders";
}

/** Figma's tabs: "All", "To ship (1)", "On the way (1)", "Delivered" (a count only where something is waiting). */
export function tabText(tab: OrdersTab, counts: OrderList["counts"] | undefined, withCount: boolean): string {
  const n = counts?.[TAB_COUNT[tab]] ?? 0;
  return withCount && (tab === "to_ship" || tab === "on_the_way") && n > 0 ? `${TAB_LABEL[tab]} (${n})` : TAB_LABEL[tab];
}

export const orderCount = (n: number) => `${n} ${n === 1 ? "order" : "orders"}`;

/** What an empty list says: about the search, the tab, or no orders at all. */
export function emptyText(view: OrdersView): { title: string; message: string } {
  if (view.q) return { title: `No orders match “${view.q}”`, message: "Try an order number like VD-21458, or a word from a product's name." };
  if (view.tab === "to_ship") return { title: "Nothing to ship", message: "Orders the sellers are still preparing show here." };
  if (view.tab === "on_the_way") return { title: "Nothing on the way", message: "Packages the sellers have shipped show here." };
  if (view.tab === "delivered") return { title: "Nothing delivered yet", message: "Packages you've received show here." };
  return { title: "No orders yet", message: "When you buy something, you can follow it here." };
}

// --- one order ---

/** A package's status badge (Figma: Shipped is green, the rest grey; waiting for payment and returns amber). */
export const PACKAGE_STATUS: Record<PackageStatus, { label: string; variant: BadgeVariant }> = {
  AWAITING_PAYMENT: { label: "Waiting for payment", variant: "warning" },
  PREPARING: { label: "Preparing", variant: "neutral" },
  SHIPPED: { label: "Shipped", variant: "success" },
  DELIVERED: { label: "Delivered", variant: "neutral" },
  CANCELLED: { label: "Cancelled", variant: "neutral" },
  RETURN_REQUESTED: { label: "Return requested", variant: "warning" },
  RETURNED: { label: "Returned", variant: "neutral" }
};

export const METHOD_ICON: Record<PaymentMethod, IconName> = { GCASH: "wallet", MAYA: "wallet", CARD: "credit-card", COD: "banknote" };

/** The order page's badge: its packages' status when they agree ("Shipped"), else "In progress". */
export function orderBadge(order: Pick<Order, "status" | "packages">): { label: string; variant: BadgeVariant } {
  if (order.status === "PENDING_PAYMENT") return PACKAGE_STATUS.AWAITING_PAYMENT;
  if (order.status === "CANCELLED") return PACKAGE_STATUS.CANCELLED;
  const live = order.packages.filter((p) => p.status !== "CANCELLED");
  const first = live[0]?.status;
  if (first && live.every((p) => p.status === first)) return PACKAGE_STATUS[first];
  return { label: "In progress", variant: "neutral" };
}

/** "Placed Nov 17, 2026 · Paid with GCash", "Placed … · Cash on delivery", "Ordered Dec 9, 2026 · Waiting for payment". */
export function placedLine(o: Pick<OrderCard, "status" | "createdAt" | "placedAt" | "paymentMethod">): string {
  if (!o.placedAt) return `Ordered ${formatDate(o.createdAt)} · ${o.status === "PENDING_PAYMENT" ? "Waiting for payment" : "Not paid"}`;
  return `Placed ${formatDate(o.placedAt)} · ${o.paymentMethod === "COD" ? "Cash on delivery" : `Paid with ${METHODS[o.paymentMethod].short}`}`;
}

/** A package on the orders list: "AuraSound Pro … + 1 more", "Hydra Steel Insulated Bottle × 2". */
export function itemsText(pkg: Pick<CardPackage, "items" | "moreItems">): string {
  const items = pkg.items ?? [];
  const [first] = items;
  if (!first) return "";
  const more = items.length - 1 + (pkg.moreItems ?? 0);
  if (more > 0) return `${first.title ?? ""} + ${more} more`;
  return (first.quantity ?? 1) > 1 ? `${first.title ?? ""} × ${first.quantity}` : (first.title ?? "");
}

/** Under a package on the list: when it arrives (green once shipped) or arrived. */
export function packageNote(pkg: Pick<CardPackage, "status" | "estimatedDelivery" | "deliveredAt">, now = new Date()): { text: string; shipped: boolean } | null {
  const est = pkg.estimatedDelivery;
  if ((pkg.status === "PREPARING" || pkg.status === "SHIPPED") && est?.earliest && est.latest) return { text: formatArrival(est.earliest, est.latest), shipped: pkg.status === "SHIPPED" };
  if (pkg.status === "DELIVERED") return { text: pkg.deliveredAt ? `Delivered ${formatDay(pkg.deliveredAt, now)}` : "Delivered", shipped: false };
  if (pkg.status === "AWAITING_PAYMENT") return { text: "Pay within 15 minutes of ordering, or it's cancelled", shipped: false };
  return null;
}

/**
 * The buttons on an order's card (View details is always there): Pay now while it waits for payment, Track package once
 * something shipped, Buy again when it's finished. Not for an unpaid order that ran out of time: its items are still
 * in the cart.
 */
export type CardAction = "pay" | "track" | "buyAgain" | "review";
export function cardActions(o: Pick<OrderCard, "status" | "placedAt" | "packages">): CardAction[] {
  if (o.status === "PENDING_PAYMENT") return ["pay"];
  const actions: CardAction[] = [];
  if (o.packages.some((p) => p.status === "SHIPPED")) actions.push("track");
  if (o.status === "COMPLETED" || (o.status === "CANCELLED" && o.placedAt !== null)) actions.push("buyAgain");
  // Figma: "Write a review" (ghost, star) while a delivered package has an item without a review.
  if (o.packages.some((p) => (p.reviewableItems ?? 0) > 0)) actions.push("review");
  return actions;
}

/** Buy again is offered on the order page too, under the same rule. */
export const canBuyAgain = (o: Pick<Order, "status" | "placedAt">) => o.status === "COMPLETED" || (o.status === "CANCELLED" && o.placedAt !== null);

/** The top of a package's status card: an icon, the headline ("Arrives Nov 14 – Nov 17") and who sold it. */
export type StatusHead = { icon: IconName; tone: "success" | "warning" | "neutral" | "muted"; title: string; detail: string };
export function statusHead(pkg: OrderPackage, now = new Date()): StatusHead {
  const store = pkg.store?.name ?? "the seller";
  const sold = `Sold by ${store}`;
  const est = pkg.estimatedDelivery;
  const arrival = est?.earliest && est.latest ? formatArrival(est.earliest, est.latest) : null;
  switch (pkg.status) {
    case "AWAITING_PAYMENT":
      return { icon: "clock", tone: "warning", title: "Waiting for payment", detail: sold };
    case "SHIPPED": {
      const via = pkg.courier ? (pkg.trackingNumber ? ` · Tracking ${pkg.courier} ${pkg.trackingNumber}` : ` · Shipped with ${pkg.courier}`) : "";
      return { icon: "truck", tone: "success", title: arrival ?? "On the way", detail: `${sold}${via}` };
    }
    case "DELIVERED":
      return { icon: "circle-check", tone: "success", title: pkg.deliveredAt ? `Delivered ${formatDay(pkg.deliveredAt, now)}` : "Delivered", detail: sold };
    case "CANCELLED":
      return { icon: "circle-x", tone: "muted", title: pkg.cancellation?.message ?? "Cancelled", detail: pkg.cancelledAt ? `${store} · ${formatDayTime(pkg.cancelledAt, now)}` : store };
    case "RETURN_REQUESTED":
      return { icon: "rotate-ccw", tone: "warning", title: "Return requested", detail: sold };
    case "RETURNED":
      return { icon: "rotate-ccw", tone: "muted", title: "Returned", detail: sold };
    default:
      return { icon: "package", tone: "neutral", title: arrival ?? "Preparing your package", detail: pkg.shipBy ? `${sold} · Ships by ${formatDay(pkg.shipBy, now)}` : sold };
  }
}

const STEP_LABEL = { ORDERED: "Ordered", PREPARING: "Preparing", SHIPPED: "Shipped", DELIVERED: "Delivered" } as const;
/** Figma's 4-step progress (desktop): each step's name, its date ("—" until reached), and whether it's reached. */
export function stepsView(pkg: Pick<OrderPackage, "steps">, now = new Date()): { label: string; date: string; done: boolean }[] {
  return (pkg.steps ?? []).map((s) => ({ label: STEP_LABEL[s.step ?? "ORDERED"], date: s.at ? formatDay(s.at, now) : "—", done: Boolean(s.at) }));
}

/** "Nov 15, 9:12 AM · Pasay City" under a timeline step. */
export const eventWhen = (e: { at: string; location: string | null }, now = new Date()) => `${formatDayTime(e.at, now)}${e.location ? ` · ${e.location}` : ""}`;

/** Beside "Order received" (Figma 6c). */
export const receivedNote = (autoConfirmAt: string | null | undefined, now = new Date()) =>
  `Got your package? Confirm it here.${autoConfirmAt ? ` If you don't, we'll confirm it automatically on ${formatDay(autoConfirmAt, now)}.` : ""}`;

const refundTo = (method: PaymentMethod) => (method === "CARD" ? "your card" : `your ${METHODS[method].title}`);

/** A cancelled package's money (Figma 6c-2): "Refund to your GCash ₱9,998", "Sent Nov 18", when it shows up. */
export function refundView(pkg: Pick<OrderPackage, "refund">, method: PaymentMethod, now = new Date()) {
  const r = pkg.refund;
  if (!r) return null;
  const label = `Refund to ${refundTo(method)}`;
  const amount = peso(r.amountCentavos ?? 0);
  if (r.status === "sent")
    return {
      label,
      amount,
      badge: { label: r.sentAt ? `Sent ${formatDay(r.sentAt, now)}` : "Sent", variant: "success" as BadgeVariant },
      note: method === "CARD" ? "It can take 5–10 banking days to show on your statement." : `It can take a few days to appear in ${METHODS[method].title}.`
    };
  if (r.status === "delayed")
    return { label, amount, badge: { label: "Delayed", variant: "warning" as BadgeVariant }, note: "Our team is sending it by hand. It can take a few working days; we'll email you when it's sent." };
  return { label, amount, badge: { label: "Processing", variant: "neutral" as BadgeVariant }, note: "We've asked PayMongo to send it back. We'll email you when it's sent." };
}

/**
 * The "Cancel this order?" Modal (Figma 6c-2): "You paid less than an hour ago, so you can still cancel (until 3:41 PM).
 * Everything that hasn't shipped is cancelled, and ₱13,144 goes back to your GCash."
 */
export function cancelText(order: Pick<Order, "cancelUntil" | "packages" | "payment">): string {
  const cod = order.payment.method === "COD";
  const until = order.cancelUntil ? ` (until ${formatTime(order.cancelUntil)})` : "";
  const first = `${cod ? "You placed it" : "You paid"} less than an hour ago, so you can still cancel${until}.`;
  if (cod) return `${first} Everything that hasn't shipped is cancelled. Nothing was charged, since you chose cash on delivery.`;
  const back = order.packages.filter((p) => p.status === "PREPARING").reduce((sum, p) => sum + (p.subtotalCentavos ?? 0) + (p.deliveryCentavos ?? 0), 0);
  return `${first} Everything that hasn't shipped is cancelled, and ${peso(back)} goes back to ${refundTo(order.payment.method)}.`;
}

/** "2 items in this package" */
export const packageItemsTitle = (pkg: Pick<OrderPackage, "items" | "status">) => {
  const n = (pkg.items ?? []).reduce((sum, i) => sum + (i.quantity ?? 1), 0);
  if (pkg.status === "CANCELLED") return n === 1 ? "Cancelled item" : "Cancelled items";
  return `${n} ${n === 1 ? "item" : "items"} in this package`;
};

/** An order's address is an id (emails, Track my order) or its number (VD-21458, what shoppers and the AI write). */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function parseOrderRef(ref: string): { id: string } | { number: string } | null {
  if (UUID.test(ref)) return { id: ref.toLowerCase() };
  const n = /^#?\s*(?:vd\s*-?\s*)?(\d{1,9})$/i.exec(ref.trim())?.[1];
  return n ? { number: `VD-${n}` } : null;
}
