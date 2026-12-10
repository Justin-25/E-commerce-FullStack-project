import { describe, expect, it } from "vitest";
import type { Order, OrderPackage } from "@/pages/checkout/checkoutApi";
import {
  cancelText,
  cardActions,
  emptyText,
  itemsText,
  orderBadge,
  ordersHref,
  packageNote,
  parseOrderRef,
  parseOrdersView,
  placedLine,
  receivedNote,
  refundView,
  statusHead,
  stepsView,
  tabText,
  type CardPackage
} from "./ordersState";

// Built from local parts, so the tests pass in any time zone.
const at = (m: number, d: number, h = 12, min = 0) => new Date(2026, m - 1, d, h, min).toISOString();
const now = new Date(2026, 11, 9, 15);
const pkg = (over: Partial<OrderPackage>): OrderPackage => ({ id: "p1", store: { slug: "peak-outdoors", name: "Peak Outdoors" }, status: "PREPARING", items: [], ...over });

describe("the orders list's address", () => {
  it("reads the tab, search and page, ignoring what the API wouldn't take", () => {
    expect(parseOrdersView(new URLSearchParams("tab=to_ship&q=%20serum%20&page=2"))).toEqual({ tab: "to_ship", q: "serum", page: 2 });
    expect(parseOrdersView(new URLSearchParams("tab=shipped&page=0"))).toEqual({ tab: "all", q: "", page: 1 });
    expect(parseOrdersView(new URLSearchParams("page=999")).page).toBe(50);
    expect(parseOrdersView(new URLSearchParams(`q=${"x".repeat(150)}`)).q).toHaveLength(100);
  });
  it("leaves the defaults out", () => {
    expect(ordersHref({ tab: "all", q: "", page: 1 })).toBe("/orders");
    expect(ordersHref({ tab: "delivered", q: "VD-21458", page: 2 })).toBe("/orders?tab=delivered&q=VD-21458&page=2");
  });
  it("counts only the tabs where something is waiting", () => {
    const counts = { all: 7, toShip: 1, onTheWay: 2, delivered: 4 };
    expect(tabText("to_ship", counts, true)).toBe("To ship (1)");
    expect(tabText("on_the_way", counts, true)).toBe("On the way (2)");
    expect(tabText("delivered", counts, true)).toBe("Delivered");
    expect(tabText("to_ship", counts, false)).toBe("To ship");
    expect(tabText("to_ship", { ...counts, toShip: 0 }, true)).toBe("To ship");
  });
  it("says why the list is empty", () => {
    expect(emptyText({ tab: "all", q: "lamp", page: 1 }).title).toBe("No orders match “lamp”");
    expect(emptyText({ tab: "on_the_way", q: "", page: 1 }).title).toBe("Nothing on the way");
    expect(emptyText({ tab: "all", q: "", page: 1 }).title).toBe("No orders yet");
  });
});

