import type { Page, Route } from "@playwright/test";
import { BEST_SELLERS, DEALS, DEALS_END, NOW, card } from "./catalogData";
import { fakeApi, json } from "./fakeApi";

// The Product page's data for the end-to-end tests, shaped like the API's answers (openapi.yaml ProductDetail,
// ReviewList, OrderList), with Figma's AuraSound Pro and the photos the website really serves.

const id = (n: number) => `0193c0de-0000-7000-8000-${String(n).padStart(12, "0")}`;
const photo = (name: string, alt: string) => ({ url: `/images/products/${name}.webp`, alt });

const DELIVERY = {
  freeThresholdCentavos: 99_900,
  standardFeeCentavos: 4_900,
  expressFeeCentavos: 12_900,
  standardDays: { min: 2, max: 5 },
  expressDays: { min: 1, max: 2 }
};
const STORE = {
  id: id(900),
  slug: "soundcraft-audio",
  name: "SoundCraft Audio",
  logoUrl: null,
  ratingAvg: 4.9,
  ratingCount: 1_204,
  positivePercent: 98,
  followerCount: 12_400,
  shipsFrom: "Manila",
  verified: true,
  sellingSince: 2023
};

/** Figma's product: three options (a deal, low stock without a deal, sold out) and seven photos ("+4", "1 / 7"). */
export const PRODUCT = {
  id: DEALS[0]!.id,
  slug: "aurasound-pro",
  title: "AuraSound Pro Wireless Noise-Cancelling Headphones — 40h Battery, Adaptive ANC",
  description:
    "40-hour battery (32h with noise cancelling on); 10-minute charge gives 5 hours.\nAdaptive noise cancelling tunes itself to planes, trains and busy offices.\nMemory-foam ear cushions and a 254 g frame for all-day comfort.\nConnect two devices at once with Bluetooth 5.3 multipoint.",
  specs: [
    { label: "Brand", value: "SoundCraft" },
    { label: "Model", value: "AuraSound Pro (2026)" },
    { label: "Battery life", value: "40 h · 32 h with ANC" },
    { label: "Connectivity", value: "Bluetooth 5.3, multipoint, USB-C audio" },
    { label: "Weight", value: "254 g" },
    { label: "Warranty", value: "2 years, seller-backed" }
  ],
  category: { slug: "headphones", name: "Headphones" },
  breadcrumbs: [
    { slug: "electronics", name: "Electronics" },
    { slug: "headphones", name: "Headphones" }
  ],
  store: STORE,
  images: [
    photo("headphones", "AuraSound Pro headphones, front"),
    photo("headphones-detail", "AuraSound Pro ear cup"),
    photo("headphones-lifestyle", "Wearing AuraSound Pro on a flight"),
    photo("headphones", "AuraSound Pro, side"),
    photo("headphones-detail", "AuraSound Pro controls"),
    photo("headphones-lifestyle", "AuraSound Pro on a train"),
    photo("headphones", "AuraSound Pro in its case")
  ],
  variantLabel: "Color",
  variants: [
    { id: id(101), sku: "SC-AURA-PRO-BLK", name: "Midnight Black", priceCentavos: 749_900, compareAtCentavos: 999_900, saleEndsAt: DEALS_END, savingsCentavos: 250_000, savingsPercent: 25, stock: { status: "in_stock" } },
    { id: id(102), sku: "SC-AURA-PRO-SND", name: "Sand", priceCentavos: 799_900, compareAtCentavos: null, saleEndsAt: null, savingsCentavos: 0, savingsPercent: 0, stock: { status: "low_stock", left: 3 } },
    { id: id(103), sku: "SC-AURA-PRO-SLV", name: "Silver", priceCentavos: 749_900, compareAtCentavos: null, saleEndsAt: null, savingsCentavos: 0, savingsPercent: 0, stock: { status: "out_of_stock" } }
  ],
  price: { fromCentavos: 749_900, toCentavos: 799_900, compareAtCentavos: 999_900, savingsPercent: 25, dealEndsAt: DEALS_END },
  rating: { avg: 4.6, count: 23 },
  soldCount: 318,
  inStock: true,
  delivery: { ...DELIVERY, qualifiesForFreeDelivery: true, expressAvailable: false },
  returns: { days: 30 }
};

