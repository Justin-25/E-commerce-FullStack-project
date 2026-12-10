import { describe, expect, it } from "vitest";
import { ALL_PRODUCTS, emptyText, filtered, parseProductsView, productsHref, rowName, showingText, soldText, stockView, tabCount } from "./productsState";

const view = (query: string) => parseProductsView(new URLSearchParams(query));

describe("the list's address", () => {
  it("reads the tab, search, category and page, and leaves the defaults out when writing them back", () => {
    const v = view("tab=drafts&q=%20aura%20&category=headphones&page=2");
    expect(v).toEqual({ tab: "drafts", q: "aura", category: "headphones", page: 2 });
    expect(productsHref(v)).toBe("/seller/products?tab=drafts&q=aura&category=headphones&page=2");
    expect(productsHref(ALL_PRODUCTS)).toBe("/seller/products");
    expect(productsHref({ ...ALL_PRODUCTS, q: "SC-BOOM & co" })).toBe("/seller/products?q=SC-BOOM+%26+co");
  });

  it("falls back to the defaults for anything the API wouldn't take", () => {
    expect(view("tab=hidden&page=0&category=Not%20A%20Slug")).toEqual(ALL_PRODUCTS);
    expect(view("page=2.5").page).toBe(1);
    expect(view("page=999").page).toBe(50);
    expect(view(`q=${"x".repeat(120)}`).q).toHaveLength(100);
  });

  it("knows when the list is filtered", () => {
    expect(filtered(ALL_PRODUCTS)).toBe(false);
    expect(filtered({ ...ALL_PRODUCTS, tab: "active" })).toBe(true);
    expect(filtered({ ...ALL_PRODUCTS, category: "speakers" })).toBe(true);
  });
});

describe("a row", () => {
  it("is named with its variant", () => {
    expect(rowName({ title: "Boom Mini Portable Speaker", variantName: "Blue" })).toBe("Boom Mini Portable Speaker · Blue");
    expect(rowName({ title: "AuraSound Travel Bundle", variantName: null })).toBe("AuraSound Travel Bundle");
  });

  it("shows its stock like Figma: in stock, a few left (low), none, or nothing for a draft without variants", () => {
    expect(stockView({ stock: 1250, stockLeft: null })).toEqual({ text: "1,250 in stock", low: false });
    expect(stockView({ stock: 9, stockLeft: 9 })).toEqual({ text: "9 left", low: true });
    expect(stockView({ stock: 0, stockLeft: null })).toEqual({ text: "0", low: false });
    expect(stockView({ stock: null, stockLeft: null })).toBeNull();
  });

  it("shows sales, except for a draft that was never on sale", () => {
    expect(soldText({ status: "active", sold30d: 1318 })).toBe("1,318");
    expect(soldText({ status: "out_of_stock", sold30d: 0 })).toBe("0");
    expect(soldText({ status: "draft", sold30d: 0 })).toBe("—");
  });
});

describe("around the list", () => {
  it("counts each tab, once the counts are known", () => {
    const counts = { all: 1480, active: 131, drafts: 9, out_of_stock: 0 };
    expect(tabCount("all", counts)).toBe(" (1,480)");
    expect(tabCount("out_of_stock", counts)).toBe(" (0)");
    expect(tabCount("drafts", undefined)).toBeUndefined();
  });

  it("says which rows are shown", () => {
    expect(showingText({ page: 1, pageSize: 20, totalItems: 148, items: Array(20) })).toBe("Showing 1–20 of 148");
    expect(showingText({ page: 8, pageSize: 20, totalItems: 148, items: Array(8) })).toBe("Showing 141–148 of 148");
  });

  it("explains an empty list by what was asked for", () => {
    expect(emptyText({ ...ALL_PRODUCTS, tab: "drafts", q: "boom" }).title).toBe("No products match “boom”");
    expect(emptyText({ ...ALL_PRODUCTS, category: "speakers" }).title).toBe("No products in this category");
    expect(emptyText({ ...ALL_PRODUCTS, tab: "out_of_stock" }).title).toBe("Nothing is out of stock");
    expect(emptyText(ALL_PRODUCTS).title).toBe("No products yet");
  });
});
