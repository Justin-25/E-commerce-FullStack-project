import { describe, expect, it } from "vitest";
import { ApiError } from "@/api/client";
import type { Order, OrderPackage } from "@/pages/checkout/checkoutApi";
import { draftOf, itemsToReview, newReview, packageToReview, reviewChanges, reviewProblem, reviewSubtitle, shortName, thanksText, type MyReview } from "./reviewsState";

const NOW = new Date("2026-12-05T04:00:00.000Z");
const review = (over: Partial<MyReview> = {}): MyReview => ({
  id: "r1",
  orderItemId: "i1",
  productId: "p1",
  rating: 4,
  title: "Sturdy",
  body: null,
  status: "PUBLISHED",
  createdAt: NOW.toISOString(),
  updatedAt: NOW.toISOString(),
  ...over
});
const item = (id: string, canReview: boolean) => ({ id, productId: `p-${id}`, title: `Item ${id}`, canReview, review: null });
const pkg = (id: string, items: ReturnType<typeof item>[], over: Partial<OrderPackage> = {}) =>
  ({ id, store: { slug: "northbound", name: "Northbound Goods" }, status: "DELIVERED", deliveredAt: "2026-11-02T05:00:00.000Z", items, ...over }) as OrderPackage;

describe("writing a review", () => {
  it("names the reviewer like the product page does", () => {
    expect(shortName("Maria Santos")).toBe("Maria S.");
    expect(shortName("  maria   dela Cruz ")).toBe("maria D.");
    expect(shortName("Cher")).toBe("Cher");
    expect(shortName("")).toBe("Vendora shopper");
  });

  it("says which package it's for (Figma's line under the title)", () => {
    expect(reviewSubtitle({ number: "VD-19804" }, pkg("a", []), NOW)).toBe("Northbound Goods · Order #VD-19804 · delivered Nov 2");
    expect(reviewSubtitle({ number: "VD-1" }, pkg("a", [], { deliveredAt: null }), NOW)).toBe("Northbound Goods · Order #VD-1");
  });

  it("offers the first package with an item still to review, and only those items", () => {
    const first = pkg("a", [item("1", false)]);
    const second = pkg("b", [item("2", true), item("3", false), item("4", true)]);
    const order = { packages: [first, second] } as unknown as Order;
    expect(packageToReview(order)?.id).toBe("b");
    expect(itemsToReview(second).map((i) => i.id)).toEqual(["2", "4"]);
    expect(packageToReview({ packages: [first] } as unknown as Order)).toBeNull();
  });

  it("sends stars with the text trimmed, empty text as none", () => {
    expect(newReview("i1", { rating: 5, title: "  Still looks new ", body: "   " })).toEqual({ orderItemId: "i1", rating: 5, title: "Still looks new", body: null });
  });
});

describe("editing a review", () => {
  it("starts from the saved review (or empty)", () => {
    expect(draftOf(review())).toEqual({ rating: 4, title: "Sturdy", body: "" });
    expect(draftOf(null)).toEqual({ rating: 0, title: "", body: "" });
  });

  it("sends only what changed, and nothing when nothing did", () => {
    const r = review();
    expect(reviewChanges(r, { rating: 4, title: " Sturdy ", body: "" })).toBeNull();
    expect(reviewChanges(r, { rating: 5, title: "Sturdy", body: "" })).toEqual({ rating: 5 });
    expect(reviewChanges(r, { rating: 4, title: "", body: "Carried it every day." })).toEqual({ title: null, body: "Carried it every day." });
  });
});

describe("when a review isn't saved", () => {
  it("puts the API's field messages next to their fields", () => {
    const err = new ApiError(400, { error: { code: "VALIDATION", message: "Some fields are invalid", fields: [{ path: "title", message: "The title can be up to 120 characters" }] } });
    expect(reviewProblem(err)).toEqual({ fields: { title: "The title can be up to 120 characters" }, message: null });
  });

  it("otherwise says the API's reason for the item", () => {
    const already = new ApiError(409, { error: { code: "CONFLICT", message: "You've already reviewed this item. You can edit your review instead.", details: { reason: "already_reviewed" } } });
    expect(reviewProblem(already)).toEqual({ fields: {}, message: "You've already reviewed this item. You can edit your review instead." });
    expect(reviewProblem(new ApiError(0, null)).message).toBe("Can't reach Vendora right now. Check your connection and try again.");
    expect(reviewProblem(new Error("boom")).message).toBe("Something went wrong. Please try again.");
  });
});

it("thanks for one review or several", () => {
  expect(thanksText(1, "Maria S.").title).toBe("Thanks for your review!");
  expect(thanksText(1, "Maria S.").description).toContain("“Maria S.” with a Verified purchase badge");
  expect(thanksText(2, "Maria S.").title).toBe("Thanks for your 2 reviews!");
});
