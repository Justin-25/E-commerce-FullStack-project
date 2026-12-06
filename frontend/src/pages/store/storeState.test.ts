import { describe, expect, it } from "vitest";
import { aboutRows, chipsOf, HOME, isChosen, isStoreSlug, parseStoreView, shortCount, storeHref, storeStats, toSearch, withTab, type Store } from "./storeState";

const view = (query: string) => parseStoreView(new URLSearchParams(query));

const STORE: Store = {
  id: "0193c0de-0000-7000-8000-000000000900",
  slug: "soundcraft-audio",
  name: "SoundCraft Audio",
  description: "Headphones and speakers.",
  logoUrl: null,
  bannerUrl: null,
  shipsFrom: "Manila",
  verified: true,
  sellingSince: 2023,
  rating: { avg: 4.86, count: 12_841 },
  positivePercent: 98,
  followerCount: 12_400,
  productCount: 148,
  dealCount: 9,
  categories: [
    { slug: "headphones", name: "Headphones", count: 96 },
    { slug: "speakers", name: "Speakers", count: 52 }
  ],
  shipsWithinHours: 24,
  returns: { days: 30 }
};

describe("parseStoreView", () => {
  it("opens Home with nothing chosen", () => {
    expect(view("")).toEqual(HOME);
  });

  it("reads every tab's choices", () => {
    expect(view("tab=products&category=headphones&sort=price_asc&page=3")).toEqual({ ...HOME, tab: "products", category: "headphones", sort: "price_asc", page: 3 });
    expect(view("tab=reviews&rating=1&sort=lowest&page=2")).toEqual({ ...HOME, tab: "reviews", rating: 1, reviewSort: "lowest", page: 2 });
    expect(view("tab=about")).toEqual({ ...HOME, tab: "about" });
    expect(view("deal=true")).toEqual({ ...HOME, deal: true });
  });

  it("drops what the API would refuse or the tab doesn't use", () => {
    expect(view("tab=orders")).toEqual(HOME);
    expect(view("tab=products&sort=lowest&page=0")).toEqual({ ...HOME, tab: "products" });
    expect(view("tab=reviews&sort=price_asc&rating=6")).toEqual({ ...HOME, tab: "reviews" });
    expect(view("tab=reviews&rating=2.5")).toEqual({ ...HOME, tab: "reviews" });
    expect(view("category=Head%20phones")).toEqual(HOME);
    // Home has no sort or pages; About has no stars.
    expect(view("sort=price_asc&page=4&rating=5")).toEqual(HOME);
    expect(view("tab=products&page=99").page).toBe(50);
  });

  it("keeps one chip: a category wins over Deals", () => {
    expect(view("category=speakers&deal=true")).toEqual({ ...HOME, category: "speakers" });
  });
});

describe("storeHref", () => {
  it("leaves defaults out", () => {
    expect(storeHref("sol-co", HOME)).toBe("/stores/sol-co");
    expect(storeHref("sol-co", { ...HOME, tab: "products", page: 2, sort: "newest", deal: true })).toBe("/stores/sol-co?tab=products&deal=true&sort=newest&page=2");
    expect(storeHref("sol-co", { ...HOME, tab: "reviews", rating: 5, reviewSort: "highest" })).toBe("/stores/sol-co?tab=reviews&rating=5&sort=highest");
    // About doesn't use the chip, so it isn't written down there.
    expect(storeHref("sol-co", { ...HOME, tab: "about", category: "shoes" })).toBe("/stores/sol-co?tab=about");
  });

  it("reads back what it writes", () => {
    for (const v of [
      { ...HOME, category: "headphones" },
      { ...HOME, tab: "products" as const, deal: true, sort: "top_rated" as const, page: 4 },
      { ...HOME, tab: "reviews" as const, rating: 3, reviewSort: "lowest" as const, page: 2 }
    ])
      expect(view(storeHref("x", v).split("?")[1] ?? "")).toEqual(v);
  });
});

