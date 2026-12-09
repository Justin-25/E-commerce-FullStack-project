import { describe, expect, it } from "vitest";
import { ApiError } from "@/api/client";
import { addressLine, chosenMethod, deliveryText, feeText, firstName, onTheWay, packagesNote, payLabel, paymentView, placeProblem } from "./checkoutState";

const refusal = (status: number, message: string, details: object = {}) => new ApiError(status, { error: { code: status === 404 ? "NOT_FOUND" : "CONFLICT", message, details } });
const offered = (cod: boolean, online = true) => [
  { method: "GCASH" as const, available: online, reason: online ? null : "Online payment is unavailable right now" },
  { method: "MAYA" as const, available: online, reason: null },
  { method: "CARD" as const, available: online, reason: null },
  { method: "COD" as const, available: cod, reason: cod ? null : "Not available for orders over ₱5,000" }
];

describe("checkout wording", () => {
  it("names the pay button like Figma: the amount on desktops, Place order for cash on delivery", () => {
    expect(payLabel("GCASH", 1_314_400, true)).toBe("Pay ₱13,144 with GCash");
    expect(payLabel("GCASH", 1_314_400, false)).toBe("Pay with GCash");
    expect(payLabel("CARD", 89_900, true)).toBe("Pay ₱899 with card");
    expect(payLabel("COD", 89_900, true)).toBe("Place order");
    expect(payLabel(null, 89_900, false)).toBe("Place order");
  });
  it("says how delivery goes, in the Product page's words", () => {
    expect(deliveryText("STANDARD", { min: 2, max: 5 })).toBe("Standard · Arrives in 2–5 days");
    expect(deliveryText("EXPRESS", { min: 1, max: 2 })).toBe("Express · Arrives in 1–2 days");
    expect(feeText(0)).toBe("Free");
    expect(feeText(4_900)).toBe("₱49");
    expect(packagesNote(3)).toBe("Each seller ships separately, so you'll get 3 packages.");
    expect(packagesNote(1)).toBe("Everything ships in one package.");
    expect(onTheWay(1)).toBe("1 package on the way");
    expect(onTheWay(3)).toBe("3 packages on the way");
    expect(firstName("  Maria Santos ")).toBe("Maria");
  });
  it("writes an address on one line, Metro Manila when there's no province", () => {
    const a = { street: "Unit 12B, 1501 Roxas Blvd", barangay: "669, Ermita", city: "Manila", province: null, postalCode: "1000" };
    expect(addressLine(a)).toBe("Unit 12B, 1501 Roxas Blvd, Brgy. 669, Ermita, Manila, Metro Manila 1000");
    expect(addressLine({ ...a, barangay: "Barangay San Roque", city: "Antipolo", province: "Rizal", postalCode: "1870" })).toBe("Unit 12B, 1501 Roxas Blvd, Barangay San Roque, Antipolo, Rizal 1870");
  });
});

describe("chosenMethod", () => {
  it("keeps the shopper's pick while it's offered, else the first one offered", () => {
    expect(chosenMethod(null, offered(true))).toBe("GCASH");
    expect(chosenMethod("COD", offered(true))).toBe("COD");
    expect(chosenMethod("COD", offered(false))).toBe("GCASH"); // Express pushed the total over ₱5,000
    expect(chosenMethod("MAYA", offered(true, false))).toBe("COD"); // online payment is off
    expect(chosenMethod("MAYA", offered(false, false))).toBeNull();
  });
});

describe("placeProblem", () => {
  it("turns each refusal into a message and what to fix", () => {
    expect(placeProblem(refusal(409, "Prices or delivery changed since you looked. Please check your order again.", { reason: "total_changed", totalCentavos: 1_000 }))).toEqual({
      message: "Prices or delivery changed since you looked. Check the new total, then place your order.",
      refresh: true
    });
    expect(placeProblem(refusal(409, "Only 2 left of Boom Mini. Please update your cart.", { reason: "out_of_stock", left: 2 }))).toEqual({ message: "Only 2 left of Boom Mini. Please update your cart.", refresh: true, toCart: true });
    expect(placeProblem(refusal(409, "Express delivery isn't available for the items from Glow Lab. Choose Standard delivery.", { reason: "express_unavailable", store: "glow-lab" }))).toMatchObject({ refresh: true, standardFor: "glow-lab" });
    expect(placeProblem(refusal(404, "This address doesn't exist."))).toMatchObject({ refresh: true, addressGone: true });
    expect(placeProblem(refusal(409, "Cash on delivery is only available for orders up to ₱5,000.", { reason: "cod_over_limit" }))).toEqual({ message: "Cash on delivery is only available for orders up to ₱5,000.", refresh: true });
    expect(placeProblem(refusal(503, "Online payment is unavailable right now. Try again in a few minutes, or choose cash on delivery."))).toEqual({
      message: "Online payment is unavailable right now. Try again in a few minutes, or choose cash on delivery.",
      refresh: false
    });
    expect(placeProblem(new ApiError(0, null)).message).toBe("Can't reach Vendora right now. Check your connection and try again.");
    expect(placeProblem(new Error("boom"))).toEqual({ message: "Something went wrong. Please try again.", refresh: true });
  });
});

describe("paymentView", () => {
  const order = (status: "PENDING_PAYMENT" | "PLACED" | "COMPLETED" | "CANCELLED", payment: "PENDING" | "AWAITING_ACTION" | "PAID" | "FAILED" | "EXPIRED" | "REFUNDED" = "AWAITING_ACTION") => ({
    status,
    payment: { method: "GCASH" as const, status: payment, checkoutUrl: null, expiresAt: null, paidAt: null }
  });
  const plain = { cameBackCancelled: false, choosing: false };
  it("shows the confirmation once paid (or for cash on delivery), whatever the address says", () => {
    expect(paymentView(order("PLACED", "PAID"), { cameBackCancelled: true, choosing: false })).toBe("confirmed");
    expect(paymentView(order("PLACED", "PENDING"), plain)).toBe("confirmed");
    expect(paymentView(order("COMPLETED", "PAID"), plain)).toBe("confirmed");
    expect(paymentView(order("CANCELLED", "EXPIRED"), plain)).toBe("cancelled");
  });
  it("while unpaid: failed when PayMongo sent the shopper back or the attempt ended, else waiting (or choosing)", () => {
    expect(paymentView(order("PENDING_PAYMENT"), plain)).toBe("waiting");
    expect(paymentView(order("PENDING_PAYMENT"), { cameBackCancelled: true, choosing: false })).toBe("failed");
    expect(paymentView(order("PENDING_PAYMENT", "FAILED"), plain)).toBe("failed");
    expect(paymentView(order("PENDING_PAYMENT", "EXPIRED"), { cameBackCancelled: false, choosing: true })).toBe("failed");
    expect(paymentView(order("PENDING_PAYMENT"), { cameBackCancelled: false, choosing: true })).toBe("choose");
  });
});