/** A plain listing: one option under ₱999 (so delivery costs ₱49), Express offered, one photo, no reviews yet. */
export const SIMPLE = {
  ...PRODUCT,
  id: id(200),
  slug: "pocket-pal",
  title: "Pocket Pal Mini Clip Speaker",
  description: "Clip it to your bag: a tiny speaker with a loud voice and a 10-hour battery.",
  specs: [],
  category: { slug: "speakers", name: "Speakers" },
  breadcrumbs: [
    { slug: "electronics", name: "Electronics" },
    { slug: "speakers", name: "Speakers" }
  ],
  images: [photo("speaker", "Pocket Pal speaker")],
  variantLabel: "Color",
  variants: [{ id: id(201), sku: "SC-POCKET-BLK", name: "Black", priceCentavos: 79_900, compareAtCentavos: null, saleEndsAt: null, savingsCentavos: 0, savingsPercent: 0, stock: { status: "in_stock" } }],
  price: { fromCentavos: 79_900, toCentavos: 79_900, compareAtCentavos: null, savingsPercent: 0, dealEndsAt: null },
  rating: { avg: 0, count: 0 },
  delivery: { ...DELIVERY, qualifiesForFreeDelivery: false, expressAvailable: true }
};

export const MISSING_ID = id(404);

const NAMES = ["Maria L.", "Daniel R.", "Ana P.", "Jose M.", "Bea C.", "Carlo D.", "Liza G.", "Paolo V."];
const TITLES: Record<number, string> = { 5: "Perfect for 14-hour flights", 4: "Great sound, solid build", 3: "Good, but the case is bulky", 1: "Stopped charging after a week" };
const STARS = [...Array(18).fill(5), 4, 4, 4, 3, 1] as number[];

/** 23 reviews (18×5★, 3×4★, 1×3★, no 2★, 1×1★), one a day back from NOW, the newest first. */
export const REVIEWS = STARS.map((rating, i) => ({
  id: id(500 + i),
  rating,
  title: i === 0 ? "Perfect for 14-hour flights" : `${TITLES[rating]} (${i + 1})`,
  body: i === 0 ? "Wore these Manila → Toronto and forgot they were on. ANC blocks the engine hum completely and the battery still had 40% left when we landed." : `Review number ${i + 1}.`,
  author: NAMES[i % NAMES.length]!,
  variantName: i % 3 === 1 ? "Sand" : "Midnight Black",
  verifiedPurchase: true,
  createdAt: new Date(NOW.getTime() - i * 86_400_000).toISOString()
}));

function summaryOf(list: typeof REVIEWS) {
  const total = list.length;
  const avg = total ? Math.round((list.reduce((s, r) => s + r.rating, 0) / total) * 100) / 100 : 0;
  return {
    avg,
    count: total,
    stars: [5, 4, 3, 2, 1].map((stars) => {
      const n = list.filter((r) => r.rating === stars).length;
      return { stars, count: n, percent: total ? Math.round((n / total) * 100) : 0 };
    })
  };
}

export type ReviewCall = { rating?: string; sort?: string; page?: string };

