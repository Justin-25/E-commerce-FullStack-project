import { describe, expect, it } from "vitest";
import { ApiError } from "@/api/client";
import { clockText, daysText, deliveryRows, descriptionLines, isProductId, orderLabel, orderSearch, pickVariant, reportOutcome, sellerLine, stockLine, type OrderCard, type Product, type Variant } from "./productState";

const variant = (id: string, status: Variant["stock"]["status"], price = 749_900, left?: number): Variant => ({
  id,
  sku: id.toUpperCase(),
  name: id,
  priceCentavos: price,
  compareAtCentavos: null,
  saleEndsAt: null,
  savingsCentavos: 0,
  savingsPercent: 0,
  stock: left ? { status, left } : { status }
});

const product = (over: Partial<Product["delivery"]> = {}): Product =>
  ({
    returns: { days: 30 },
    delivery: { freeThresholdCentavos: 99_900, standardFeeCentavos: 4_900, expressFeeCentavos: 12_900, expressAvailable: false, standardDays: { min: 2, max: 5 }, expressDays: { min: 1, max: 2 }, ...over }
  }) as Product;

describe("the option shown", () => {
  const variants = [variant("black", "out_of_stock"), variant("sand", "low_stock", 749_900, 3), variant("silver", "in_stock")];

  it("is the one in the address when it's this product's, even sold out", () => {
    expect(pickVariant(variants, "silver").id).toBe("silver");
    expect(pickVariant(variants, "black").id).toBe("black");
  });

  it("is otherwise the first in stock, or the first when all are sold out", () => {
    expect(pickVariant(variants, null).id).toBe("sand");
    expect(pickVariant(variants, "someone-elses").id).toBe("sand");
    expect(pickVariant([variant("a", "out_of_stock"), variant("b", "out_of_stock")], null).id).toBe("a");
  });

  it("says In stock, Only N left or Sold out", () => {
    expect(stockLine(variants[2]!)).toEqual({ text: "In stock", tone: "success" });
    expect(stockLine(variants[1]!)).toEqual({ text: "Only 3 left", tone: "warning" });
    expect(stockLine(variants[0]!)).toEqual({ text: "Sold out", tone: "muted" });
  });
});

describe("the address", () => {
  it("only asks the server about real product ids", () => {
    expect(isProductId("0193c0de-0000-7000-8000-000000000001")).toBe(true);
    expect(isProductId("aurasound-pro")).toBe(false);
    expect(isProductId("")).toBe(false);
  });
});

describe("times and days", () => {
  it("counts a deal down like Figma (08:42:19), with days when it's longer", () => {
    expect(clockText(8 * 3600 + 42 * 60 + 19)).toBe("08:42:19");
    expect(clockText(59)).toBe("00:00:59");
    expect(clockText(2 * 86_400 + 4 * 3600 + 10 * 60)).toBe("2d 04:10:00");
  });

  it("writes delivery days as a range", () => {
    expect(daysText({ min: 2, max: 5 })).toBe("2–5 days");
    expect(daysText({ min: 1, max: 1 })).toBe("1 day");
    expect(daysText({ min: 3, max: 3 })).toBe("3 days");
    expect(daysText({ max: 4 })).toBe("4 days");
  });
});

describe("the delivery box", () => {
  it("gives free delivery from ₱999 for the option shown, and the fee below it", () => {
    expect(deliveryRows(product(), variant("a", "in_stock", 99_900))[0]).toEqual({ icon: "truck", title: "Free delivery", detail: "Arrives in 2–5 days" });
    expect(deliveryRows(product(), variant("a", "in_stock", 99_800))[0]).toEqual({ icon: "truck", title: "Delivery ₱49", detail: "Free on orders over ₱999 · arrives in 2–5 days" });
  });

  it("adds Express only when the seller offers it, then returns and buyer protection", () => {
    expect(deliveryRows(product(), variant("a", "in_stock")).map((r) => r.icon)).toEqual(["truck", "rotate-ccw", "shield-check"]);
    const rows = deliveryRows(product({ expressAvailable: true }), variant("a", "in_stock"));
    expect(rows.map((r) => r.title)).toEqual(["Free delivery", "Express delivery ₱129", "Free 30-day returns", "Vendora buyer protection"]);
    expect(rows[1]!.detail).toBe("Arrives in 1–2 days");
    expect(rows[3]!.phoneTitle).toBe("Buyer protection on every order");
  });
});

describe("text from the seller", () => {
  it("turns the description into points, dropping bullets they typed", () => {
    expect(descriptionLines("40-hour battery.\n\n- Adaptive noise cancelling\r\n• Memory-foam cushions\n  ✓ Bluetooth 5.3  ")).toEqual(["40-hour battery.", "Adaptive noise cancelling", "Memory-foam cushions", "Bluetooth 5.3"]);
    expect(descriptionLines("  ")).toEqual([]);
  });

  it("describes the seller with what the API has", () => {
    expect(sellerLine({ ratingAvg: 4.9, ratingCount: 120, positivePercent: 98, shipsFrom: "Manila" })).toBe("★ 4.9 · 98% positive · Ships from Manila");
    expect(sellerLine({ ratingAvg: 0, ratingCount: 0, positivePercent: null, shipsFrom: null })).toBe("");
  });
});

describe("the Report form", () => {
  it("names an order by its number and day, and searches orders by the title (100 characters at most)", () => {
    const order = { number: "VD-21288", placedAt: "2026-11-12T12:00:00.000Z", createdAt: "2026-11-12T11:58:00.000Z" } as OrderCard;
    expect(orderLabel(order, new Date("2026-12-05T12:00:00.000Z"))).toBe("VD-21288 · Nov 12");
    expect(orderLabel(order, new Date("2027-01-05T12:00:00.000Z"))).toBe("VD-21288 · Nov 12, 2026");
    expect(orderSearch("x".repeat(150))).toHaveLength(100);
  });

  const err = (status: number, error: Record<string, unknown>) => new ApiError(status, { error: { code: "X", message: "Server says so.", ...error } });

  it("ends with a message for refusals that won't change by trying again", () => {
    expect(reportOutcome(err(409, { details: { reason: "already_reported" } }))).toMatchObject({ kind: "result", title: "You've already reported this listing" });
    expect(reportOutcome(err(409, { details: { reason: "own_listing" } }))).toMatchObject({ kind: "result", title: "This is your own listing" });
    expect(reportOutcome(err(429, { details: { reason: "too_many_reports" }, message: "You've sent 10 reports today. Please try again tomorrow." }))).toMatchObject({
      kind: "result",
      tone: "danger",
      description: "You've sent 10 reports today. Please try again tomorrow."
    });
    expect(reportOutcome(err(404, {}))).toMatchObject({ kind: "result", title: "This listing isn't available anymore" });
  });

  it("puts field problems next to their fields, and keeps the form open for anything else", () => {
    expect(reportOutcome(err(400, { fields: [{ path: "orderId", message: "Choose one of your orders with this item." }] }))).toEqual({ kind: "fields", fields: { orderId: "Choose one of your orders with this item." } });
    expect(reportOutcome(err(500, {}))).toEqual({ kind: "alert", message: "Server says so." });
    expect(reportOutcome(new ApiError(0, null))).toEqual({ kind: "alert", message: "Can't reach Vendora right now. Check your connection and try again." });
    expect(reportOutcome(new Error("boom"))).toEqual({ kind: "alert", message: "Something went wrong. Please try again." });
  });
});
