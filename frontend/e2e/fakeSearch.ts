import type { Page, Route } from "@playwright/test";
import { card } from "./catalogData";
import { fakeApi, json } from "./fakeApi";

// A small search engine for the Search page tests: 60 demo products in the real category tree, filtered, counted,
// sorted and paged like GET /api/v1/products (backend catalog.service.ts), and refusing what the real API refuses
// (catalog.schemas.ts), so a wrong query from the website fails the test instead of passing quietly.

type Node = { slug: string; name: string; children: Node[] };
const n = (slug: string, name: string, children: Node[] = []): Node => ({ slug, name, children });

/** The demo category tree (backend prisma/demo-data.ts). */
export const TREE: Node[] = [
  n("electronics", "Electronics", [n("headphones", "Headphones"), n("speakers", "Speakers"), n("wearables", "Wearables")]),
  n("fashion", "Fashion", [n("shoes", "Shoes"), n("accessories", "Accessories")]),
  n("bags-travel", "Bags & Travel"),
  n("home-kitchen", "Home & Kitchen", [n("lighting", "Lighting"), n("kitchen", "Kitchen")]),
  n("beauty", "Beauty", [n("skincare", "Skincare"), n("fragrance", "Fragrance")]),
  n("sports-fitness", "Sports & Fitness")
];

const STORES = {
  sound: ["SoundCraft Audio", "soundcraft-audio"],
  nova: ["Nova Wearables", "nova-wearables"],
  peak: ["Peak Outdoors", "peak-outdoors"],
  hearth: ["Hearth & Home", "hearth-home"],
  glow: ["Glow Lab", "glow-lab"],
  north: ["Northbound Goods", "northbound-goods"],
  sol: ["Sol & Co.", "sol-co"]
} as const satisfies Record<string, readonly [string, string]>;

// [title, store, leaf category, photo, price, compare-at, rating]
const BASES: [string, keyof typeof STORES, string, string, number, number | null, [number, number]][] = [
  ["AuraSound Pro Wireless Headphones", "sound", "headphones", "headphones", 7499, 9999, [4.7, 2341]],
  ["Trailmate Leather Backpack 20L", "north", "bags-travel", "backpack", 4499, null, [4.8, 876]],
  ["Brewline Ceramic Pour-Over Coffee Set", "hearth", "kitchen", "pour-over-set", 1899, null, [4.9, 2015]],
  ["Rose Veil Eau de Parfum 50ml", "glow", "fragrance", "perfume", 3199, null, [4.6, 1034]],
  ["Pulse Fit Smartwatch Series 5", "nova", "wearables", "smartwatch", 6499, 8999, [4.6, 1128]],
  ["Clay & Linen Ceramic Table Lamp", "hearth", "lighting", "table-lamp", 2699, 3599, [4.5, 412]],
  ["Flow Grip Yoga Mat + Cork Block Set", "peak", "sports-fitness", "yoga-mat", 2099, 2799, [4.8, 2288]],
  ["Riviera Polarized Tortoise Sunglasses", "sol", "accessories", "sunglasses", 2199, null, [4.6, 654]],
  ["Boom Mini Waterproof Portable Speaker", "sound", "speakers", "speaker", 2499, 2999, [4.7, 3377]],
  ["Glow Lab Vitamin C Brightening Serum", "glow", "skincare", "serum", 899, 1199, [4.7, 5210]],
  ["Stride Air Knit Running Shoes", "peak", "shoes", "sneakers", 3399, 4699, [4.8, 3902]],
  ["Hydra Steel Insulated Bottle 750ml", "peak", "sports-fitness", "water-bottle", 1099, null, [4.8, 6120]],
  ["AuraSound Studio Over-Ear Headphones", "sound", "headphones", "headphones-detail", 5299, null, [4.5, 980]],
  ["AuraSound Lite Everyday Headphones", "sound", "headphones", "headphones-lifestyle", 1499, null, [4.3, 310]]
];

export type FakeProduct = ReturnType<typeof card> & { category: string; created: number };

