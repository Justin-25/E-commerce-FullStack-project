import { useSyncExternalStore } from "react";

/**
 * A guest's cart lives in this browser (decided in M5): a list of options and quantities, newest first. The API shows
 * it with today's prices and stock (GET /cart/preview) and, at sign-in, adds it to the account cart (POST /cart/merge).
 * Nothing here is trusted: the API checks every id and quantity again.
 */
export type GuestLine = { variantId: string; quantity: number };

const KEY = "vendora.cart";
const CHANGED = "vendora:cart";
/** The API's limits (backend cart.service.ts): 99 of one item, 50 different items. */
export const CART_MAX_QUANTITY = 99;
export const CART_MAX_LINES = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let cachedRaw: string | null | undefined;
let cachedLines: GuestLine[] = [];

/** The saved lines; anything unreadable or out of range is dropped (an old or edited value can't break the page). */
export function readGuestCart(): GuestLine[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    // Storage blocked (some private modes): an empty cart.
  }
  if (raw === cachedRaw) return cachedLines;
  cachedRaw = raw;
  cachedLines = parse(raw);
  return cachedLines;
}

function parse(raw: string | null): GuestLine[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    const seen = new Set<string>();
    const lines: GuestLine[] = [];
    for (const item of value) {
      if (!item || typeof item !== "object") continue;
      const { variantId, quantity } = item as Record<string, unknown>;
      if (typeof variantId !== "string" || !UUID.test(variantId) || seen.has(variantId)) continue;
      if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1) continue;
      seen.add(variantId);
      lines.push({ variantId, quantity: Math.min(quantity, CART_MAX_QUANTITY) });
    }
    return lines.slice(0, CART_MAX_LINES);
  } catch {
    return [];
  }
}

export function writeGuestCart(lines: GuestLine[]): void {
  try {
    if (lines.length) localStorage.setItem(KEY, JSON.stringify(lines));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage full or blocked: the change just isn't kept.
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** The lines after adding: an option already there gets more; a new one goes first (newest first, like the API). */
export function withAdded(lines: GuestLine[], variantId: string, quantity: number): GuestLine[] {
  const existing = lines.find((l) => l.variantId === variantId);
  if (existing) return lines.map((l) => (l.variantId === variantId ? { ...l, quantity: l.quantity + quantity } : l));
  return [{ variantId, quantity }, ...lines];
}

/** "id:2,id:1": how /cart/preview and /cart/recommendations take a guest's cart. */
export const toItemsParam = (lines: GuestLine[]) => lines.map((l) => `${l.variantId}:${l.quantity}`).join(",");

function subscribe(onChange: () => void) {
  // This tab's changes, and other tabs' (the storage event only fires in the other tabs).
  const onStorage = (e: StorageEvent) => e.key === KEY && onChange();
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** The guest cart, kept up to date (also when another tab changes it). */
export function useGuestCart(): GuestLine[] {
  return useSyncExternalStore(subscribe, readGuestCart, () => []);
}
