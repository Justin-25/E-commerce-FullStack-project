import type { Page, Route } from "@playwright/test";
import { card } from "./catalogData";
import { json } from "./fakeApi";
import { PRODUCT, REVIEWS, reviewsHandler, type ReviewCall } from "./fakeProduct";
import { CATALOG, fakeSearch, searchHandler, type FakeProduct, type SearchCall } from "./fakeSearch";

// The Store page's data for the end-to-end tests, shaped like the API's answers (openapi.yaml StorePage, ReviewList,
// FollowState). SoundCraft Audio's products are the search fake's 17 plus 20 more earbuds, so All products has two pages.

const SOUND: [string, string] = ["SoundCraft Audio", "soundcraft-audio"];

/** The search fake's catalog with 20 more SoundCraft products (Headphones, no deal, fewer sales than the rest). */
export const STORE_CATALOG: FakeProduct[] = [
  ...CATALOG,
  ...Array.from({ length: 20 }, (_, i) => ({
    ...card(400 + i, `AuraSound Buds Wireless Earbuds · Color ${i + 1}`, SOUND, "headphones-lifestyle", 1299 + i * 50, null, [4.2, 40 + i]),
    soldCount: 50 + i,
    category: "headphones",
    created: 100 + i
  }))
];

const mine = STORE_CATALOG.filter((c) => c.store.slug === "soundcraft-audio");
const inCategory = (slug: string) => mine.filter((c) => c.category === slug).length;

/** 23 reviews of SoundCraft's products (the Product page's), each naming its product; the third's page is gone. */
export const STORE_REVIEWS = REVIEWS.map((r, i) => ({ ...r, product: { id: PRODUCT.id, title: i === 2 ? "AuraSound Classic Wired Headphones" : PRODUCT.title, available: i !== 2 } }));

/** GET /stores/soundcraft-audio, consistent with the products and reviews above (37 products, 23 ratings averaging 4.6). */
export const STORE = {
  id: "0193c0de-0000-7000-8000-000000000900",
  slug: "soundcraft-audio",
  name: "SoundCraft Audio",
  description: "Headphones and speakers tuned in Manila. Every order ships from our Pasig warehouse.",
  logoUrl: null,
  bannerUrl: null,
  shipsFrom: "Manila",
  verified: true,
  sellingSince: 2023,
  rating: { avg: 4.61, count: STORE_REVIEWS.length },
  positivePercent: 98,
  followerCount: 12_400,
  productCount: mine.length,
  dealCount: mine.filter((c) => c.compareAtCentavos !== null).length,
  categories: [
    { slug: "headphones", name: "Headphones", count: inCategory("headphones") },
    { slug: "speakers", name: "Speakers", count: inCategory("speakers") }
  ],
  shipsWithinHours: 24,
  returns: { days: 30 }
};

export type Follow = { following: boolean; followerCount: number };

/**
 * The fake API for the Store page on top of the search fake: the store, its reviews and following it. `follow` is the
 * signed-in shopper's follow state (changed by PUT/DELETE); `followAnswer` can refuse them ("own" → 409, "fail" → 500)
 * or hold them until `release()`. `calls` records the follow requests; `searchCalls` and `reviewCalls` the queries.
 */
export async function fakeStore(
  page: Page,
  {
    signedInAs = null as "CUSTOMER" | null,
    follow = { following: false, followerCount: 999 } as Follow,
    followAnswer = "ok" as "ok" | "own" | "fail",
    hold = null as Promise<void> | null,
    calls = [] as string[],
    searchCalls = [] as SearchCall[],
    reviewCalls = [] as ReviewCall[],
    extra = {} as Record<string, (route: Route) => unknown>
  } = {}
) {
  const path = "/api/v1/stores/soundcraft-audio";
  const change = (following: boolean) => async (route: Route) => {
    calls.push(`${route.request().method()} follow`);
    if (hold) await hold;
    if (followAnswer === "own") return json(route, 409, { error: { code: "CONFLICT", message: "You can't follow your own store." } });
    if (followAnswer === "fail") return json(route, 500, { error: { code: "INTERNAL", message: "Something went wrong. Please try again." } });
    if (follow.following !== following) {
      follow.following = following;
      follow.followerCount += following ? 1 : -1;
    }
    return json(route, 200, follow);
  };
  return fakeSearch(page, {
    signedInAs,
    extra: {
      "GET /api/v1/products": searchHandler(searchCalls, STORE_CATALOG),
      [`GET ${path}`]: (r) => json(r, 200, { store: STORE }),
      [`GET ${path}/reviews`]: reviewsHandler(STORE_REVIEWS, reviewCalls),
      [`GET ${path}/follow`]: (r) => (signedInAs ? json(r, 200, follow) : json(r, 401, { error: { code: "UNAUTHORIZED", message: "Please sign in to continue." } })),
      [`PUT ${path}/follow`]: change(true),
      [`DELETE ${path}/follow`]: change(false),
      "GET /api/v1/stores/closed-store": (r) => json(r, 404, { error: { code: "NOT_FOUND", message: "This store isn't available." } }),
      ...extra
    }
  });
}