/** GET /products/{id}/reviews like the API: validates the query, filters by stars, sorts, 10 a page (summary of all). */
export function reviewsHandler(list: typeof REVIEWS, calls: ReviewCall[] = []) {
  return (route: Route) => {
    const p = new URL(route.request().url()).searchParams;
    calls.push(Object.fromEntries(p.entries()));
    const bad = (message: string) => json(route, 400, { error: { code: "VALIDATION_ERROR", message } });
    for (const key of p.keys()) if (!["rating", "sort", "page"].includes(key)) return bad(`Unknown query ${key}`);
    const rating = p.has("rating") ? Number(p.get("rating")) : null;
    const sort = p.get("sort") ?? "newest";
    const page = Number(p.get("page") ?? 1);
    if (rating !== null && !(Number.isInteger(rating) && rating >= 1 && rating <= 5)) return bad("Rating 1 to 5");
    if (!["newest", "highest", "lowest"].includes(sort)) return bad("Unknown sort");
    if (!(Number.isInteger(page) && page >= 1 && page <= 50)) return bad("Page 1 to 50");
    const matching = list.filter((r) => rating === null || r.rating === rating);
    const byDate = (a: (typeof REVIEWS)[number], b: (typeof REVIEWS)[number]) => b.createdAt.localeCompare(a.createdAt);
    const sorted = [...matching].sort((a, b) => (sort === "highest" ? b.rating - a.rating : sort === "lowest" ? a.rating - b.rating : 0) || byDate(a, b));
    return json(route, 200, {
      summary: summaryOf(list),
      items: sorted.slice((page - 1) * 10, page * 10),
      page,
      pageSize: 10,
      totalItems: matching.length,
      totalPages: Math.min(50, Math.ceil(matching.length / 10))
    });
  };
}

/** The shopper's orders matching the product's title: one placed (Nov 12) and one still waiting for payment. */
export const ORDERS = [
  { id: id(701), number: "VD-21288", status: "COMPLETED", createdAt: "2026-11-12T03:58:00.000Z", placedAt: "2026-11-12T04:00:00.000Z", cancelledAt: null, paymentMethod: "GCASH", totalCentavos: 749_900, itemCount: 1, packages: [] },
  { id: id(702), number: "VD-21311", status: "PENDING_PAYMENT", createdAt: "2026-12-04T03:58:00.000Z", placedAt: null, cancelledAt: null, paymentMethod: "CARD", totalCentavos: 749_900, itemCount: 1, packages: [] }
];

/** First: SIMPLE's card, so a test can open another product from "Customers also bought". */
export const RELATED = [card(200, SIMPLE.title, ["SoundCraft Audio", "soundcraft-audio"], "speaker", 799, null, [0, 0]), ...DEALS.slice(1), ...BEST_SELLERS.slice(0, 3)];

/**
 * Fakes the API for the Product page on top of fakeApi: PRODUCT and SIMPLE (with their reviews and related products),
 * MISSING_ID is a 404. `calls` records each request's method and path; `reviewCalls` the review queries.
 */
export async function fakeProduct(
  page: Page,
  { signedInAs = null as "CUSTOMER" | null, calls = [] as string[], reviewCalls = [] as ReviewCall[], extra = {} as Record<string, (route: Route) => unknown> } = {}
) {
  return fakeApi(page, {
    signedInAs,
    extra: {
      [`GET /api/v1/products/${PRODUCT.id}`]: (r) => {
        calls.push("GET product");
        return json(r, 200, { product: PRODUCT });
      },
      [`GET /api/v1/products/${PRODUCT.id}/reviews`]: reviewsHandler(REVIEWS, reviewCalls),
      [`GET /api/v1/products/${PRODUCT.id}/related`]: (r) => json(r, 200, { products: RELATED }),
      [`GET /api/v1/products/${SIMPLE.id}`]: (r) => json(r, 200, { product: SIMPLE }),
      [`GET /api/v1/products/${SIMPLE.id}/reviews`]: reviewsHandler([]),
      [`GET /api/v1/products/${SIMPLE.id}/related`]: (r) => json(r, 200, { products: [] }),
      [`GET /api/v1/products/${MISSING_ID}`]: (r) => json(r, 404, { error: { code: "NOT_FOUND", message: "This product isn't available." } }),
      "GET /api/v1/orders": (r) => {
        const q = new URL(r.request().url()).searchParams.get("q") ?? "";
        calls.push(`GET orders q=${q}`);
        const mine = PRODUCT.title.toLowerCase().includes(q.toLowerCase()) && q.length > 0 ? ORDERS : [];
        return json(r, 200, { items: mine, counts: { all: 2, toShip: 0, onTheWay: 0, delivered: 1 }, page: 1, pageSize: 10, totalItems: mine.length, totalPages: 1 });
      },
      ...extra
    }
  });
}
