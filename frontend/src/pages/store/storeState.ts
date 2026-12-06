import type { components } from "@/api/schema";
import { REVIEW_SORTS, type ReviewSort } from "@/pages/product/productState";
import { EMPTY, MAX_PAGE, SORTS, type SearchState, type Sort } from "@/pages/search/searchState";

// The Store page keeps the open tab and its choices in the address (/stores/soundcraft-audio?tab=products&category=…),
// so Back, reloads and shared links show the same view. This file turns the address into choices and back, without
// React, so it can be unit-tested. The product grid is the normal search with store=<slug> (openapi.yaml getStore).

export type Store = components["schemas"]["StorePage"];
export type FollowState = components["schemas"]["FollowState"];

export const STORE_TABS = ["home", "products", "reviews", "about"] as const;
export type StoreTab = (typeof STORE_TABS)[number];

/** A store address must hold a slug the API accepts (openapi.yaml StoreSlug); anything else is "not found" at once. */
export const isStoreSlug = (slug: string) => /^[a-z0-9-]{1,80}$/.test(slug);

export type StoreView = {
  tab: StoreTab;
  /** The chip: one of the store's categories, or Deals, or neither (All). Shared by the Home and All products tabs. */
  category: string | null;
  deal: boolean;
  /** All products' sort, or the Reviews tab's: each tab reads its own kind from ?sort=. */
  sort: Sort;
  reviewSort: ReviewSort;
  /** Reviews tab: only this many stars (a bar pressed). */
  rating: number | null;
  /** The open tab's page: page numbers on desktop, how many are open under each other on phones. */
  page: number;
};

export const HOME: StoreView = { tab: "home", category: null, deal: false, sort: "featured", reviewSort: "newest", rating: null, page: 1 };

const REVIEW_SORT_VALUES = REVIEW_SORTS.map((s) => s.value);

/** Reads the address. Anything the API would refuse (an unknown tab or sort, page 99, 6 stars) is quietly dropped. */
export function parseStoreView(params: URLSearchParams): StoreView {
  const tab = STORE_TABS.find((t) => t === params.get("tab")) ?? "home";
  const category = params.get("category");
  const sort = params.get("sort");
  const rating = Number(params.get("rating"));
  const page = Number(params.get("page"));
  const validCategory = category !== null && isStoreSlug(category) ? category : null;
  return {
    tab,
    category: validCategory,
    // The chips are one choice: a category or Deals, never both.
    deal: validCategory === null && params.get("deal") === "true",
    sort: tab === "products" && SORTS.includes(sort as Sort) ? (sort as Sort) : "featured",
    reviewSort: tab === "reviews" && REVIEW_SORT_VALUES.includes(sort as ReviewSort) ? (sort as ReviewSort) : "newest",
    rating: tab === "reviews" && Number.isInteger(rating) && rating >= 1 && rating <= 5 ? rating : null,
    page: (tab === "products" || tab === "reviews") && Number.isInteger(page) && page >= 1 ? Math.min(page, MAX_PAGE) : 1
  };
}

/** The address for a view: defaults are left out, so the store's own link stays /stores/soundcraft-audio. */
export function storeParams(v: StoreView): URLSearchParams {
  const p = new URLSearchParams();
  if (v.tab !== "home") p.set("tab", v.tab);
  if (v.tab === "home" || v.tab === "products") {
    if (v.category) p.set("category", v.category);
    else if (v.deal) p.set("deal", "true");
  }
  if (v.tab === "products" && v.sort !== "featured") p.set("sort", v.sort);
  if (v.tab === "reviews") {
    if (v.rating !== null) p.set("rating", String(v.rating));
    if (v.reviewSort !== "newest") p.set("sort", v.reviewSort);
  }
  if ((v.tab === "products" || v.tab === "reviews") && v.page > 1) p.set("page", String(v.page));
  return p;
}