describe("an order's card", () => {
  it("says when it was placed and how it's paid", () => {
    expect(placedLine({ status: "PLACED", createdAt: at(11, 17), placedAt: at(11, 17), paymentMethod: "GCASH" })).toBe("Placed Nov 17, 2026 · Paid with GCash");
    expect(placedLine({ status: "PLACED", createdAt: at(11, 17), placedAt: at(11, 17), paymentMethod: "COD" })).toBe("Placed Nov 17, 2026 · Cash on delivery");
    expect(placedLine({ status: "PENDING_PAYMENT", createdAt: at(12, 9), placedAt: null, paymentMethod: "MAYA" })).toBe("Ordered Dec 9, 2026 · Waiting for payment");
    expect(placedLine({ status: "CANCELLED", createdAt: at(12, 9), placedAt: null, paymentMethod: "MAYA" })).toBe("Ordered Dec 9, 2026 · Not paid");
  });
  it("names the first item and how many more", () => {
    const item = (title: string, quantity = 1) => ({ title, variantName: "Standard", imageUrl: null, quantity });
    expect(itemsText({ items: [item("AuraSound Pro"), item("Boom Mini")], moreItems: 0 })).toBe("AuraSound Pro + 1 more");
    expect(itemsText({ items: [item("A"), item("B"), item("C")], moreItems: 2 })).toBe("A + 4 more");
    expect(itemsText({ items: [item("Hydra Steel Bottle", 2)], moreItems: 0 })).toBe("Hydra Steel Bottle × 2");
    expect(itemsText({ items: [item("Serum")], moreItems: 0 })).toBe("Serum");
  });
  it("says when a package arrives, green once it's shipped", () => {
    const est = { earliest: at(12, 11), latest: at(12, 14) };
    expect(packageNote({ status: "PREPARING", estimatedDelivery: est, deliveredAt: null } as CardPackage, now)).toEqual({ text: "Arrives Dec 11 – Dec 14", shipped: false });
    expect(packageNote({ status: "SHIPPED", estimatedDelivery: est, deliveredAt: null } as CardPackage, now)).toEqual({ text: "Arrives Dec 11 – Dec 14", shipped: true });
    expect(packageNote({ status: "DELIVERED", estimatedDelivery: null, deliveredAt: at(11, 2) } as CardPackage, now)?.text).toBe("Delivered Nov 2");
    expect(packageNote({ status: "CANCELLED", estimatedDelivery: null, deliveredAt: null } as CardPackage, now)).toBeNull();
  });
  it("offers Pay now, Track package and Buy again only when they make sense", () => {
    const card = (status: "PENDING_PAYMENT" | "PLACED" | "COMPLETED" | "CANCELLED", placedAt: string | null, statuses: CardPackage["status"][]) => ({
      status,
      placedAt,
      packages: statuses.map((s) => ({ status: s }))
    });
    expect(cardActions(card("PENDING_PAYMENT", null, ["AWAITING_PAYMENT"]))).toEqual(["pay"]);
    expect(cardActions(card("PLACED", at(12, 1), ["PREPARING", "SHIPPED"]))).toEqual(["track"]);
    expect(cardActions(card("PLACED", at(12, 1), ["PREPARING"]))).toEqual([]);
    expect(cardActions(card("COMPLETED", at(11, 1), ["DELIVERED"]))).toEqual(["buyAgain"]);
    expect(cardActions(card("CANCELLED", at(11, 1), ["CANCELLED"]))).toEqual(["buyAgain"]);
    // Ran out of time unpaid: its items are still in the cart.
    expect(cardActions(card("CANCELLED", null, ["CANCELLED"]))).toEqual([]);
    // Write a review while a delivered package still has an item without one (one of two packages here).
    const delivered = { ...card("PLACED", at(11, 1), []), packages: [{ status: "DELIVERED" as const, reviewableItems: 2 }, { status: "SHIPPED" as const, reviewableItems: 0 }] };
    expect(cardActions(delivered)).toEqual(["track", "review"]);
    expect(cardActions({ ...delivered, packages: [{ status: "DELIVERED", reviewableItems: 0 }] })).toEqual([]);
  });
});

