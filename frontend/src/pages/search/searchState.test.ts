import { describe, expect, it } from "vitest";
import { EMPTY, activeFilters, change, headingOf, pageItems, parseSearch, priceLabel, searchHref, sliderTop, toApiQuery, toggleCategory, withoutFilters } from "./searchState";

const parse = (query: string) => parseSearch(new URLSearchParams(query));

const TREE = [
  { slug: "electronics", name: "Electronics", children: [{ slug: "headphones", name: "Headphones", children: [] }, { slug: "speakers", name: "Speakers", children: [] }] },
  { slug: "beauty", name: "Beauty", children: [{ slug: "skincare", name: "Skincare", children: [] }] },
  { slug: "bags-travel", name: "Bags & Travel", children: [] }
];

describe("the address", () => {
  it("reads every choice, and writes it back the same way", () => {
    const query = "q=holiday+gifts&category=home-kitchen&category=beauty&store=glow-lab&min=1000&max=7500&rating=4&freeDelivery=true&deal=true&sort=price_asc&page=3";
    const s = parse(query);
    expect(s).toEqual({ q: "holiday gifts", categories: ["home-kitchen", "beauty"], stores: ["glow-lab"], min: 1000, max: 7500, rating: 4, freeDelivery: true, deal: true, sort: "price_asc", page: 3 });
    expect(searchHref(s)).toBe(`/search?${query}`);
  });

  it("keeps the links the header and Home already use", () => {
    expect(searchHref(parse("category=electronics"))).toBe("/search?category=electronics");
    expect(searchHref(parse("sort=best_selling"))).toBe("/search?sort=best_selling");
    expect(searchHref(parse("deal=true"))).toBe("/search?deal=true");
    expect(searchHref(EMPTY)).toBe("/search");
  });

  it("drops what the API would refuse instead of failing", () => {
    const s = parse("sort=cheapest&page=99&rating=5&min=abc&max=-3&category=Bad%20Slug&category=ok&category=ok&q=" + "x".repeat(150));
    expect(s.sort).toBe("featured");
    expect(s.page).toBe(50);
    expect(s.rating).toBeNull();
    expect(s.min).toBeNull();
    expect(s.max).toBeNull();
    expect(s.categories).toEqual(["ok"]);
    expect(s.q).toHaveLength(100);
    expect(parse("page=0").page).toBe(1);
    expect(parse("page=2.5").page).toBe(1);
    expect(parse(Array.from({ length: 12 }, (_, i) => `category=c${i}`).join("&")).categories).toHaveLength(10);
  });

  it("swaps a minimum above the maximum, and treats ₱0 as no minimum", () => {
    expect(parse("min=5000&max=1000")).toMatchObject({ min: 1000, max: 5000 });
    expect(parse("min=0&max=1000")).toMatchObject({ min: null, max: 1000 });
  });
});

describe("the API query", () => {
  it("sends centavos, sorted lists and one page of 24", () => {
    const s = parse("q=mug&category=fashion&category=beauty&min=1000&max=2500&rating=4&freeDelivery=true&page=2");
    expect(toApiQuery(s)).toEqual({ q: "mug", category: ["beauty", "fashion"], minPrice: 100_000, maxPrice: 250_000, rating: 4, freeDelivery: "true", sort: "featured", page: 2, pageSize: 24 });
    expect(toApiQuery(s, 1).page).toBe(1);
    expect(toApiQuery(EMPTY)).toEqual({ sort: "featured", page: 1, pageSize: 24 });
  });
});

