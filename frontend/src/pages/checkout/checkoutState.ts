import { ApiError } from "@/api/client";
import type { components } from "@/api/schema";
import { peso } from "@/lib/money";
import { barangayText } from "@/pages/account/addresses/addressUtils";
import { daysText } from "@/pages/product/productState";
import { METHODS, type CheckoutSummary, type DeliveryOption, type Order, type PaymentMethod } from "./checkoutApi";

type Address = components["schemas"]["Address"];

/** The pay button: "Pay ₱13,144 with GCash" (desktop), "Pay with GCash" (the phone bar), "Place order" for cash on delivery. */
export function payLabel(method: PaymentMethod | null, totalCentavos: number, desktop: boolean): string {
  if (!method || method === "COD") return "Place order";
  return desktop ? `Pay ${peso(totalCentavos)} with ${METHODS[method].short}` : `Pay with ${METHODS[method].short}`;
}

/** The method used: the one picked while the API still offers it, else the first one it offers. */
export function chosenMethod(picked: PaymentMethod | null, offered: CheckoutSummary["paymentMethods"]): PaymentMethod | null {
  const available = offered.filter((m) => m.available).map((m) => m.method);
  return picked && available.includes(picked) ? picked : (available[0] ?? null);
}

/** "Arrives in 2–5 days" (the Product page's words: dates are promised once an order is paid). */
export const arrivesText = (days: { min?: number; max?: number } | undefined) => `Arrives in ${daysText(days)}`;
/** "Standard · Arrives in 2–5 days" */
export const deliveryText = (option: DeliveryOption, days: { min?: number; max?: number } | undefined) => `${option === "EXPRESS" ? "Express" : "Standard"} · ${arrivesText(days)}`;

export const feeText = (centavos: number) => (centavos === 0 ? "Free" : peso(centavos));

/** "Each seller ships separately, so you'll get 3 packages." */
export const packagesNote = (count: number) => (count === 1 ? "Everything ships in one package." : `Each seller ships separately, so you'll get ${count} packages.`);

/** One line for an address card: "Unit 12B, 1501 Roxas Blvd, Brgy. 669, Ermita, Manila, Metro Manila 1000". */
export const addressLine = (a: Pick<Address, "street" | "barangay" | "city" | "province" | "postalCode">) =>
  `${a.street}, ${barangayText(a.barangay)}, ${a.city}, ${a.province ?? "Metro Manila"} ${a.postalCode}`;

/** What a refused "Place order" means for the page: its message (shown by the button) and what to fix or ask again. */
export type PlaceProblem = {
  message: string;
  /** Ask for the checkout again (totals, methods, blockers may have changed). */
  refresh: boolean;
  /** The cart needs fixing (an item ran out): offer "Back to cart". */
  toCart?: boolean;
  /** The address is gone (removed in another tab): go back to the default one. */
  addressGone?: boolean;
  /** Express isn't possible for this store any more: switch it to Standard. */
  standardFor?: string;
};

export function placeProblem(err: unknown): PlaceProblem {
  if (!(err instanceof ApiError)) return { message: "Something went wrong. Please try again.", refresh: true };
  const reason = err.details.reason;
  if (err.status === 404) return { message: "That address was removed. We've picked your default address: check it, then place your order.", refresh: true, addressGone: true };
  if (reason === "express_unavailable" && typeof err.details.store === "string") return { message: err.message, refresh: true, standardFor: err.details.store };
  if (reason === "out_of_stock") return { message: err.message, refresh: true, toCart: true };
  if (reason === "total_changed") return { message: "Prices or delivery changed since you looked. Check the new total, then place your order.", refresh: true };
  // cart_empty, cart_issues (the page then shows why), the cash-on-delivery limits, still being set up, 503, offline.
  return { message: err.message, refresh: err.status === 409 };
}

/**
 * The payment page's view of an order: confirmed (paid, or cash on delivery), cancelled, failed (PayMongo sent the
 * shopper back with `cancelled=1`, or the attempt failed or expired), choose (the shopper asked for another method),
 * or waiting for the payment app.
 */
export type PaymentView = "confirmed" | "cancelled" | "failed" | "choose" | "waiting";
export function paymentView(order: Pick<Order, "status" | "payment">, { cameBackCancelled, choosing }: { cameBackCancelled: boolean; choosing: boolean }): PaymentView {
  if (order.status === "PLACED" || order.status === "COMPLETED") return "confirmed";
  if (order.status === "CANCELLED") return "cancelled";
  if (cameBackCancelled || order.payment.status === "FAILED" || order.payment.status === "EXPIRED") return "failed";
  return choosing ? "choose" : "waiting";
}

/** "3 packages on the way" */
export const onTheWay = (count: number) => `${count} ${count === 1 ? "package" : "packages"} on the way`;

/** The first name for "Thanks, Maria." */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;
