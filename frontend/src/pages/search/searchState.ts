import type { operations } from "@/api/schema";
import { peso } from "@/lib/money";

// The Search page keeps every choice in the address (/search?q=…&category=…&min=…), so links from the header, Back,
// reloads and shared links all show the same results. This file turns the address into choices and back, and the
// choices into the API's query. Prices are whole pesos in the address (?max=7500) and centavos for the API.

export const SORTS = ["featured", "best_selling", "newest", "price_asc", "price_desc", "top_rated"] as const;
export type Sort = (typeof SORTS)[number];

export const SORT_LABEL: Record<Sort, string> = {
  featured: "Featured",
  best_selling: "Best selling",
  newest: "Newest",
  price_asc: "Price: low to high",
  price_desc: "Price: high to low",
  top_rated: "Top rated"
};

/** The API's own limits (catalog.schemas.ts), so the website never sends a query it would refuse. */
export const PAGE_SIZE = 24;
export const MAX_PAGE = 50;
const MAX_CATEGORIES = 10;
const MAX_STORES = 20;
const MAX_QUERY = 100;
const MAX_PESOS = 1_000_000;
const SLUG = /^[a-z0-9-]{1,80}$/;

export type SearchState = {
  q: string;
  categories: string[];
  stores: string[];
  /** Whole pesos; null = no limit. */
  min: number | null;
  max: number | null;
  /** "4★ & up" = 4. */
  rating: number | null;
  freeDelivery: boolean;
  deal: boolean;
  sort: Sort;
  page: number;
};

export const EMPTY: SearchState = { q: "", categories: [], stores: [], min: null, max: null, rating: null, freeDelivery: false, deal: false, sort: "featured", page: 1 };

const slugs = (values: string[], max: number) => [...new Set(values.filter((v) => SLUG.test(v)))].slice(0, max);

function pesos(value: string | null): number | null {
  if (value === null || !/^\d{1,9}$/.test(value.trim())) return null;
  return Math.min(Number(value), MAX_PESOS);
}

/** Reads the address. Anything the API would refuse (an unknown sort, page 99, a price of "abc") is quietly dropped. */
export function parseSearch(params: URLSearchParams): SearchState {
  let min = pesos(params.get("min"));
  let max = pesos(params.get("max"));
  if (min !== null && max !== null && min > max) [min, max] = [max, min];
  if (min === 0) min = null;
  const rating = Number(params.get("rating"));
  const sort = params.get("sort") as Sort;
  const page = Number(params.get("page"));
  return {
    q: (params.get("q") ?? "").trim().slice(0, MAX_QUERY),
    categories: slugs(params.getAll("category"), MAX_CATEGORIES),
    stores: slugs(params.getAll("store"), MAX_STORES),
    min,
    max,
    rating: Number.isInteger(rating) && rating >= 1 && rating <= 4 ? rating : null,
    freeDelivery: params.get("freeDelivery") === "true",
    deal: params.get("deal") === "true",
    sort: SORTS.includes(sort) ? sort : "featured",
    page: Number.isInteger(page) && page >= 1 ? Math.min(page, MAX_PAGE) : 1
  };
}

/** The address for a state: defaults are left out, so a plain category link stays /search?category=electronics. */
export function toParams(s: SearchState): URLSearchParams {
  const p = new URLSearchParams();
  if (s.q) p.set("q", s.q);
  for (const c of s.categories) p.append("category", c);
  for (const st of s.stores) p.append("store", st);
  if (s.min !== null) p.set("min", String(s.min));
  if (s.max !== null) p.set("max", String(s.max));
  if (s.rating !== null) p.set("rating", String(s.rating));
  if (s.freeDelivery) p.set("freeDelivery", "true");
  if (s.deal) p.set("deal", "true");
  if (s.sort !== "featured") p.set("sort", s.sort);
  if (s.page > 1) p.set("page", String(s.page));
  return p;
}

export const searchHref = (s: SearchState) => {
  const p = toParams(s).toString();
  return p ? `/search?${p}` : "/search";
};

export type SearchQuery = NonNullable<operations["searchProducts"]["parameters"]["query"]>;

/**
 * The API query for one page of a state. Lists are sorted, so "Beauty + Fashion" and "Fashion + Beauty" share one
 * cache entry. A price limit is inclusive: "Under ₱7,500" is up to ₱7,500.00.
 */
export function toApiQuery(s: SearchState, page = s.page): SearchQuery {
  const q: SearchQuery = { sort: s.sort, page, pageSize: PAGE_SIZE };
  if (s.q) q.q = s.q;
  if (s.categories.length) q.category = [...s.categories].sort();
  if (s.stores.length) q.store = [...s.stores].sort();
  if (s.min !== null) q.minPrice = s.min * 100;
  if (s.max !== null) q.maxPrice = s.max * 100;
  if (s.rating !== null) q.rating = s.rating;
  if (s.freeDelivery) q.freeDelivery = "true";
  if (s.deal) q.deal = "true";
  return q;
}

