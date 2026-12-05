import type { components } from "@/api/schema";
import type { ModalTone } from "@/components/ui/Modal";
import { ApiError } from "@/api/client";
import { peso } from "@/lib/money";

// The Product page's logic without React, so it can be unit-tested: which option shows, the price and stock lines,
// delivery rows, the Report form's reasons and what each answer from the server means.

export type Product = components["schemas"]["ProductDetail"];
export type Variant = Product["variants"][number];
export type Review = components["schemas"]["Review"];
export type ReviewList = components["schemas"]["ReviewList"];
export type ReviewSort = "newest" | "highest" | "lowest";
export type OrderCard = components["schemas"]["OrderCard"];

/**
 * Figma's line next to the rating, word for word on every product. The user kept it on purpose (2026-12-05): it's there
 * to catch the eye, and the API only knows each product's all-time total, not the past month.
 */
export const SOLD_LINE = "10K+ bought in past month";

export const REVIEW_SORTS: { value: ReviewSort; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "highest", label: "Highest rated" },
  { value: "lowest", label: "Lowest rated" }
];

/** A product address must hold a product id (a UUID); anything else is "not found" without asking the server. */
export const isProductId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

/** The option the page shows: the one in ?variant= if it's this product's, else the first in stock, else the first. */
export function pickVariant(variants: Variant[], wanted: string | null): Variant {
  return variants.find((v) => v.id === wanted) ?? variants.find((v) => v.stock.status !== "out_of_stock") ?? variants[0]!;
}

/** "In stock", "Only 3 left" or "Sold out", with the color it's shown in. Exact stock is never shown otherwise. */
export function stockLine(variant: Variant): { text: string; tone: "success" | "warning" | "muted" } {
  if (variant.stock.status === "out_of_stock") return { text: "Sold out", tone: "muted" };
  if (variant.stock.status === "low_stock" && variant.stock.left) return { text: `Only ${variant.stock.left} left`, tone: "warning" };
  return { text: "In stock", tone: "success" };
}

/** "08:42:19", or "2d 04:10:00" when more than a day is left (Figma: "Deal ends in 08:42:19"). */
export function clockText(seconds: number): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const d = Math.floor(seconds / 86_400);
  const time = `${pad(Math.floor((seconds % 86_400) / 3600))}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`;
  return d > 0 ? `${d}d ${time}` : time;
}

/** "2–5 days", "1 day", "3 days". */
export function daysText(range: { min?: number; max?: number } | undefined): string {
  const max = range?.max ?? range?.min ?? 0;
  const min = range?.min ?? max;
  const span = min > 0 && min < max ? `${min}–${max}` : String(max);
  return `${span} ${max === 1 ? "day" : "days"}`;
}

export type DeliveryRow = { icon: "truck" | "zap" | "rotate-ccw" | "shield-check"; title: string; detail: string; phoneTitle?: string; phoneDetail?: boolean };

/**
 * The delivery box (Figma: delivery, returns, buyer protection). Delivery dates and "Order within…" aren't promised (no
 * API for them), so delivery says how many days. Free delivery follows the chosen option's price.
 */
export function deliveryRows(product: Product, variant: Variant): DeliveryRow[] {
  const d = product.delivery;
  const threshold = d.freeThresholdCentavos ?? 0;
  const free = variant.priceCentavos >= threshold;
  const rows: DeliveryRow[] = [
    free
      ? { icon: "truck", title: "Free delivery", detail: `Arrives in ${daysText(d.standardDays)}` }
      : { icon: "truck", title: `Delivery ${peso(d.standardFeeCentavos ?? 0)}`, detail: `Free on orders over ${peso(threshold)} · arrives in ${daysText(d.standardDays)}` }
  ];
  if (d.expressAvailable) rows.push({ icon: "zap", title: `Express delivery ${peso(d.expressFeeCentavos ?? 0)}`, detail: `Arrives in ${daysText(d.expressDays)}` });
  rows.push(
    { icon: "rotate-ccw", title: `Free ${product.returns.days ?? 30}-day returns`, detail: "Return for any reason, no questions asked", phoneDetail: false },
    { icon: "shield-check", title: "Vendora buyer protection", phoneTitle: "Buyer protection on every order", detail: "Get the item as described or your money back", phoneDetail: false }
  );
  return rows;
}

