import { describe, expect, it } from "vitest";
import { adminSearchHref, sellerSearchHref } from "./dashSearch";

describe("the top bar's search", () => {
  it("searches orders (in every status) on the orders pages", () => {
    expect(sellerSearchHref("aura", "/seller/orders")).toBe("/seller/orders?tab=all&q=aura");
    expect(sellerSearchHref("aura", "/seller/orders/0193b2c4-0000-7000-8000-000000000001")).toBe("/seller/orders?tab=all&q=aura");
    expect(sellerSearchHref("", "/seller/orders")).toBe("/seller/orders");
  });
  it("searches orders anywhere for an order number, the way the API reads one", () => {
    for (const q of ["VD-21458", "vd21458", "#VD-21458", "#21458", "21458"]) expect(sellerSearchHref(q, "/seller")).toBe(`/seller/orders?tab=all&q=${encodeURIComponent(q)}`);
  });
  it("searches products otherwise (names and SKUs)", () => {
    expect(sellerSearchHref("SC-AURA-PRO-BLK", "/seller")).toBe("/seller/products?q=SC-AURA-PRO-BLK");
    expect(sellerSearchHref("boom & co", "/seller/products")).toBe("/seller/products?q=boom%20%26%20co");
    expect(sellerSearchHref("", "/seller/store")).toBe("/seller/products");
    expect(adminSearchHref("maria")).toBe("/admin/users?q=maria");
  });
});