export function storeHref(slug: string, v: StoreView): string {
  const p = storeParams(v).toString();
  return p ? `/stores/${slug}?${p}` : `/stores/${slug}`;
}

/** Another tab: the chip stays (Home and All products share it); the sort, stars and page start again. */
export const withTab = (v: StoreView, tab: StoreTab): StoreView => ({ ...HOME, tab, category: v.category, deal: v.deal });

export type Chip = { key: string; label: string; count: number; category: string | null; deal: boolean };

/** Figma's chips: All, the store's categories (biggest first, from the API) and Deals when something is on a deal. */
export function chipsOf(store: Pick<Store, "productCount" | "categories" | "dealCount">): Chip[] {
  return [
    { key: "all", label: "All", count: store.productCount, category: null, deal: false },
    ...store.categories.map((c) => ({ key: `category:${c.slug}`, label: c.name, count: c.count, category: c.slug, deal: false })),
    ...(store.dealCount > 0 ? [{ key: "deal", label: "Deals", count: store.dealCount, category: null, deal: true }] : [])
  ];
}

export const isChosen = (chip: Chip, v: StoreView) => chip.category === v.category && chip.deal === v.deal;

/** The search for the All products grid (and, sorted by best selling, the Home tab's best sellers). */
export const toSearch = (slug: string, v: StoreView, patch: Partial<SearchState> = {}): SearchState => ({
  ...EMPTY,
  stores: [slug],
  categories: v.category ? [v.category] : [],
  deal: v.deal,
  sort: v.sort,
  page: v.page,
  ...patch
});

const whole = new Intl.NumberFormat("en-PH");

/**
 * 980 → "980"; 12,480 → "12.4k"; 250,900 → "250k"; 1,290,000 → "1.2M" (Figma "12.4k followers"). Rounded down, so it
 * never claims more followers than there are.
 */
export function shortCount(n: number): string {
  if (n < 1000) return whole.format(n);
  if (n < 100_000) return `${Math.floor(n / 100) / 10}k`;
  if (n < 1_000_000) return `${Math.floor(n / 1000)}k`;
  return `${Math.floor(n / 100_000) / 10}M`;
}

/**
 * The line under the store's name, built only from what the store has (a new store has no rating yet). Desktop:
 * "★ 4.9 (12,841 ratings) · 98% positive · 12.4k followers · Ships from Manila · On Vendora since 2023"; phones keep
 * the first three.
 */
export function storeStats(store: Store, followers: number, short = false): string[] {
  const { avg, count } = store.rating;
  const stats = [
    count > 0 ? (short ? `★ ${avg.toFixed(1)}` : `★ ${avg.toFixed(1)} (${whole.format(count)} ${count === 1 ? "rating" : "ratings"})`) : null,
    store.positivePercent !== null ? `${store.positivePercent}% positive` : null,
    followers > 0 ? `${shortCount(followers)} ${followers === 1 ? "follower" : "followers"}` : null
  ];
  if (!short) stats.push(store.shipsFrom ? `Ships from ${store.shipsFrom}` : null, `On Vendora since ${store.sellingSince}`);
  return stats.filter((s): s is string => s !== null);
}

/** The About rows (Figma: "Ships within 24 hours", "Returns 30 days"), again only what the store has. */
export function aboutRows(store: Store, followers: number, all = false): { label: string; value: string }[] {
  const rows = [
    store.shipsWithinHours !== null ? { label: "Ships within", value: `${store.shipsWithinHours} ${store.shipsWithinHours === 1 ? "hour" : "hours"}` } : null,
    store.returns.days ? { label: "Returns", value: `${store.returns.days} days` } : null
  ];
  if (all)
    rows.unshift(
      store.shipsFrom ? { label: "Ships from", value: store.shipsFrom } : null,
      { label: "On Vendora since", value: String(store.sellingSince) },
      { label: "Products", value: whole.format(store.productCount) },
      { label: "Followers", value: whole.format(followers) }
    );
  return rows.filter((r): r is { label: string; value: string } => r !== null);
}