/** 60 products: the 14 above, then "· Set 2" … "· Set 5" copies a little dearer (the last few sold out / 4.0★). */
export const CATALOG: FakeProduct[] = Array.from({ length: 60 }, (_, i) => {
  const [title, store, category, photo, price, compareAt, rating] = BASES[i % BASES.length]!;
  const set = Math.floor(i / BASES.length);
  const extra = set * 150;
  const c = card(100 + i, set ? `${title} · Set ${set + 1}` : title, [...STORES[store]] as [string, string], photo, price + extra, compareAt === null ? null : compareAt + extra, i >= 56 ? [4.0, 12] : rating, {
    inStock: i !== 59
  });
  return { ...c, soldCount: 5000 - i * 37, category, created: i };
});

const ALL_SORTS = ["featured", "best_selling", "newest", "price_asc", "price_desc", "top_rated"];
const SLUG = /^[a-z0-9-]{1,80}$/;

function parents(): Map<string, string[]> {
  // slug → itself and every category under it
  const under = new Map<string, string[]>();
  const walk = (node: Node): string[] => {
    const all = [node.slug, ...node.children.flatMap(walk)];
    under.set(node.slug, all);
    return all;
  };
  TREE.forEach(walk);
  return under;
}
const UNDER = parents();

function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length]![b.length]!;
}

export type SearchCall = Record<string, string | string[]>;