describe("withTab", () => {
  it("keeps the chip and starts the rest again", () => {
    const from = { ...HOME, tab: "products" as const, category: "speakers", sort: "newest" as const, page: 3 };
    expect(withTab(from, "home")).toEqual({ ...HOME, category: "speakers" });
    expect(withTab({ ...HOME, tab: "reviews", rating: 4, page: 2 }, "products")).toEqual({ ...HOME, tab: "products" });
  });
});

describe("chips", () => {
  it("All, the categories, then Deals; one is chosen at a time", () => {
    const chips = chipsOf(STORE);
    expect(chips.map((c) => `${c.label} ${c.count}`)).toEqual(["All 148", "Headphones 96", "Speakers 52", "Deals 9"]);
    expect(chips.filter((c) => isChosen(c, HOME)).map((c) => c.label)).toEqual(["All"]);
    expect(chips.filter((c) => isChosen(c, { ...HOME, deal: true })).map((c) => c.label)).toEqual(["Deals"]);
    expect(chips.filter((c) => isChosen(c, { ...HOME, category: "speakers" })).map((c) => c.label)).toEqual(["Speakers"]);
  });

  it("no Deals chip when nothing is on a deal", () => {
    expect(chipsOf({ ...STORE, dealCount: 0 }).map((c) => c.label)).toEqual(["All", "Headphones", "Speakers"]);
  });
});

describe("toSearch", () => {
  it("is the normal search with the store", () => {
    expect(toSearch("sol-co", { ...HOME, tab: "products", category: "shoes", sort: "price_desc", page: 2 })).toMatchObject({ stores: ["sol-co"], categories: ["shoes"], deal: false, sort: "price_desc", page: 2, q: "" });
    expect(toSearch("sol-co", { ...HOME, deal: true }, { sort: "best_selling" })).toMatchObject({ stores: ["sol-co"], categories: [], deal: true, sort: "best_selling" });
  });
});

describe("numbers and lines", () => {
  it("shortCount rounds down", () => {
    expect([0, 1, 980, 1000, 12_480, 99_999, 250_900, 999_999, 1_290_000].map(shortCount)).toEqual(["0", "1", "980", "1k", "12.4k", "99.9k", "250k", "999k", "1.2M"]);
  });

  it("the stats line has only what the store has", () => {
    expect(storeStats(STORE, 12_400)).toEqual(["★ 4.9 (12,841 ratings)", "98% positive", "12.4k followers", "Ships from Manila", "On Vendora since 2023"]);
    expect(storeStats(STORE, 12_400, true)).toEqual(["★ 4.9", "98% positive", "12.4k followers"]);
    const fresh = { ...STORE, rating: { avg: 0, count: 0 }, positivePercent: null, shipsFrom: null };
    expect(storeStats(fresh, 0)).toEqual(["On Vendora since 2023"]);
    expect(storeStats({ ...STORE, rating: { avg: 5, count: 1 } }, 1)).toEqual(["★ 5.0 (1 rating)", "98% positive", "1 follower", "Ships from Manila", "On Vendora since 2023"]);
  });

  it("the About rows", () => {
    expect(aboutRows(STORE, 12_400)).toEqual([
      { label: "Ships within", value: "24 hours" },
      { label: "Returns", value: "30 days" }
    ]);
    expect(aboutRows({ ...STORE, shipsWithinHours: null, returns: {}, shipsFrom: null }, 3, true)).toEqual([
      { label: "On Vendora since", value: "2023" },
      { label: "Products", value: "148" },
      { label: "Followers", value: "3" }
    ]);
  });

  it("slugs", () => {
    expect(["soundcraft-audio", "a", "x".repeat(80)].every(isStoreSlug)).toBe(true);
    expect(["", "Sol", "sol co", "x".repeat(81), "sol_co"].some(isStoreSlug)).toBe(false);
  });
});