/** "About this item": one line per point the seller wrote (bullets they typed themselves are dropped). */
export function descriptionLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-•*✓]\s*)+/, "").trim())
    .filter(Boolean);
}

/** "★ 4.9 · 98% positive · Ships from Manila" under the seller's name (parts the API doesn't have are left out). */
export function sellerLine(store: Product["store"]): string {
  return [
    store.ratingCount ? `★ ${(store.ratingAvg ?? 0).toFixed(1)}` : null,
    store.positivePercent !== null && store.positivePercent !== undefined ? `${store.positivePercent}% positive` : null,
    store.shipsFrom ? `Ships from ${store.shipsFrom}` : null
  ]
    .filter(Boolean)
    .join(" · ");
}

const shortDate = (iso: string, now: Date) => {
  const date = new Date(iso);
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) }).format(date);
};

/** An order in the Report form's list: "VD-21288 · Nov 12". */
export const orderLabel = (order: OrderCard, now = new Date()) => `${order.number} · ${shortDate(order.placedAt ?? order.createdAt, now)}`;

/** The orders searched by this product's title (the API's search box takes up to 100 characters). */
export const orderSearch = (title: string) => title.slice(0, 100);

export type ReportReason = "COUNTERFEIT" | "MISLEADING" | "PROHIBITED" | "MISSING_PERMIT" | "OFFENSIVE" | "OTHER";

/** Figma "Report Listing Modal": the reasons, in its order and words. */
export const REPORT_REASONS: { value: ReportReason; title: string; description?: string }[] = [
  { value: "COUNTERFEIT", title: "Counterfeit or fake", description: "A copy of a brand, or not genuine" },
  { value: "MISLEADING", title: "Photos or description don't match", description: "What arrives isn't what's shown" },
  { value: "PROHIBITED", title: "Prohibited item", description: "Something that can't be sold on Vendora" },
  { value: "MISSING_PERMIT", title: "Missing permit", description: "e.g. no FDA registration number" },
  { value: "OFFENSIVE", title: "Offensive" },
  { value: "OTHER", title: "Something else" }
];

export type ReportOutcome =
  | { kind: "result"; tone: ModalTone; title: string; description: string }
  | { kind: "fields"; fields: Partial<Record<"reason" | "message" | "orderId", string>> }
  | { kind: "alert"; message: string };

export const REPORT_SENT: ReportOutcome = {
  kind: "result",
  tone: "success",
  title: "Thanks for your report",
  description: "Vendora's team will review this listing. The seller isn't told who reported it."
};

/**
 * What a failed report means for the shopper. Refusals that won't change by trying again end the form with a message in
 * the same Modal; field problems show next to their fields; anything else (no connection, a server error) keeps the
 * form open with a message above it, so nothing typed is lost.
 */
export function reportOutcome(err: unknown): ReportOutcome {
  if (!(err instanceof ApiError)) return { kind: "alert", message: "Something went wrong. Please try again." };
  const reason = err.details.reason;
  if (err.status === 409 && reason === "already_reported")
    return { kind: "result", tone: "default", title: "You've already reported this listing", description: "Vendora's team is looking into it. Thanks for letting us know." };
  if (err.status === 409 && reason === "own_listing") return { kind: "result", tone: "default", title: "This is your own listing", description: "You can't report a listing from your own store." };
  if (err.status === 429)
    return { kind: "result", tone: "danger", title: "Too many reports today", description: reason === "too_many_reports" ? err.message : "Please wait a moment and try again." };
  if (err.status === 404) return { kind: "result", tone: "default", title: "This listing isn't available anymore", description: "It may have been removed while you were writing your report." };
  if (err.status === 400 && err.fields.length > 0) {
    const fields: Partial<Record<"reason" | "message" | "orderId", string>> = {};
    for (const f of err.fields) if (f.path === "reason" || f.path === "message" || f.path === "orderId") fields[f.path] = f.message;
    if (Object.keys(fields).length > 0) return { kind: "fields", fields };
  }
  return { kind: "alert", message: err.message };
}
