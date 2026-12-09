import { describe, expect, it } from "vitest";
import type { WishlistItem } from "@/catalog/useWishlist";
import { dealsEndText, dropBanner, itemCount, visibleItems, wishlistSubtitle } from "./wishlistState";

/** A saved product; `drop` = [was, now] in pesos, `ends` = its deal's end. */
function item(n: number, { drop, ends = null, available = true }: { drop?: [number, number]; ends?: string | null; available?: boolean } = {}): WishlistItem {
  const productId = `0193c0de-0000-7000-8000-00000000010${n}`;
  const title = `Product ${n}`;
  const store = { name: "Nova Wearables", slug: "nova-wearables" };
  return {
    productId,
    slug: `product-${n}`,
    title,
    store,
    image: null,
    savedAt: "2026-12-01T00:00:00.000Z",
    savedPriceCentavos: (drop?.[0] ?? 1000) * 100,
    available,
    card: available
      ? {
          id: productId,
          slug: `product-${n}`,
          title,
          store,
          image: null,
          priceCentavos: (drop?.[1] ?? 1000) * 100,
          compareAtCentavos: null,
          savingsPercent: 0,
          saleEndsAt: ends,
          ratingAvg: 0,
          ratingCount: 0,
          soldCount: 0,
          inStock: true,
          stockLeft: null,
          freeDelivery: false,
          badges: { deal: ends !== null, bestseller: false, new: false },
          onlyVariantId: null
        }
      : null,
    priceDrop: drop ? { wasCentavos: drop[0] * 100, nowCentavos: drop[1] * 100, savingsCentavos: (drop[0] - drop[1]) * 100, savingsPercent: Math.round((1 - drop[1] / drop[0]) * 100) } : null
  };
}

describe("visibleItems", () => {
  const items = [item(1), item(2), item(3)];
  it("shows everything until the saved ids are known", () => {
    expect(visibleItems(items, undefined)).toEqual(items);
  });
  it("hides an item the moment its heart takes it off the saved ids, keeping the order", () => {
    expect(visibleItems(items, [items[2]!.productId, items[0]!.productId]).map((i) => i.title)).toEqual(["Product 1", "Product 3"]);
    expect(visibleItems(items, [])).toEqual([]);
  });
});

describe("wishlistSubtitle", () => {
  it("promises price-drop emails only while they are on", () => {
    expect(wishlistSubtitle(6, true)).toBe("6 items · we'll tell you when prices drop");
    expect(wishlistSubtitle(6, false)).toBe("6 items");
    expect(wishlistSubtitle(1, true)).toBe("1 item · we'll tell you when prices drop");
    expect(wishlistSubtitle(1, undefined)).toBe("1 item"); // the setting hasn't loaded (or couldn't)
    expect(itemCount(0)).toBe("0 items");
  });
});

describe("dropBanner", () => {
  it("is null when nothing is cheaper than when it was saved", () => {
    expect(dropBanner([item(1), item(2, { available: false })])).toBeNull();
    expect(dropBanner([])).toBeNull();
  });

  it("names the 2 biggest savings in pesos (not the newest or the biggest percent) and counts the rest", () => {
    const banner = dropBanner([
      item(1, { drop: [500, 250] }), // −₱250, the biggest percent (50%)
      item(2, { drop: [8999, 6499] }), // −₱2,500
      item(3),
      item(4, { drop: [3599, 2699] }) // −₱900
    ]);
    expect(banner).toMatchObject({ count: 3, more: 1, endsAt: null, ending: 0 });
    expect(banner?.lines).toEqual([
      { id: item(2).productId, title: "Product 2", now: "₱6,499", was: "₱8,999" },
      { id: item(4).productId, title: "Product 4", now: "₱2,699", was: "₱3,599" }
    ]);
  });

  it("keeps the list's order (newest saved first) for equal savings", () => {
    const banner = dropBanner([item(1, { drop: [900, 800] }), item(2, { drop: [600, 500] }), item(3, { drop: [400, 300] })]);
    expect(banner?.lines.map((l) => l.title)).toEqual(["Product 1", "Product 2"]);
    expect(banner?.more).toBe(1);
  });

  it("ends at the soonest deal among the dropped items only", () => {
    const banner = dropBanner([
      item(1, { drop: [900, 800], ends: "2026-12-07T16:00:00.000Z" }),
      item(2, { ends: "2026-12-06T10:00:00.000Z" }), // a deal, but not cheaper than when saved
      item(3, { drop: [400, 300], ends: "2026-12-06T16:00:00.000Z" }),
      item(4, { drop: [500, 450] }) // cheaper for good: no end
    ]);
    expect(banner?.endsAt).toBe(Date.parse("2026-12-06T16:00:00.000Z"));
    expect(banner?.ending).toBe(2);
  });
});

describe("dealsEndText", () => {
  it("counts down in hours and minutes like Figma, in days from a day, and says when it's nearly over", () => {
    expect(dealsEndText(8 * 3600 + 42 * 60 + 19, 2)).toBe("Deals end in 08h 42m");
    expect(dealsEndText(8 * 3600 + 42 * 60 + 19, 1)).toBe("Deal ends in 08h 42m");
    expect(dealsEndText(24 * 3600 - 1, 2)).toBe("Deals end in 23h 59m");
    expect(dealsEndText(2 * 86_400 + 5 * 3600 + 59 * 60, 2)).toBe("Deals end in 2d 05h");
    expect(dealsEndText(60, 1)).toBe("Deal ends in 00h 01m");
    expect(dealsEndText(59, 1)).toBe("Deal ends in under a minute");
    expect(dealsEndText(0, 1)).toBeNull();
  });
});
