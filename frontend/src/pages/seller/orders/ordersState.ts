import type { components } from "@/api/schema";
import type { BadgeVariant } from "@/components/ui/Badge";
import { formatDay, formatTime } from "@/lib/time";

export type SellerOrderList = components["schemas"]["SellerOrderList"];
export type OrderRow = SellerOrderList["items"][number];

// --- the list's tab, search and page live in the address: /seller/orders?tab=shipped&q=aura&page=2 ---

/** Figma's tabs, in its order. "To ship" comes first and is where the list opens: it's the work waiting. */
export const ORDER_TABS = ["to_ship", "shipped", "delivered", "all"] as const;
export type OrdersTab = (typeof ORDER_TABS)[number];
export type OrdersView = { tab: OrdersTab; q: string; page: number };
export const TO_SHIP: OrdersView = { tab: "to_ship", q: "", page: 1 };

export const TAB_LABEL: Record<OrdersTab, string> = { to_ship: "To ship", shipped: "Shipped", delivered: "Delivered", all: "All" };
const TAB_COUNT: Record<Exclude<OrdersTab, "all">, keyof SellerOrderList["counts"]> = { to_ship: "toShip", shipped: "shipped", delivered: "delivered" };
/** The API's limits (GET /seller/orders): 50 pages, 100 characters. */
const MAX_PAGE = 50;
const MAX_Q = 100;
const count = new Intl.NumberFormat("en-US");

export function parseOrdersView(params: URLSearchParams): OrdersView {
  const tab = params.get("tab") ?? "";
  const page = Number(params.get("page"));
  return {
    tab: (ORDER_TABS as readonly string[]).includes(tab) ? (tab as OrdersTab) : "to_ship",
    q: (params.get("q") ?? "").trim().slice(0, MAX_Q),
    page: Number.isInteger(page) && page >= 1 ? Math.min(page, MAX_PAGE) : 1
  };
}

/** The defaults are left out: "/seller/orders", "/seller/orders?tab=shipped&q=aura&page=2". */
export function ordersHref(view: OrdersView): string {
  const params = new URLSearchParams();
  if (view.tab !== "to_ship") params.set("tab", view.tab);
  if (view.q) params.set("q", view.q);
  if (view.page > 1) params.set("page", String(view.page));
  const query = params.toString();
  return query ? `/seller/orders?${query}` : "/seller/orders";
}

/** Figma: "To ship (12)", "Shipped (31)", "Delivered (204)", "All" (no count: it's the sum of the others and more). */
export const tabCount = (tab: OrdersTab, counts: SellerOrderList["counts"] | undefined) => (counts && tab !== "all" ? ` (${count.format(counts[TAB_COUNT[tab]])})` : undefined);

// --- a row ---

/** Figma's status badges: To ship grey, Late red, Shipped and Delivered green, Cancelled grey; returns amber/grey. */
export function statusBadge(row: Pick<OrderRow, "status" | "late">): { label: string; variant: BadgeVariant } {
  if (row.status === "PREPARING") return row.late ? { label: "Late", variant: "deal" } : { label: "To ship", variant: "neutral" };
  if (row.status === "SHIPPED") return { label: "Shipped", variant: "success" };
  if (row.status === "DELIVERED") return { label: "Delivered", variant: "success" };
  if (row.status === "RETURN_REQUESTED") return { label: "Return requested", variant: "warning" };
  if (row.status === "RETURNED") return { label: "Returned", variant: "neutral" };
  return { label: "Cancelled", variant: "neutral" };
}

/** Figma's Items column: "AuraSound Pro + 1 more", "Boom Mini Speaker × 2", "AuraSound Pro · Sand", then "2 items". */
export function itemsText(items: OrderRow["items"]): { main: string; units: string } {
  const { first, moreLines, units } = items;
  const main =
    moreLines > 0 ? `${first.title} + ${moreLines} more` : first.quantity > 1 ? `${first.title} × ${first.quantity}` : first.variantName ? `${first.title} · ${first.variantName}` : first.title;
  return { main, units: `${count.format(units)} ${units === 1 ? "item" : "items"}` };
}

/** "6 PM", "6:30 PM": the API's ship-by times are on the hour, so Figma drops the minutes. */
export const hourText = (iso: string) => formatTime(iso).replace(":00 ", " ");

/** The Ship by column while it's still to ship: "Today, 6 PM", "Tomorrow, 6 PM", "Nov 16, 6 PM"; otherwise "—". */
export function shipByText(row: Pick<OrderRow, "status" | "shipBy">, now = new Date()): string {
  if (row.status !== "PREPARING" || !row.shipBy) return "—";
  const at = new Date(row.shipBy);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const day = at.toDateString() === now.toDateString() ? "Today" : at.toDateString() === tomorrow.toDateString() ? "Tomorrow" : formatDay(row.shipBy, now);
  return `${day}, ${hourText(row.shipBy)}`;
}

/** "Ship" (the order page opens at its form) while it's still to ship; "Details" for the rest. */
export const canShip = (row: Pick<OrderRow, "status">) => row.status === "PREPARING";

// --- around the list ---

const orders = (n: number) => `${count.format(n)} ${n === 1 ? "order" : "orders"}`;
const isAre = (n: number) => (n === 1 ? "is" : "are");

/**
 * Figma's warning: "2 orders are due to ship today by 6:00 PM · 1 is late"; "1 order is late" on its own; nothing when
 * nothing is waiting. The counts are for the whole store (whatever the tab or search).
 */
export function alertTitle(alerts: SellerOrderList["alerts"]): string | null {
  const { dueToday, late } = alerts;
  const due = dueToday > 0 ? `${orders(dueToday)} ${isAre(dueToday)} due to ship today by ${formatTime(alerts.dueBy)}` : "";
  if (!due && late === 0) return null;
  if (!due) return `${orders(late)} ${isAre(late)} late`;
  return late > 0 ? `${due} · ${count.format(late)} ${isAre(late)} late` : due;
}
export const ALERT_TEXT = "Orders not shipped 3 days after their ship-by date are cancelled automatically, and the buyer is refunded.";

/** What an empty list says: about the search, the tab, or no orders at all. */
export function emptyText(view: OrdersView): { title: string; message: string } {
  if (view.q) return { title: `No orders match “${view.q}”`, message: "Try an order number like VD-21458, or a word from a product's name." };
  if (view.tab === "to_ship") return { title: "Nothing to ship", message: "New orders show here once they're paid, or placed with cash on delivery." };
  if (view.tab === "shipped") return { title: "Nothing on the way", message: "Orders you've shipped show here until the buyer receives them." };
  if (view.tab === "delivered") return { title: "No delivered orders yet", message: "Orders show here once the buyer receives them." };
  return { title: "No orders yet", message: "When shoppers buy from your store, their orders show here." };
}

/** The API's limit for one file (GET /seller/orders/export, POST /admin/users/export): the newest 5,000. */
export const EXPORT_LIMIT = 5000;

/** Read out once the file is saved: its name, and that it's cut short when there are more orders than one file holds. */
export function exportedText(filename: string, totalItems: number | undefined, what: "orders" | "accounts"): string {
  return totalItems !== undefined && totalItems > EXPORT_LIMIT ? `Downloaded ${filename} (the newest ${count.format(EXPORT_LIMIT)} ${what})` : `Downloaded ${filename}`;
}

/** The file's name from the API's Content-Disposition ("attachment; filename=\"vendora-orders-2026-12-11.csv\""). */
export function filenameFrom(disposition: string | null, fallback: string): string {
  const name = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition ?? "")?.[1];
  return name && /^[\w.-]+\.csv$/.test(name) ? name : fallback;
}