describe("filters", () => {
  it("a change starts from page 1; Clear all keeps the words and the sort", () => {
    const s = parse("q=mug&category=beauty&sort=newest&page=4&freeDelivery=true");
    expect(change(s, { rating: 4 }).page).toBe(1);
    expect(withoutFilters(s)).toEqual({ ...EMPTY, q: "mug", sort: "newest" });
  });

  it("names price ranges like Figma", () => {
    expect(priceLabel(null, 7500)).toBe("Under ₱7,500");
    expect(priceLabel(1000, 2500)).toBe("₱1,000–₱2,500");
    expect(priceLabel(7500, null)).toBe("₱7,500+");
    expect(priceLabel(null, null)).toBeNull();
  });

  it("tops the price slider at the dearest result, rounded up to ₱500", () => {
    expect(sliderTop(1_199_900)).toBe(12_000);
    expect(sliderTop(1_200_000)).toBe(12_000);
    expect(sliderTop(59_900)).toBe(1000);
    expect(sliderTop(null)).toBe(1000);
  });

  it("lists the active filters as chips, each removable on its own", () => {
    const s = parse("q=gift&max=7500&category=home-kitchen&category=beauty&rating=4&store=glow-lab&freeDelivery=true&page=2");
    const chips = activeFilters(s, { category: (c) => ({ "home-kitchen": "Home & Kitchen", beauty: "Beauty" })[c] ?? c, store: () => "Glow Lab" });
    expect(chips.map((c) => c.label)).toEqual(["Under ₱7,500", "Home & Kitchen", "Beauty", "4★ & up", "Glow Lab", "Free delivery"]);
    const noBeauty = chips.find((c) => c.label === "Beauty")!.without;
    expect(noBeauty.categories).toEqual(["home-kitchen"]);
    expect(noBeauty.page).toBe(1);
    expect(noBeauty.q).toBe("gift");
  });
});

describe("ticking categories", () => {
  it("ticks and unticks a top-level category", () => {
    expect(toggleCategory([], "beauty", TREE)).toEqual(["beauty"]);
    expect(toggleCategory(["beauty", "bags-travel"], "beauty", TREE)).toEqual(["bags-travel"]);
  });

  it("a sub-category narrows its ticked parent; the parent widens again", () => {
    expect(toggleCategory(["electronics"], "headphones", TREE)).toEqual(["headphones"]);
    expect(toggleCategory(["headphones"], "speakers", TREE)).toEqual(["headphones", "speakers"]);
    expect(toggleCategory(["headphones", "speakers", "beauty"], "electronics", TREE)).toEqual(["beauty", "electronics"]);
  });

  it("unticking a parent unticks its sub-categories too", () => {
    expect(toggleCategory(["electronics", "beauty"], "electronics", TREE)).toEqual(["beauty"]);
  });

  it("works before the category tree has loaded (plain on/off)", () => {
    expect(toggleCategory(["electronics"], "headphones", [])).toEqual(["electronics", "headphones"]);
  });
});

describe("the heading", () => {
  const name = (slug: string) => ({ electronics: "Electronics" })[slug] ?? slug;
  it("says what was searched for, or what the link opened", () => {
    expect(headingOf(parse("q=holiday gifts&category=electronics"), name)).toBe("Results for “holiday gifts”");
    expect(headingOf(parse("category=electronics"), name)).toBe("Electronics");
    expect(headingOf(parse("deal=true"), name)).toBe("Today's deals");
    expect(headingOf(parse("sort=best_selling"), name)).toBe("Best sellers");
    expect(headingOf(parse("sort=newest"), name)).toBe("New arrivals");
    expect(headingOf(parse(""), name)).toBe("All products");
  });
});

describe("page numbers", () => {
  it("shows Figma's 1 2 3 … 42 and the pages around the current one", () => {
    expect(pageItems(1, 42)).toEqual([1, 2, 3, "gap", 42]);
    expect(pageItems(10, 42)).toEqual([1, "gap", 9, 10, 11, "gap", 42]);
    expect(pageItems(42, 42)).toEqual([1, "gap", 40, 41, 42]);
    expect(pageItems(4, 42)).toEqual([1, 2, 3, 4, 5, "gap", 42]);
    expect(pageItems(2, 2)).toEqual([1, 2]);
    expect(pageItems(1, 1)).toEqual([1]);
    expect(pageItems(1, 0)).toEqual([]);
  });
});