/** Changing a filter or the sort starts again from page 1. */
export const change = (s: SearchState, patch: Partial<SearchState>): SearchState => ({ ...s, page: 1, ...patch });

/** Clear all: the filters go; the words and the sort stay. */
export const withoutFilters = (s: SearchState): SearchState => ({ ...EMPTY, q: s.q, sort: s.sort });

export function priceLabel(min: number | null, max: number | null): string | null {
  const p = (n: number) => peso(n * 100);
  if (min !== null && max !== null) return `${p(min)}–${p(max)}`;
  if (max !== null) return `Under ${p(max)}`;
  if (min !== null) return `${p(min)}+`;
  return null;
}

/** The quick price ranges (Figma): the desktop panel has the first three, the phone sheet all four. */
export const PRICE_RANGES: { min: number | null; max: number | null }[] = [
  { min: null, max: 1000 },
  { min: 1000, max: 2500 },
  { min: null, max: 7500 },
  { min: 7500, max: null }
];

/** The slider's top: the dearest result (other filters applied) rounded up to ₱500, at least ₱1,000. */
export const sliderTop = (maxCentavos: number | null) => Math.max(1000, Math.ceil((maxCentavos ?? 0) / 100 / 500) * 500);

export type CategoryLike = { slug: string; name: string; children: CategoryLike[] };

/** slug → its parent's slug (top-level categories have none). */
export function parentsOf(tree: CategoryLike[]): Map<string, string> {
  const parents = new Map<string, string>();
  const walk = (node: CategoryLike) => {
    for (const child of node.children) {
      parents.set(child.slug, node.slug);
      walk(child);
    }
  };
  tree.forEach(walk);
  return parents;
}

/**
 * Ticking a category. A sub-category narrows its parent: ticking Headphones under a ticked Electronics swaps
 * Electronics for Headphones. Ticking a parent widens again (its ticked sub-categories give way to it). Unticking a
 * parent also unticks its sub-categories.
 */
export function toggleCategory(selected: string[], slug: string, tree: CategoryLike[]): string[] {
  const parents = parentsOf(tree);
  const isUnder = (child: string, ancestor: string) => {
    for (let p = parents.get(child); p; p = parents.get(p)) if (p === ancestor) return true;
    return false;
  };
  if (selected.includes(slug)) return selected.filter((s) => s !== slug && !isUnder(s, slug));
  return [...selected.filter((s) => !isUnder(s, slug) && !isUnder(slug, s)), slug];
}

export type ActiveFilter = { key: string; label: string; without: SearchState };

/** The chips above the results, each with the state it leaves when removed. `names` gives category/store names. */
export function activeFilters(s: SearchState, names: { category: (slug: string) => string; store: (slug: string) => string }): ActiveFilter[] {
  const list: ActiveFilter[] = [];
  const price = priceLabel(s.min, s.max);
  if (s.deal) list.push({ key: "deal", label: "Today's deals", without: change(s, { deal: false }) });
  if (price) list.push({ key: "price", label: price, without: change(s, { min: null, max: null }) });
  for (const c of s.categories) list.push({ key: `category:${c}`, label: names.category(c), without: change(s, { categories: s.categories.filter((x) => x !== c) }) });
  if (s.rating !== null) list.push({ key: "rating", label: `${s.rating}★ & up`, without: change(s, { rating: null }) });
  for (const st of s.stores) list.push({ key: `store:${st}`, label: names.store(st), without: change(s, { stores: s.stores.filter((x) => x !== st) }) });
  if (s.freeDelivery) list.push({ key: "free", label: "Free delivery", without: change(s, { freeDelivery: false }) });
  return list;
}

/** "sol-co" → "Sol Co": a name for a store or category the page has no name for (only when its data hasn't loaded). */
export const nameFromSlug = (slug: string) => slug.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

/** The page's heading: the words searched for, else what the link opened (a category, deals, best sellers, …). */
export function headingOf(s: SearchState, categoryName: (slug: string) => string): string {
  if (s.q) return `Results for “${s.q}”`;
  if (s.categories.length === 1) return categoryName(s.categories[0]!);
  if (s.deal) return "Today's deals";
  if (s.sort === "best_selling") return "Best sellers";
  if (s.sort === "newest") return "New arrivals";
  return "All products";
}

export type PageItem = number | "gap";

/** Figma's page numbers: "1 2 3 … 42", the current page with its neighbours, the first and the last. */
export function pageItems(page: number, total: number): PageItem[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const shown = new Set([1, total, page - 1, page, page + 1]);
  if (page <= 3) [2, 3].forEach((n) => shown.add(n));
  if (page >= total - 2) [total - 2, total - 1].forEach((n) => shown.add(n));
  const sorted = [...shown].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
  const items: PageItem[] = [];
  sorted.forEach((n, i) => {
    const prev = sorted[i - 1];
    if (prev !== undefined && n - prev === 2) items.push(prev + 1);
    else if (prev !== undefined && n - prev > 2) items.push("gap");
    items.push(n);
  });
  return items;
}
