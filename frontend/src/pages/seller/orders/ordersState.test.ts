import { describe, expect, it } from "vitest";
import {
  alertTitle,
  emptyText,
  exportedText,
  filenameFrom,
  hourText,
  itemsText,
  ordersHref,
  parseOrdersView,
  shipByText,
  statusBadge,
  tabCount,
  TO_SHIP,
  type OrderRow
} from "./ordersState";

// Built from local parts, so the tests pass in any time zone.
const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min);
const now = at(2026, 11, 17, 15);
const first = { title: "AuraSound Pro", variantName: "Sand", imageUrl: null, quantity: 1 };

describe("the address", () => {
  it("opens on To ship, and keeps only what differs from it", () => {
    expect(parseOrdersView(new URLSearchParams(""))).toEqual(TO_SHIP);
    expect(ordersHref(TO_SHIP)).toBe("/seller/orders");
    const view = parseOrdersView(new URLSearchParams("tab=shipped&q=%20aura%20&page=2"));
    expect(view).toEqual({ tab: "shipped", q: "aura", page: 2 });
    expect(ordersHref(view)).toBe("/seller/orders?tab=shipped&q=aura&page=2");
    expect(ordersHref({ ...TO_SHIP, tab: "all" })).toBe("/seller/orders?tab=all");
  });
  it("ignores what the API would refuse: an unknown tab, page 0 or 51, a search over 100 characters", () => {
    expect(parseOrdersView(new URLSearchParams("tab=returns&page=0")).tab).toBe("to_ship");
    expect(parseOrdersView(new URLSearchParams("page=0")).page).toBe(1);
    expect(parseOrdersView(new URLSearchParams("page=1.5")).page).toBe(1);
    expect(parseOrdersView(new URLSearchParams("page=51")).page).toBe(50);
    expect(parseOrdersView(new URLSearchParams(`q=${"a".repeat(120)}`)).q).toHaveLength(100);
  });
  it("counts the tabs like Figma: To ship (12), Shipped (31), Delivered (1,204), All", () => {
    const counts = { toShip: 12, shipped: 31, delivered: 1204, all: 1250 };
    expect(tabCount("to_ship", counts)).toBe(" (12)");
    expect(tabCount("delivered", counts)).toBe(" (1,204)");
    expect(tabCount("all", counts)).toBeUndefined();
    expect(tabCount("shipped", undefined)).toBeUndefined();
  });
});

describe("a row", () => {
  it("badges: To ship, Late, Shipped, Delivered, Cancelled and returns", () => {
    expect(statusBadge({ status: "PREPARING", late: false })).toEqual({ label: "To ship", variant: "neutral" });
    expect(statusBadge({ status: "PREPARING", late: true })).toEqual({ label: "Late", variant: "deal" });
    expect(statusBadge({ status: "SHIPPED", late: false })).toEqual({ label: "Shipped", variant: "success" });
    expect(statusBadge({ status: "DELIVERED", late: false })).toEqual({ label: "Delivered", variant: "success" });
    expect(statusBadge({ status: "CANCELLED", late: false })).toEqual({ label: "Cancelled", variant: "neutral" });
    expect(statusBadge({ status: "RETURN_REQUESTED", late: false }).label).toBe("Return requested");
  });
  it("names the items like Figma's Items column", () => {
    expect(itemsText({ first, moreLines: 1, units: 2 })).toEqual({ main: "AuraSound Pro + 1 more", units: "2 items" });
    expect(itemsText({ first: { ...first, quantity: 2 }, moreLines: 0, units: 2 })).toEqual({ main: "AuraSound Pro × 2", units: "2 items" });
    expect(itemsText({ first, moreLines: 0, units: 1 })).toEqual({ main: "AuraSound Pro · Sand", units: "1 item" });
    expect(itemsText({ first: { ...first, variantName: "" }, moreLines: 0, units: 1 }).main).toBe("AuraSound Pro");
  });
  it("says when to ship by: Today, Tomorrow or the day, at the hour; a dash once it's not to ship", () => {
    const row = (shipBy: Date, status: OrderRow["status"] = "PREPARING") => ({ status, shipBy: shipBy.toISOString() });
    expect(shipByText(row(at(2026, 11, 17, 18)), now)).toBe("Today, 6 PM");
    expect(shipByText(row(at(2026, 11, 18, 18)), now)).toBe("Tomorrow, 6 PM");
    expect(shipByText(row(at(2026, 11, 16, 18)), now)).toBe("Nov 16, 6 PM");
    expect(shipByText(row(at(2027, 1, 2, 18)), now)).toBe("Jan 2, 2027, 6 PM");
    expect(shipByText(row(at(2026, 11, 17, 18), "SHIPPED"), now)).toBe("—");
    expect(shipByText({ status: "PREPARING", shipBy: null }, now)).toBe("—");
    expect(hourText(at(2026, 11, 17, 18, 30).toISOString())).toBe("6:30 PM");
  });
});

describe("around the list", () => {
  const dueBy = at(2026, 11, 17, 18).toISOString();
  it("warns about orders due today and late ones, in Figma's words", () => {
    expect(alertTitle({ dueToday: 2, dueBy, late: 1 })).toBe("2 orders are due to ship today by 6:00 PM · 1 is late");
    expect(alertTitle({ dueToday: 1, dueBy, late: 0 })).toBe("1 order is due to ship today by 6:00 PM");
    expect(alertTitle({ dueToday: 0, dueBy, late: 3 })).toBe("3 orders are late");
    expect(alertTitle({ dueToday: 3, dueBy, late: 2 })).toBe("3 orders are due to ship today by 6:00 PM · 2 are late");
    expect(alertTitle({ dueToday: 0, dueBy, late: 0 })).toBeNull();
  });
  it("explains an empty list by the search first, then the tab", () => {
    expect(emptyText({ ...TO_SHIP, q: "aura" }).title).toBe("No orders match “aura”");
    expect(emptyText(TO_SHIP).title).toBe("Nothing to ship");
    expect(emptyText({ ...TO_SHIP, tab: "all" }).title).toBe("No orders yet");
  });
  it("takes the file's name from the API, and says when it holds only the newest 5,000", () => {
    const fallback = "vendora-orders.csv";
    expect(filenameFrom('attachment; filename="vendora-orders-2026-12-11.csv"', fallback)).toBe("vendora-orders-2026-12-11.csv");
    expect(filenameFrom("attachment; filename=vendora-orders-2026-12-11.csv", fallback)).toBe("vendora-orders-2026-12-11.csv");
    expect(filenameFrom('attachment; filename="../../evil.exe"', fallback)).toBe("vendora-orders.csv");
    expect(filenameFrom(null, fallback)).toBe("vendora-orders.csv");
    expect(exportedText("a.csv", 12, "orders")).toBe("Downloaded a.csv");
    expect(exportedText("a.csv", 5001, "orders")).toBe("Downloaded a.csv (the newest 5,000 orders)");
  });
});