type StoreCount = { slug: string; name: string; count: number };
/** Like the API: the 10 sellers with the most results, then any ticked seller not among them (its real name, count 0 ok). */
function storeFacet(counts: Map<string, StoreCount>, ticked: string[]) {
  const top = [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 10);
  const extra = Object.values(STORES)
    .filter(([, slug]) => ticked.includes(slug) && !top.some((s) => s.slug === slug))
    .map(([name, slug]) => ({ slug, name, count: counts.get(slug)?.count ?? 0 }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return [...top, ...extra];
}

/** Answers GET /api/v1/products from CATALOG. `calls` records every query the website sent. */
export function searchHandler(calls: SearchCall[] = [], catalog: FakeProduct[] = CATALOG) {
  return (route: Route) => {
    const url = new URL(route.request().url());
    const p = url.searchParams;
    const call: SearchCall = {};
    for (const key of new Set(p.keys())) call[key] = p.getAll(key).length > 1 ? p.getAll(key) : p.get(key)!;
    calls.push(call);

    const bad = (message: string) => json(route, 400, { error: { code: "VALIDATION_ERROR", message } });
    const allowed = new Set(["q", "category", "store", "minPrice", "maxPrice", "rating", "freeDelivery", "deal", "sort", "page", "pageSize"]);
    for (const key of p.keys()) if (!allowed.has(key)) return bad(`Unknown query ${key}`);
    const q = (p.get("q") ?? "").trim();
    const categories = p.getAll("category");
    const stores = p.getAll("store");
    const int = (key: string) => (p.has(key) ? Number(p.get(key)) : undefined);
    const [minPrice, maxPrice, rating, page = 1, pageSize = 24] = [int("minPrice"), int("maxPrice"), int("rating"), int("page"), int("pageSize")];
    const sort = p.get("sort") ?? "featured";
    if (q.length > 100) return bad("Use 100 characters or fewer");
    if (categories.length > 10 || stores.length > 20 || ![...categories, ...stores].every((s) => SLUG.test(s))) return bad("Unknown value");
    for (const v of [minPrice, maxPrice]) if (v !== undefined && !(Number.isInteger(v) && v >= 0)) return bad("Price must be centavos");
    if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) return bad("The minimum price can't be above the maximum");
    if (rating !== undefined && !(Number.isInteger(rating) && rating >= 1 && rating <= 4)) return bad("Rating 1 to 4");
    for (const key of ["freeDelivery", "deal"]) if (p.has(key) && !["true", "false"].includes(p.get(key)!)) return bad(`${key} is true or false`);
    if (!ALL_SORTS.includes(sort)) return bad("Unknown sort");
    if (!(Number.isInteger(page) && page >= 1 && page <= 50)) return bad("Only the first 50 pages are available");
    if (![12, 24, 48].includes(pageSize)) return bad("Use 12, 24 or 48");

    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const titleWords = (c: FakeProduct) => c.title.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    const exact = (c: FakeProduct) => words.every((w) => c.title.toLowerCase().includes(w));
    const similar = (c: FakeProduct) => words.every((w) => titleWords(c).some((t) => distance(w, t) <= 2));
    const inCategories = (c: FakeProduct) => !categories.length || categories.some((s) => (UNDER.get(s) ?? [s]).includes(c.category));
    const filters: Record<string, (c: FakeProduct) => boolean> = {
      text: exact,
      category: inCategories,
      store: (c) => !stores.length || stores.includes(c.store.slug),
      price: (c) => (minPrice === undefined || c.priceCentavos >= minPrice) && (maxPrice === undefined || c.priceCentavos <= maxPrice),
      rating: (c) => rating === undefined || c.ratingAvg >= rating,
      freeDelivery: (c) => p.get("freeDelivery") !== "true" || c.freeDelivery,
      deal: (c) => p.get("deal") !== "true" || c.compareAtCentavos !== null
    };
    const matching = (except?: string) => catalog.filter((c) => Object.entries(filters).every(([k, f]) => k === except || f(c)));
    // Like the API: exact words first, counted WITH the filters; similar spellings only if those
    // find nothing, and "similar" only when they do find something (else plain no results).
    let matchMode: "words" | "similar" = "words";
    if (words.length && !matching().length) {
      filters.text = similar;
      if (matching().length) matchMode = "similar";
      else filters.text = exact;
    }

    const results = matching();
    const order: Record<string, (a: FakeProduct, b: FakeProduct) => number> = {
      featured: () => 0,
      best_selling: (a, b) => b.soldCount - a.soldCount,
      newest: (a, b) => b.created - a.created,
      price_asc: (a, b) => a.priceCentavos - b.priceCentavos,
      price_desc: (a, b) => b.priceCentavos - a.priceCentavos,
      top_rated: (a, b) => b.ratingAvg - a.ratingAvg
    };
    const sorted = [...results].sort(order[sort]);

    const forCategories = matching("category");
    const facet = (node: Node): object | null => {
      const children = node.children.map(facet).filter(Boolean);
      const count = forCategories.filter((c) => UNDER.get(node.slug)!.includes(c.category)).length;
      return count ? { slug: node.slug, name: node.name, count, children } : null;
    };
    const forStores = matching("store");
    const storeCounts = new Map<string, { slug: string; name: string; count: number }>();
    for (const c of forStores) {
      const s = storeCounts.get(c.store.slug) ?? { slug: c.store.slug, name: c.store.name, count: 0 };
      s.count++;
      storeCounts.set(c.store.slug, s);
    }
    const prices = matching("price").map((c) => c.priceCentavos);

    // Only the card's own fields leave the fake, like the real API.
    const cardKeys = Object.keys(card(0, "x", ["x", "x"], "x", 1, null, [0, 0])) as (keyof FakeProduct)[];
    const items = sorted.slice((page - 1) * pageSize, page * pageSize).map((c) => Object.fromEntries(cardKeys.map((k) => [k, c[k]])));
    return json(route, 200, {
      query: q || null,
      matchMode,
      items,
      page,
      pageSize,
      totalItems: results.length,
      totalPages: Math.min(Math.ceil(results.length / pageSize), 50),
      sellerCount: new Set(results.map((c) => c.store.slug)).size,
      facets: {
        categories: TREE.map(facet).filter(Boolean),
        stores: { items: storeFacet(storeCounts, stores), total: storeCounts.size },
        price: { minCentavos: prices.length ? Math.min(...prices) : null, maxCentavos: prices.length ? Math.max(...prices) : null }
      }
    });
  };
}

/** The fake API with search and the full category tree (the header's category menu uses it too). */
export async function fakeSearch(page: Page, { calls = [] as SearchCall[], signedInAs = null as "CUSTOMER" | null, extra = {} as Record<string, (route: Route) => unknown> } = {}) {
  const categories = TREE.map((t, i) => ({ id: `0193b2c4-0000-7000-8000-0000000001${String(i).padStart(2, "0")}`, slug: t.slug, name: t.name, productCount: 10, children: t.children.map((c, j) => ({ id: `0193b2c4-0000-7000-8000-0000000002${i}${j}`, slug: c.slug, name: c.name, productCount: 5, children: [] })) }));
  return fakeApi(page, {
    signedInAs,
    extra: {
      "GET /api/v1/products": searchHandler(calls),
      "GET /api/v1/categories": (r) => json(r, 200, { categories }),
      ...extra
    }
  });
}
