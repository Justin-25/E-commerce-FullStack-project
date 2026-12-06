import type { Page, Route } from "@playwright/test";
import { card, DEALS_END } from "./catalogData";
import { fakeApi, json } from "./fakeApi";

// The Wishlist page's data for the end-to-end tests, shaped like the API's answers (openapi.yaml Wishlist,
// WishlistChange, EmailPreferences): Figma's six saved products (two cheaper than when saved), newest saved first,
// and one that's no longer sold.

const NOVA: [string, string] = ["Nova Wearables", "nova-wearables"];
const HEARTH: [string, string] = ["Hearth & Home", "hearth-home"];
const GLOW: [string, string] = ["Glow Lab", "glow-lab"];
const SOL: [string, string] = ["Sol & Co.", "sol-co"];
const NORTH: [string, string] = ["Northbound Goods", "northbound-goods"];
const PEAK: [string, string] = ["Peak Outdoors", "peak-outdoors"];

const A_DAY_LATER = new Date(Date.parse(DEALS_END) + 86_400_000).toISOString();

type Card = ReturnType<typeof card>;
export type SavedItem = ReturnType<typeof saved>;

/** A wishlist item for `c`, saved at `savedPrice` pesos (a price drop when today's price is lower). */
export function saved(c: Card, savedPrice = c.priceCentavos / 100, savedAt = "2026-12-01T00:00:00.000Z") {
  const was = savedPrice * 100;
  const now = c.priceCentavos;
  return {
    productId: c.id,
    slug: c.slug,
    title: c.title,
    store: c.store,
    image: c.image,
    savedAt,
    savedPriceCentavos: was,
    available: true,
    card: c as Card | null,
    priceDrop: now < was ? { wasCentavos: was, nowCentavos: now, savingsCentavos: was - now, savingsPercent: Math.round(((was - now) / was) * 100) } : null
  };
}

/** A saved product that's no longer sold: no card, never a price drop. */
export function gone(c: Card): SavedItem {
  return { ...saved(c), available: false, card: null, priceDrop: null };
}

export const WATCH = card(901, "Pulse Fit Smartwatch Series 5 · 41mm Sage Band", NOVA, "smartwatch", 6499, 8999, [4.6, 1128], { saleEndsAt: DEALS_END });
export const LAMP = card(902, "Clay & Linen Ceramic Table Lamp", HEARTH, "table-lamp", 2699, 3599, [4.5, 412], { saleEndsAt: A_DAY_LATER });
export const PERFUME = card(903, "Rose Veil Eau de Parfum 50ml", GLOW, "perfume", 3199, null, [4.6, 1034]);
export const SUNGLASSES = card(904, "Riviera Polarized Tortoise Sunglasses", SOL, "sunglasses", 2199, null, [4.6, 654]);
export const BACKPACK = card(905, "Trailmate Full-Grain Leather Backpack 20L", NORTH, "backpack", 4499, null, [4.8, 876]);
/** On a deal, but saved at the deal price: its badge stays "-25%", not "Price drop". */
export const YOGA = card(906, "Flow Grip Yoga Mat + Cork Block Set", PEAK, "yoga-mat", 2099, 2799, [4.8, 2288], { saleEndsAt: DEALS_END });
export const POUR_OVER = card(907, "Brew Classic Pour-Over Coffee Set", HEARTH, "pour-over-set", 1899, null, [4.7, 320]);

/** Figma's list: the smartwatch (−₱2,500, its deal ends first) and the lamp (−₱900) are cheaper than when saved. */
export const ITEMS = (): SavedItem[] => [saved(WATCH, 8999), saved(LAMP, 3599), saved(PERFUME), saved(SUNGLASSES), saved(BACKPACK), saved(YOGA), gone(POUR_OVER)];

export type WishlistServer = {
  items: SavedItem[];
  priceDrops: boolean;
  /** PUT /wishlist/{id}: "full" → 409 (200 items). */
  saveAnswer: "ok" | "full";
  /** The connection is down: the list, the saved ids, saving and removing all fail. */
  down: boolean;
  /** PUT /notifications/preferences: "fail" → 500. */
  emailAnswer: "ok" | "fail";
  /** Removals and email changes wait for this before answering. */
  hold: Promise<void> | null;
  calls: string[];
  emailBodies: unknown[];
};

const FAILED = { error: { code: "INTERNAL", message: "Something went wrong. Please try again." } };

/**
 * The fake API for the Wishlist page, signed in, on top of fakeApi (Home and the header still work): the list (GET
 * /wishlist answers from `items`, so a removal or a change by the test shows on the next GET), the saved ids, saving
 * and removing, and the email setting. Change the returned server's fields during a test to change the answers.
 */
export async function fakeWishlist(page: Page, start: Partial<WishlistServer> = {}, extra: Record<string, (route: Route) => unknown> = {}) {
  const server: WishlistServer = { items: ITEMS(), priceDrops: true, saveAnswer: "ok", down: false, emailAnswer: "ok", hold: null, calls: [], emailBodies: [], ...start };
  const list = () => {
    const dropped = server.items.filter((i) => i.priceDrop);
    const ends = dropped.flatMap((i) => (i.card?.saleEndsAt ? [i.card.saleEndsAt] : [])).sort();
    return { items: server.items, count: server.items.length, priceDrops: { count: dropped.length, dealsEndAt: ends[0] ?? null } };
  };
  await fakeApi(page, {
    signedInAs: "CUSTOMER",
    extra: {
      "GET /api/v1/wishlist": (r) => {
        server.calls.push("GET list");
        return server.down ? r.abort("connectionrefused") : json(r, 200, list());
      },
      "GET /api/v1/notifications/preferences": (r) => json(r, 200, { priceDrops: server.priceDrops }),
      "PUT /api/v1/notifications/preferences": async (r) => {
        const body = r.request().postDataJSON() as { priceDrops: boolean };
        server.emailBodies.push(body);
        if (server.hold) await server.hold;
        if (server.emailAnswer === "fail") return json(r, 500, FAILED);
        server.priceDrops = body.priceDrops;
        return json(r, 200, { priceDrops: server.priceDrops });
      },
      ...extra
    }
  });
  // Saving and removing any product (also the ones on Home), on top of fakeApi's routes (the newest route answers first).
  await page.route("**/api/v1/wishlist/*", async (route) => {
    const req = route.request();
    const id = new URL(req.url()).pathname.split("/").pop()!;
    server.calls.push(`${req.method()} ${id}`);
    if (server.down) return route.abort("connectionrefused");
    if (id === "ids") return json(route, 200, { productIds: server.items.map((i) => i.productId) });
    if (req.method() === "DELETE") {
      if (server.hold) await server.hold;
      server.items = server.items.filter((i) => i.productId !== id);
      return json(route, 200, { productId: id, saved: false, count: server.items.length });
    }
    if (req.method() === "PUT") {
      if (server.saveAnswer === "full") return json(route, 409, { error: { code: "CONFLICT", message: "Your wishlist is full (200 items). Remove something to save this one." } });
      return json(route, 200, { productId: id, saved: true, savedPriceCentavos: 100_000, count: server.items.length + 1 });
    }
    return route.fallback();
  });
  return server;
}
