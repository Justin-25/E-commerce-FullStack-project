import { describe, expect, it } from "vitest";
import {
  cancelledText,
  cancelText,
  checkShip,
  cleanTracking,
  dueText,
  earningsView,
  itemLine,
  itemsTitle,
  ordersWithStoreText,
  shipBody,
  shipByBadge,
  shipErrorsFromApi,
  shipForm,
  shippedText,
  shipToLines,
  slipWeight,
  timelineRows,
  type SellerOrder
} from "./orderState";

// Built from local parts, so the tests pass in any time zone.
const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min);
const now = at(2026, 11, 17, 15);
const iso = (d: Date) => d.toISOString();
const shipment = { courier: "J&T Express" as const, trackingNumber: "JT0001234567", packageWeightGrams: 900 };

describe("Ship this order", () => {
  it("starts from the saved shipment, or the items' weights added up", () => {
    expect(shipForm({ shipment: null, suggestedWeightGrams: 900 })).toEqual({ courier: "", trackingNumber: "", weight: "0.9" });
    expect(shipForm({ shipment: null, suggestedWeightGrams: null })).toEqual({ courier: "", trackingNumber: "", weight: "" });
    expect(shipForm({ shipment: { ...shipment, packageWeightGrams: null }, suggestedWeightGrams: 900 })).toEqual({ courier: "J&T Express", trackingNumber: "JT0001234567", weight: "" });
  });
  it("checks like the API, in its words: courier, 6–30 letters and digits, up to 100 kg", () => {
    expect(checkShip({ courier: "", trackingNumber: "", weight: "" })).toEqual({ courier: "Choose a courier", trackingNumber: "Enter the tracking number" });
    expect(checkShip({ courier: "LBC", trackingNumber: "12345", weight: "" }).trackingNumber).toBe("Enter the tracking number from the courier's receipt: 6–30 letters and digits");
    expect(checkShip({ courier: "LBC", trackingNumber: "7720 1934-5512!", weight: "" }).trackingNumber).toMatch(/6–30 letters and digits/);
    expect(checkShip({ courier: "LBC", trackingNumber: "7720 1934-5512", weight: "0.9" })).toEqual({});
    expect(checkShip({ courier: "LBC", trackingNumber: "7720193455", weight: "120" }).weight).toBe("A package can weigh up to 100 kg");
    expect(checkShip({ courier: "LBC", trackingNumber: "7720193455", weight: "0" }).weight).toBe("Enter the weight in kg, like 0.9");
    expect(checkShip({ courier: "LBC", trackingNumber: "7720193455", weight: "heavy" }).weight).toBe("Enter the weight in kg, like 0.9");
    expect(checkShip({ courier: "LBC", trackingNumber: "7720193455", weight: "100" })).toEqual({});
  });
  it("sends the tracking number as the API keeps it, and the weight in grams (or none)", () => {
    expect(cleanTracking(" jt 0001-2345 67 ")).toBe("JT0001234567");
    expect(shipBody({ courier: "LBC", trackingNumber: "7720 1934-5512", weight: "1.25" })).toEqual({ courier: "LBC", trackingNumber: "772019345512", packageWeightGrams: 1250 });
    expect(shipBody({ courier: "LBC", trackingNumber: "7720193455", weight: "" }).packageWeightGrams).toBeNull();
  });
  it("puts the API's field errors next to the fields (the weight is typed in kg)", () => {
    expect(shipErrorsFromApi([{ path: "trackingNumber", message: "Already used" }, { path: "packageWeightGrams", message: "Too heavy" }, { path: "other", message: "x" }])).toEqual({ trackingNumber: "Already used", weight: "Too heavy" });
  });
  it("says what happened: shipped, or details fixed (emailed only when the courier or number changed)", () => {
    expect(shippedText({ shipment: null }, { shipment }).title).toBe("Marked as shipped");
    expect(shippedText({ shipment }, { shipment: { ...shipment, trackingNumber: "JT0009999999" } }).message).toBe("The buyer gets an email with the new details.");
    expect(shippedText({ shipment }, { shipment: { ...shipment, packageWeightGrams: 1000 } }).message).toMatch(/isn't emailed/);
  });
});

describe("dates", () => {
  it("says today, tomorrow or the day", () => {
    expect(dueText(iso(at(2026, 11, 17, 18)), now)).toBe("today, 6:00 PM");
    expect(dueText(iso(at(2026, 11, 18, 18)), now)).toBe("tomorrow, 6:00 PM");
    expect(dueText(iso(at(2026, 11, 19, 18)), now)).toBe("Nov 19, 6:00 PM");
  });
  it("badges the ship-by: red today or late, grey later", () => {
    expect(shipByBadge({ shipBy: iso(at(2026, 11, 17, 18)), late: false }, now)).toEqual({ label: "Ship by today, 6:00 PM", urgent: true });
    expect(shipByBadge({ shipBy: iso(at(2026, 11, 19, 18)), late: false }, now)).toEqual({ label: "Ship by Nov 19, 6:00 PM", urgent: false });
    expect(shipByBadge({ shipBy: iso(at(2026, 11, 16, 18)), late: true }, now)).toEqual({ label: "Late · was due Nov 16, 6:00 PM", urgent: true });
    expect(shipByBadge({ shipBy: null, late: false }, now)).toBeNull();
  });
});

describe("what the page shows", () => {
  const item = { variantName: "Midnight Black", quantity: 1 };
  it("counts the pieces, and names each line like Figma", () => {
    expect(itemsTitle({ status: "PREPARING", items: [{ ...item, quantity: 2 }, item] as SellerOrder["items"] })).toBe("Items to ship (3)");
    expect(itemsTitle({ status: "SHIPPED", items: [item] as SellerOrder["items"] })).toBe("Items (1)");
    expect(itemLine(item)).toBe("Midnight Black · Qty 1");
    expect(itemLine({ variantName: "", quantity: 2 })).toBe("Qty 2");
    expect(ordersWithStoreText(1)).toBe("First order with your store");
    expect(ordersWithStoreText(3)).toBe("3 orders with your store");
  });
  it("writes the address like Figma; only the area once it's hidden", () => {
    const to = { name: "Maria Santos", phone: "+639175550142", street: "Unit 12B, 1501 Roxas Blvd", barangay: "Ermita", city: "Manila", province: null, region: "NCR", postalCode: "1000", hidden: false };
    expect(shipToLines(to)).toEqual(["Maria Santos · 0917 555 0142", "Unit 12B, 1501 Roxas Blvd, Brgy. Ermita", "Manila, Metro Manila 1000"]);
    expect(shipToLines({ ...to, city: "Cebu City", province: "Cebu", region: "VII", postalCode: "6000" }).at(-1)).toBe("Cebu City, Cebu 6000");
    expect(shipToLines({ ...to, name: "Maria S.", phone: null, street: null, barangay: null, postalCode: null, hidden: true })).toEqual(["Maria S.", "Manila, Metro Manila"]);
  });
  it("explains the earnings: the fee (free at first) and when they're released", () => {
    const e = { subtotalCentavos: 999_800, feeCentavos: 50_000, feePercent: 5 as const, netCentavos: 949_800, status: "after_delivery" as const, availableAt: null };
    expect(earningsView(e, now)).toEqual({ feeLabel: "Vendora fee (5%)", receiveCentavos: 949_800, note: "Released to your payout account 7 days after delivery." });
    expect(earningsView({ ...e, feePercent: 0 as const }, now).feeLabel).toBe("Vendora fee (free in your first 30 days)");
    expect(earningsView({ ...e, status: "on_hold", availableAt: iso(at(2026, 11, 27, 18)) }, now).note).toBe("Released to your payout balance on Nov 27.");
    expect(earningsView({ ...e, status: "available" }, now).note).toBe("Added to your payout balance.");
    expect(earningsView({ ...e, status: "cancelled" }, now)).toMatchObject({ receiveCentavos: 0, note: "Cancelled orders don't earn anything." });
  });
  it("lists what happened, then what's next (late in red)", () => {
    const paid = { type: "paid" as const, message: "Paid with GCash", at: iso(at(2026, 11, 17, 14, 41)) };
    const rows = timelineRows({ timeline: [paid], next: { message: "Waiting for you to ship", by: iso(at(2026, 11, 17, 18)) }, status: "PREPARING", late: false }, now);
    expect(rows.map((r) => [r.title, r.sub, r.tone, r.next ?? false])).toEqual([
      ["Paid with GCash", "Nov 17, 2:41 PM", "ok", false],
      ["Waiting for you to ship", "Ship by Nov 17, 6:00 PM", "warn", true]
    ]);
    const late = timelineRows({ timeline: [paid], next: { message: "Late: ship it as soon as you can", by: iso(at(2026, 11, 16, 18)) }, status: "PREPARING", late: true }, now);
    expect(late.at(-1)).toMatchObject({ sub: "It was due Nov 16, 6:00 PM", tone: "danger" });
    const shipped = timelineRows({ timeline: [paid], next: { message: "Waiting for the buyer to confirm delivery", by: iso(at(2026, 11, 24, 18)) }, status: "SHIPPED", late: false }, now);
    expect(shipped.at(-1)?.sub).toBe("Or confirmed automatically on Nov 24");
    expect(timelineRows({ timeline: [paid], next: null, status: "CANCELLED", late: false }, now)).toHaveLength(1);
  });
});

describe("Cancel order", () => {
  it("names the refund from the API; cash on delivery has none; an older API gets words without the number", () => {
    expect(cancelText({ paymentMethod: "GCASH", cancelRefundCentavos: 1_004_700 })).toBe("The buyer gets ₱10,047 back and an email with your reason. This can't be undone.");
    expect(cancelText({ paymentMethod: "COD", cancelRefundCentavos: null })).toMatch(/^The buyer hasn't paid yet \(cash on delivery\)/);
    expect(cancelText({ paymentMethod: "CARD", cancelRefundCentavos: undefined as unknown as null })).toMatch(/^The buyer gets a full refund for these items and their delivery fee/);
  });
  it("says what happened to the money and, for Out of stock, the stock", () => {
    expect(cancelledText("BUYER_ASKED", { paymentMethod: "GCASH", cancelRefundCentavos: 1_004_700 })).toBe("We're refunding ₱10,047 to the buyer and emailed them your reason.");
    expect(cancelledText("OUT_OF_STOCK", { paymentMethod: "COD", cancelRefundCentavos: null })).toBe("We emailed the buyer your reason. These items' stock is now 0.");
  });
});

describe("the packing slip", () => {
  it("prints the weight typed (when valid), else the saved one", () => {
    expect(slipWeight({ courier: "", trackingNumber: "", weight: "1.2" }, { shipment: null })).toBe("1.2 kg");
    expect(slipWeight({ courier: "", trackingNumber: "", weight: "x" }, { shipment })).toBe("0.9 kg");
    expect(slipWeight({ courier: "", trackingNumber: "", weight: "" }, { shipment: null })).toBeNull();
  });
});