describe("the order page", () => {
  it("badges the order by its packages", () => {
    const order = (status: Order["status"], statuses: NonNullable<OrderPackage["status"]>[]) => ({ status, packages: statuses.map((s) => pkg({ status: s })) });
    expect(orderBadge(order("PLACED", ["SHIPPED"]))).toEqual({ label: "Shipped", variant: "success" });
    expect(orderBadge(order("PLACED", ["SHIPPED", "PREPARING"])).label).toBe("In progress");
    expect(orderBadge(order("COMPLETED", ["DELIVERED", "CANCELLED"])).label).toBe("Delivered");
    expect(orderBadge(order("PENDING_PAYMENT", ["AWAITING_PAYMENT"])).label).toBe("Waiting for payment");
    expect(orderBadge(order("CANCELLED", ["CANCELLED"])).label).toBe("Cancelled");
  });
  it("heads each package's status card like Figma", () => {
    const est = { earliest: at(11, 14), latest: at(11, 17) };
    expect(statusHead(pkg({ status: "SHIPPED", estimatedDelivery: est, courier: "LBC", trackingNumber: "8841 2201" }), now)).toMatchObject({
      icon: "truck",
      title: "Arrives Nov 14 – Nov 17",
      detail: "Sold by Peak Outdoors · Tracking LBC 8841 2201"
    });
    expect(statusHead(pkg({ status: "SHIPPED", estimatedDelivery: est, courier: "LBC", trackingNumber: null }), now).detail).toBe("Sold by Peak Outdoors · Shipped with LBC");
    expect(statusHead(pkg({ status: "PREPARING", estimatedDelivery: est, shipBy: at(12, 11, 18) }), now).detail).toBe("Sold by Peak Outdoors · Ships by Dec 11");
    expect(statusHead(pkg({ status: "DELIVERED", deliveredAt: at(11, 2) }), now).title).toBe("Delivered Nov 2");
    expect(
      statusHead(pkg({ status: "CANCELLED", cancelledAt: at(11, 18, 10, 5), cancellation: { by: "seller", reason: "OUT_OF_STOCK", message: "Cancelled by the seller · out of stock" } }), now)
    ).toMatchObject({ icon: "circle-x", title: "Cancelled by the seller · out of stock", detail: "Peak Outdoors · Nov 18, 10:05 AM" });
  });
  it("lists the 4 steps with the day each was reached", () => {
    const steps = stepsView(pkg({ steps: [{ step: "ORDERED", at: at(11, 12) }, { step: "PREPARING", at: at(11, 12) }, { step: "SHIPPED", at: at(11, 14) }, { step: "DELIVERED", at: null }] }), now);
    expect(steps.map((s) => `${s.label} ${s.date} ${s.done}`)).toEqual(["Ordered Nov 12 true", "Preparing Nov 12 true", "Shipped Nov 14 true", "Delivered — false"]);
  });
  it("says when a shipped package is confirmed by itself", () => {
    expect(receivedNote(at(11, 21), now)).toBe("Got your package? Confirm it here. If you don't, we'll confirm it automatically on Nov 21.");
  });
  it("explains a cancelled package's refund", () => {
    const refund = (status: "processing" | "sent" | "delayed") => pkg({ status: "CANCELLED", refund: { amountCentavos: 999_800, status, sentAt: status === "sent" ? at(11, 18) : null } });
    expect(refundView(refund("sent"), "GCASH", now)).toMatchObject({
      label: "Refund to your GCash",
      amount: "₱9,998",
      badge: { label: "Sent Nov 18", variant: "success" },
      note: "It can take a few days to appear in GCash."
    });
    expect(refundView(refund("delayed"), "CARD", now)).toMatchObject({ label: "Refund to your card", badge: { label: "Delayed" } });
    expect(refundView(refund("processing"), "MAYA", now)?.badge.label).toBe("Processing");
    expect(refundView(pkg({ status: "CANCELLED", refund: null }), "COD", now)).toBeNull();
  });
  it("words the Cancel order Modal with what goes back", () => {
    const until = at(12, 9, 15, 41);
    const packages = [pkg({ status: "PREPARING", subtotalCentavos: 1_309_500, deliveryCentavos: 4_900 }), pkg({ status: "SHIPPED", subtotalCentavos: 50_000, deliveryCentavos: 0 })];
    const gcash = { cancelUntil: until, packages, payment: { method: "GCASH" as const, status: "PAID" as const, checkoutUrl: null, expiresAt: null, paidAt: at(12, 9, 14, 41) } };
    expect(cancelText(gcash)).toBe("You paid less than an hour ago, so you can still cancel (until 3:41 PM). Everything that hasn't shipped is cancelled, and ₱13,144 goes back to your GCash.");
    expect(cancelText({ ...gcash, payment: { ...gcash.payment, method: "COD" } })).toBe(
      "You placed it less than an hour ago, so you can still cancel (until 3:41 PM). Everything that hasn't shipped is cancelled. Nothing was charged, since you chose cash on delivery."
    );
  });
  it("finds an order by its id or its number", () => {
    expect(parseOrderRef("0193D0DE-0000-7000-A000-000000021458")).toEqual({ id: "0193d0de-0000-7000-a000-000000021458" });
    expect(parseOrderRef("VD-21458")).toEqual({ number: "VD-21458" });
    expect(parseOrderRef("vd21458")).toEqual({ number: "VD-21458" });
    expect(parseOrderRef("21458")).toEqual({ number: "VD-21458" });
    expect(parseOrderRef("not-an-order")).toBeNull();
  });
});
